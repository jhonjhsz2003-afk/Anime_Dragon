import {validCatalogSourceId,catalogSourceJson,sourceCardToCatalog,catalogSourceDetail,catalogSourceSeason,catalogSourcePlayback} from './server/catalog-source.js';
import {community} from './server/community.js';
import {auth,cleanupSessions} from './server/auth.js';
import {dragonRouter} from './server/dragongif.js';
import {contentSecurityPolicy} from './server/media-policy.js';
import {media} from './server/media.js';
import {providers} from './server/providers.js';
import {getReleases} from './server/releases.js';

const CATALOG_VERSION='catalog-v10-jp-anilist-filter';
const fail=(status,message)=>Object.assign(new Error(message),{status});
const pageNumber=value=>Math.min(500,Math.max(1,Math.trunc(Number(value))||1));
export const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
async function animeDetail(id){return (await catalogSourceDetail(String(id))).item;}
const animeVerifyCache=new Map();
const normalizeTitle=value=>String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
async function verifyCatalogCard(card,env={}){
 const id=String(card?.id||''),names=[card?.titles?.JP,card?.titles?.US||card?.titles?.BR,card?.titles?.BR,card?.title,card?.original_title].filter((value,index,all)=>typeof value==='string'&&value.trim()&&all.indexOf(value)===index).slice(0,1);
 if(!id||!names.length)return false;
 const language=String(card.original_language||card.language||'').toLowerCase();
 const countries=card.origin_country||card.production_countries||card.countries||[];
 const codes=(Array.isArray(countries)?countries:[]).map(value=>String(typeof value==='string'?value:value?.iso_3166_1||value?.code||'').toUpperCase());
 const format=String(card.format||card.type||card.media_type||'').toLowerCase();
 if((language&&language!=='ja')||(codes.length&&!codes.includes('JP'))||/live.?action|korean|dorama|drama/.test(format))return false;
 const cacheKey=id+'|'+normalizeTitle(names[0]),cached=animeVerifyCache.get(cacheKey);
 if(cached&&cached.until>Date.now())return cached.valid;
 const anilistQuery='query ($search:String) { Page(page:1,perPage:10) { media(search:$search,type:ANIME) { format status startDate { year month day } countryOfOrigin title { romaji english native } synonyms } } }';
 const allowedFormats=new Set(['TV','TV_SHORT','MOVIE','SPECIAL','OVA','ONA']);
 let valid=false;
 for(const name of names){
  try{
   const response=await fetch('https://graphql.anilist.co',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({query:anilistQuery,variables:{search:name}}),signal:AbortSignal.timeout(4500)});
   if(!response.ok)throw new Error('AniList HTTP '+response.status);
   const data=await response.json(),needle=normalizeTitle(name);
   const exact=(data?.data?.Page?.media||[]).filter(item=>[item?.title?.romaji,item?.title?.english,item?.title?.native,...(item?.synonyms||[])].some(value=>normalizeTitle(value)===needle));
   if(!exact.length)continue;
   const candidate=exact[0],sourceStatus=String(card.status||'').toLowerCase(),sourceDate=String(card.published_at||'').slice(0,10);
   const animeDate=candidate.startDate?.year?String(candidate.startDate.year)+'-'+String(candidate.startDate.month||1).padStart(2,'0')+'-'+String(candidate.startDate.day||1).padStart(2,'0'):'';
   const sourceAlreadyReleased=['completed','airing','releasing'].includes(sourceStatus);
   const releaseMismatch=sourceAlreadyReleased&&candidate.status==='NOT_YET_RELEASED';
   const dateMismatch=sourceAlreadyReleased&&/^\d{4}-\d{2}-\d{2}$/.test(sourceDate)&&animeDate&&sourceDate<animeDate;
   valid=exact.length===1&&candidate.countryOfOrigin==='JP'&&allowedFormats.has(String(candidate.format||'').toUpperCase())&&!releaseMismatch&&!dateMismatch;
   break;
  }catch(error){console.error('[CatalogFilter] AniList verification failed',{id,name,message:String(error?.message||error).slice(0,140)});break;}
 }
 // Só aceita correspondência japonesa confirmada e compatível com a data/status
 // do catálogo; isso evita confundir uma adaptação futura com uma série já lançada.

 if(animeVerifyCache.size>1200)for(const [key,value] of animeVerifyCache)if(value.until<Date.now())animeVerifyCache.delete(key);
 animeVerifyCache.set(cacheKey,{valid,until:Date.now()+(valid?21600000:300000)});
 return valid;
}
async function verifyCatalogCards(cards,env={},limit=40){
 const unique=[...new Map((cards||[]).filter(card=>card&&card.id).map(card=>[String(card.id),card])).values()].slice(0,limit);
 const accepted=new Set();let cursor=0;
 await Promise.all(Array.from({length:Math.min(8,unique.length)},async()=>{
  while(cursor<unique.length){
   const card=unique[cursor++];
   try{if(await verifyCatalogCard(card,env))accepted.add(String(card.id));}catch(error){console.error('[CatalogFilter] card rejected',{id:String(card?.id||''),message:String(error?.message||error).slice(0,120)});}
  }
 }));
 return accepted;
}
async function rows(payload,env={}){const cards=payload?.data||[],accepted=await verifyCatalogCards(cards,env,20);return cards.filter(card=>accepted.has(String(card.id))).map(sourceCardToCatalog);}
async function catalog(request,env={},ctx={}){
 const url=new URL(request.url),path=url.pathname;
 if(path==='/api/catalog/home'){
  const payload=await catalogSourceJson('/home?v=3'),carousels=new Map((payload?.data?.carousels||[]).map(row=>[row.key,row.items||[]]));
  const rawGroups={
   hero:payload?.data?.hero?.items||[],
   trending:carousels.get('top-airing')||[],
   top:carousels.get('top-10')||[],
   popular:carousels.get('most-liked')||[],
   recent:carousels.get('new-animes')||[],
   updated:(carousels.get('new-episodes')||[]).map(row=>row?.anime||row?.anime_card||row?.card||null).filter(Boolean)
  };
  const groups=Object.values(rawGroups),candidates=[],seen=new Set();
  for(let index=0;index<Math.max(0,...groups.map(group=>group.length))&&candidates.length<48;index++){
   for(const group of groups){const card=group[index],id=String(card?.id||'');if(card&&id&&!seen.has(id)&&candidates.length<48){seen.add(id);candidates.push(card);}}
  }
  const accepted=await verifyCatalogCards(candidates,env,48);
  const mapRows=items=>items.filter(card=>accepted.has(String(card.id))).map(sourceCardToCatalog);
  const hero=mapRows(rawGroups.hero),trending=mapRows(rawGroups.trending),top=mapRows(rawGroups.top),popular=mapRows(rawGroups.popular),recent=mapRows(rawGroups.recent),updated=mapRows(rawGroups.updated);
  const featured=hero.length?hero:trending.slice(0,8),distinct=new Map([...trending,...hero,...popular].map(item=>[String(item.id),item]));
  return {ok:true,catalogVersion:CATALOG_VERSION,trending:trending.length?trending:[...distinct.values()],anime:trending,featured,updated,top,popular,upcoming:[],recent,trendingSource:'primary',updatedAt:new Date().toISOString()};
 }
 if(path==='/api/catalog/search'){
  const q=url.searchParams.get('q')?.trim().slice(0,120)||'',page=pageNumber(url.searchParams.get('page'));
  if(!q)return {ok:true,results:[],page:1,totalPages:0};
  const payload=await catalogSourceJson(`/animes/pesquisar?${new URLSearchParams({q,page:String(page),v:'3'})}`);
  return {ok:true,results:await rows(payload,env),page:Number(payload?.meta?.current_page)||page,totalPages:Math.min(500,Number(payload?.meta?.last_page)||0)};
 }
 if(path==='/api/catalog/discover'){
  const page=pageNumber(url.searchParams.get('page')),genre=url.searchParams.get('genre')||'',audio=url.searchParams.get('audio')||'';
  const params=new URLSearchParams({page:String(page),v:'3'});if(genre)params.set('genre',genre);if(audio)params.set('audio',audio);
  const payload=await catalogSourceJson(`/animes?${params}`);
  return {ok:true,results:await rows(payload,env),page:Number(payload?.meta?.current_page)||page,totalPages:Math.min(500,Number(payload?.meta?.last_page)||0)};
 }
 if(path==='/api/catalog/releases'){
  // Prefer TMDB when its server-side credential is configured. The key/token
  // is read only in the Worker and is never exposed to browser code.
  if(env.TMDB_API_KEY||env.TMDB_READ_ACCESS_TOKEN){
   const token=String(env.TMDB_READ_ACCESS_TOKEN||''),key=String(env.TMDB_API_KEY||'');
   const tmdb=async(path,params={})=>{
    const query=new URLSearchParams({...params,language:'pt-BR',...(token?{}:{api_key:key})});
    const response=await fetch('https://api.themoviedb.org/3'+path+'?'+query,{headers:{Accept:'application/json',...(token?{Authorization:'Bearer '+token}:{})},signal:AbortSignal.timeout(9000)});
    if(!response.ok)throw Object.assign(new Error('TMDB indisponível ('+response.status+').'),{status:502});
    return response.json();
   };
   const isJapaneseAnime=item=>item?.original_language==='ja'&&Array.isArray(item?.origin_country)&&item.origin_country.includes('JP')&&Array.isArray(item?.genre_ids)&&item.genre_ids.includes(16);
   const discover=async params=>{
    const result=await tmdb('/discover/tv',{...params,with_origin_country:'JP',with_original_language:'ja',with_genres:'16',include_adult:'false'});
    return {results:(Array.isArray(result.results)?result.results:[]).filter(isJapaneseAnime),totalPages:Number(result.total_pages)||0};
   };
   const detail=async id=>{const item=await tmdb('/tv/'+encodeURIComponent(id));return item?.original_language==='ja'&&item?.origin_country?.includes('JP')&&item?.genres?.some(genre=>Number(genre.id)===16)?item:null;};
   const normalize=item=>({id:'tmdb-'+item.id,provider_id:'tmdb',media_type:'tv',title:item.name||item.original_name||'Anime',original_title:item.original_name||'',overview:item.overview||'',first_air_date:item.first_air_date||'',poster_path:item.poster_path||null,backdrop_path:item.backdrop_path||null,vote_average:Number(item.vote_average)||0,seasons:(item.seasons||[]).map(s=>({season_number:Number(s.season_number),episode_count:Number(s.episode_count)||0,air_date:s.air_date||null,name:s.name||''})),next_episode_to_air:item.next_episode_to_air||null,last_episode_to_air:item.last_episode_to_air||null});
   return getReleases({discover,detail,normalize,page:pageNumber(url.searchParams.get('page')),now:new Date(),waitUntil:task=>ctx?.waitUntil?.(task),budgetMs:7000,summary:url.searchParams.get('summary')==='1'});
  }
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
  const home=await catalogSourceJson('/home?v=3');
  const carousels=home?.data?.carousels||[];
  const raw=[...(home?.data?.hero?.items||[]),...carousels.flatMap(row=>row?.items||[])];
  // Usa todos os carrosséis da resposta inicial, evitando chamadas extras
  // que poderiam exceder o orçamento de subrequests do Worker.
  const cards=raw.map(row=>row?.anime||row?.anime_card||row?.card||row).filter(card=>card?.id&&/^[A-Za-z0-9_-]{1,80}$/.test(String(card.id)));
  const accepted=await verifyCatalogCards(cards,env,10),candidates=new Map();
  for(const card of cards)if(accepted.has(String(card.id))&&!candidates.has(String(card.id)))candidates.set(String(card.id),sourceCardToCatalog(card));
  const page=pageNumber(url.searchParams.get('page')),summary=url.searchParams.get('summary')==='1';
  const events=[];
  const add=(item,kind,date,season=null,episode=null,name='')=>{if(!validDate(date)||date<=today)return;events.push({key:`${item.id}:${kind}:${season??'x'}:${episode??'x'}:${date}`,kind,air_date:date,season_number:season,episode_number:episode,episode_name:String(name||''),anime:item});};
  if(summary){for(const item of candidates.values())add(item,'series',item.first_air_date);}
  else {
   const rows=[...candidates.values()].slice(0,18);let cursor=0;
   const workers=Array.from({length:Math.min(6,rows.length)},async()=>{while(cursor<rows.length){const item=rows[cursor++];try{const detail=(await catalogSourceDetail(item.id)).item;add(detail,'series',detail.first_air_date);for(const season of detail.seasons||[])add(detail,'season',season.air_date,Number(season.season_number),null,season.name);const next=detail.next_episode_to_air;if(next)add(detail,'episode',next.air_date,Number(next.season_number),Number(next.episode_number),next.name);}catch{}}});
   await Promise.all(workers);
  }
  const priority={series:0,season:1,episode:2},unique=new Map();for(const event of events)if(!unique.has(event.key))unique.set(event.key,event);
  const items=[...unique.values()].sort((a,b)=>a.air_date.localeCompare(b.air_date)||priority[a.kind]-priority[b.kind]||String(a.anime.title).localeCompare(String(b.anime.title),'pt-BR'));
  return {ok:true,items:page===1?items:[],asOf:today,from:new Date(Date.parse(today+'T00:00:00Z')+86400000).toISOString().slice(0,10),timeZone:'America/Sao_Paulo',source:'catalog',page,totalPages:items.length?1:0,hasMore:false,summary,phase:summary?'summary':'complete',partial:false,resolvedIds:[]};
 }

 const detail=path.match(/^\/api\/catalog\/tv\/([A-Za-z0-9_-]{1,80})$/);
 if(detail)return {ok:true,item:(await catalogSourceDetail(detail[1])).item};
 const season=path.match(/^\/api\/catalog\/tv\/([A-Za-z0-9_-]{1,80})\/season\/(\d{1,4})$/);
 if(season)return {ok:true,season:(await catalogSourceSeason(season[1],Number(season[2]))).season};
 const similar=path.match(/^\/api\/catalog\/tv\/([A-Za-z0-9_-]{1,80})\/recommendations$/);
 if(similar){const item=(await catalogSourceDetail(similar[1])).item;return {ok:true,results:await rows({data:item.recommendations||[]},env)};}
 const videos=path.match(/^\/api\/catalog\/tv\/([A-Za-z0-9_-]{1,80})\/videos$/);
 if(videos){const item=(await catalogSourceDetail(videos[1])).item;return {ok:true,trailer:item.primary?.trailer?{url:item.primary.trailer,source:'catalog'}:null};}
 throw fail(404,'Página não encontrada.');
}export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) {
      const response=await env.ASSETS.fetch(request);
      if(!/\btext\/html\b/i.test(response.headers.get('content-type')||'')||response.status<200||response.status>=300)return response;
      const headers=new Headers(response.headers);
      headers.set('Content-Security-Policy',contentSecurityPolicy());
      headers.set('X-Content-Type-Options','nosniff');
      headers.set('X-Frame-Options','DENY');
      return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
    }
    try {
      if (url.pathname.startsWith('/api/dragongif/'))return await dragonRouter(request,env);
      if (url.pathname.startsWith('/api/avatar/')||url.pathname.startsWith('/api/profile/avatar'))return await media(request,env);
      if (url.pathname.startsWith('/api/community/')) return await community(request,env,animeDetail);
      if (url.pathname.startsWith('/api/auth/')) return await auth(request,env);
      if (request.method !== 'GET') return json({ok:false,error:'Método não permitido.'},405,{Allow:'GET'});
      if (url.pathname === '/api/health') return json({ok:true,service:'AnimeDragon',version:'44.3.0',catalogVersion:CATALOG_VERSION,playbackProviders:providers().map(({id})=>id)});
      if(url.pathname==='/api/subtitles')return json({ok:true,available:false,subtitles:[],reason:'As legendas são fornecidas pela fonte de vídeo, quando disponíveis.'});
      if (url.pathname === '/api/playback/providers') return json({ok:true,providers:providers(env).map(({id,name,role})=>({id,name,role}))});
      if (url.pathname === '/api/playback') {
        const id=url.searchParams.get('id'),s=url.searchParams.get('season'),ep=url.searchParams.get('episode'),episodeId=url.searchParams.get('episodeId')||'';
        if (!validCatalogSourceId(id)||!/^\d{1,4}$/.test(s||'')||!/^\d{1,5}$/.test(ep||'')||Number(s)>1000||Number(ep)<1||Number(ep)>10000||(episodeId&&!validCatalogSourceId(episodeId)))
          throw fail(400,'Episódio inválido.');
        if(url.searchParams.has('provider')&&!['auto','primary'].includes(url.searchParams.get('provider')))throw fail(400,'Provedor não encontrado.');
        const anime=await animeDetail(id),result=await catalogSourcePlayback(anime,Number(s),Number(ep),episodeId);
        const streams=result.streams||[];
        return json({ok:true,available:streams.length>0,streams,providers:[{id:'primary',name:'Player',available:streams.length>0,reason:result.reason||''}],reason:streams.length?'':result.reason||'Nenhuma fonte disponível.'});
      }
      if (!/^\/api\/catalog\//.test(url.pathname)) throw fail(404,'Página não encontrada.');
      const cache=globalThis.caches?.default;
      const cacheUrl=new URL(url);cacheUrl.searchParams.set('_catalogVersion',CATALOG_VERSION);
      const key=new Request(cacheUrl.toString(),{method:'GET'});
      const staleUrl=new URL(cacheUrl);staleUrl.searchParams.set('_staleCatalog','1');
      const staleKey=new Request(staleUrl.toString(),{method:'GET'});
      const hit=cache?await cache.match(key):null;
      if (hit) return hit;
      const data=await catalog(request,env,ctx);
      const homeRequest=url.pathname==='/api/catalog/home';
      const response=json(data,200,{'Cache-Control':data.summary?'public, max-age=15, s-maxage=15':homeRequest?'public, max-age=30, s-maxage=120':'public, max-age=60, s-maxage=60'});
      if (cache) {
        ctx.waitUntil(cache.put(key,response.clone()));
        if(homeRequest) {
          const staleHeaders=new Headers(response.headers);
          staleHeaders.set('Cache-Control','public, max-age=21600');
          staleHeaders.set('X-Catalog-Stale-Until','6h');
          ctx.waitUntil(cache.put(staleKey,new Response(response.clone().body,{status:response.status,headers:staleHeaders})));
        }
      }
      return response;
    } catch(e) {
      // Diagnóstico seguro: detalhes ficam apenas nos logs do Worker (wrangler tail),
      // nunca são enviados ao navegador para não expor informações internas.
      console.error('[AnimeDragon] request failed', {
        path: url.pathname,
        method: request.method,
        name: e?.name || 'Error',
        message: String(e?.message || 'unknown error').slice(0, 300),
        status: Number(e?.status) || null,
        cause: String(e?.cause?.message || '').slice(0, 200)
      });
      if(request.method==='GET'&&url.pathname==='/api/catalog/home') {
        const cache=globalThis.caches?.default;
        if(cache) {
          const staleUrl=new URL(url);staleUrl.searchParams.set('_catalogVersion',CATALOG_VERSION);staleUrl.searchParams.set('_staleCatalog','1');
          const stale=await cache.match(new Request(staleUrl.toString(),{method:'GET'}));
          if(stale) { const headers=new Headers(stale.headers);headers.set('X-Catalog-Cache','stale');headers.set('Cache-Control','public, max-age=30');return new Response(stale.body,{status:stale.status,headers}); }
        }
      }
      return json({ok:false,error:e.status?e.message:'Serviço temporariamente indisponível. Tente novamente.'},e.status || 503);
    }
  },
  async scheduled(controller,env,ctx) { if(env.DB) ctx.waitUntil(cleanupSessions(env)); }
};
