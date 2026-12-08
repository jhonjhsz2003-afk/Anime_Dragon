import {animeFireId,animeFireJson,animeFireCardToCatalog,animeFireDetail,animeFireSeason,animeFirePlayback} from './server/anfire.js';
import {verifyJapaneseCards} from './server/anilist-verify.js';
import {community} from './server/community.js';
import {auth,cleanupSessions} from './server/auth.js';
import {dragonRouter} from './server/dragongif.js';
import {contentSecurityPolicy} from './server/media-policy.js';
import {media} from './server/media.js';
import {providers} from './server/providers.js';
import {nexusCatalog} from './server/nexus-catalog.js';
import {mangaSocial} from './server/manga-social.js';
import {siteAdmin,sitePresence} from './server/admin-site.js';

const CATALOG_VERSION='animefire-api-v3-jp-related-v1';
const NEXUS_CATALOG_VERSION='manga-reader-social-v5';
const fail=(status,message)=>Object.assign(new Error(message),{status});
async function mapLimit(items,limit,mapper){const output=Array(items.length);let cursor=0;await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(cursor<items.length){const index=cursor++;try{output[index]=await mapper(items[index],index);}catch{output[index]=null;}}}));return output;}
const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const localDate=value=>{const parts=new Intl.DateTimeFormat('en',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value));return ['year','month','day'].map(type=>parts.find(part=>part.type===type).value).join('-');};
const pageNumber=value=>Math.min(500,Math.max(1,Math.trunc(Number(value))||1));
export const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
async function animeDetail(id){return (await animeFireDetail(String(id))).item;}
async function rows(payload){const cards=payload?.data||[],verified=await verifyJapaneseCards(cards),accepted=new Set(verified.map(card=>String(card.id)));return cards.filter(card=>accepted.has(String(card.id))).map(animeFireCardToCatalog);}
async function catalog(request){
 const url=new URL(request.url),path=url.pathname;
 if(path==='/api/catalog/home'){
  const payload=await animeFireJson('/home?v=3'),carousels=new Map((payload?.data?.carousels||[]).map(row=>[row.key,row.items||[]]));
  const rawGroups={hero:payload?.data?.hero?.items||[],trending:carousels.get('top-airing')||[],top:carousels.get('top-10')||[],popular:carousels.get('most-liked')||[],recent:carousels.get('new-animes')||[]};
  const verified=await verifyJapaneseCards(Object.values(rawGroups).flat()),accepted=new Set(verified.map(card=>String(card.id)));
  const mapRows=items=>items.filter(card=>accepted.has(String(card.id))).map(animeFireCardToCatalog);
  const hero=mapRows(rawGroups.hero),trending=mapRows(rawGroups.trending),top=mapRows(rawGroups.top),popular=mapRows(rawGroups.popular),recent=mapRows(rawGroups.recent);
  const episodeRows=(carousels.get('new-episodes')||[]).slice(0,8);
  const updatedRows=(await mapLimit(episodeRows,4,async ep=>{const playback=(await animeFireJson(`/episode/${encodeURIComponent(ep.id)}?v=3`))?.data,anime=playback?.anime;if(!animeFireId(anime?.id))return null;const item=animeFireCardToCatalog({...anime,status:'airing'});item.last_episode_to_air={season_number:Number(playback.season)||1,episode_number:Number(playback.number)||1,name:playback.title||ep.title||'',air_date:localDate(ep.created_at||new Date().toISOString()),animefire_episode_id:String(ep.id)};return item;})).filter(Boolean);
  const verifiedUpdated=await verifyJapaneseCards(updatedRows),updated=[...new Map(verifiedUpdated.map(item=>[String(item.id),item])).values()];
  const featured=hero.length?hero:trending.slice(0,8),distinct=new Map([...trending,...hero,...popular].map(item=>[String(item.id),item]));
  return {ok:true,catalogVersion:CATALOG_VERSION,trending:trending.length?trending:[...distinct.values()],anime:trending,featured,updated,top,popular,upcoming:[],recent,trendingSource:'animefire',updatedAt:new Date().toISOString()};
 }
 if(path==='/api/catalog/search'){
  const q=url.searchParams.get('q')?.trim().slice(0,120)||'',page=pageNumber(url.searchParams.get('page'));
  if(!q)return {ok:true,results:[],page:1,totalPages:0};
  const payload=await animeFireJson(`/animes/pesquisar?${new URLSearchParams({q,page:String(page),v:'3'})}`);
  return {ok:true,results:await rows(payload),page:Number(payload?.meta?.current_page)||page,totalPages:Math.min(500,Number(payload?.meta?.last_page)||0)};
 }
 if(path==='/api/catalog/discover'){
  const page=pageNumber(url.searchParams.get('page')),genre=url.searchParams.get('genre')||'',audio=url.searchParams.get('audio')||'';
  const params=new URLSearchParams({page:String(page),v:'3'});if(genre)params.set('genre',genre);if(audio)params.set('audio',audio);
  const payload=await animeFireJson(`/animes?${params}`);
  return {ok:true,results:await rows(payload),page:Number(payload?.meta?.current_page)||page,totalPages:Math.min(500,Number(payload?.meta?.last_page)||0)};
 }
 if(path==='/api/catalog/releases'){
  const home=await animeFireJson('/home?v=3'),carousels=new Map((home?.data?.carousels||[]).map(row=>[row.key,row.items||[]])),episodeRows=(carousels.get('new-episodes')||[]).slice(0,12);
  const items=(await mapLimit(episodeRows,4,async row=>{const episode=(await animeFireJson(`/episode/${encodeURIComponent(row.id)}?v=3`))?.data,anime=episode?.anime,date=localDate(row.created_at||new Date().toISOString());if(!animeFireId(anime?.id)||!validDate(date))return null;const card=animeFireCardToCatalog({...anime,status:'airing'}),season=Number(episode.season)||1,number=Number(episode.number)||1;return {key:`${anime.id}:episode:${season}:${number}:${date}`,kind:'episode',air_date:date,season_number:season,episode_number:number,episode_name:episode.title||row.title||'',anime:card,isRecent:true};})).filter(Boolean);
  const verifiedReleases=await verifyJapaneseCards(items.map(item=>item.anime)),acceptedReleaseIds=new Set(verifiedReleases.map(item=>String(item.id)));
  const japaneseItems=items.filter(item=>acceptedReleaseIds.has(String(item.anime.id)));
  japaneseItems.sort((a,b)=>b.air_date.localeCompare(a.air_date)||String(a.anime.title).localeCompare(String(b.anime.title),'pt-BR'));
  const page=pageNumber(url.searchParams.get('page'));return {ok:true,items:page===1?japaneseItems:[],asOf:localDate(new Date().toISOString()),from:localDate(new Date().toISOString()),timeZone:'America/Sao_Paulo',source:'AnimeFire',page,totalPages:japaneseItems.length?1:0,hasMore:false,summary:false};
 }
 const detail=path.match(/^\/api\/catalog\/tv\/([A-Za-z0-9_-]{1,80})$/);
 if(detail){const item=(await animeFireDetail(detail[1])).item,verified=await verifyJapaneseCards([item]);if(!verified.length)throw fail(404,'Este conteúdo não foi identificado como anime japonês.');return {ok:true,item};}
 const season=path.match(/^\/api\/catalog\/tv\/([A-Za-z0-9_-]{1,80})\/season\/(\d{1,4})$/);
 if(season)return {ok:true,season:(await animeFireSeason(season[1],Number(season[2]))).season};
 const similar=path.match(/^\/api\/catalog\/tv\/([A-Za-z0-9_-]{1,80})\/recommendations$/);
 if(similar){const item=(await animeFireDetail(similar[1])).item;return {ok:true,results:await verifyJapaneseCards(item.recommendations||[])};}
 const videos=path.match(/^\/api\/catalog\/tv\/([A-Za-z0-9_-]{1,80})\/videos$/);
 if(videos){const item=(await animeFireDetail(videos[1])).item;return {ok:true,trailer:item.animefire?.trailer?{url:item.animefire.trailer,source:'animefire'}:null};}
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
      if(url.pathname==='/api/site/config'||url.pathname.startsWith('/api/site/assets/')||url.pathname.startsWith('/api/site/git-stickers'))return await siteAdmin(request,env);
      if(url.pathname==='/api/site/presence')return await sitePresence(request,env);
      if(url.pathname.startsWith('/api/admin/'))return await siteAdmin(request,env);
      if (url.pathname.startsWith('/api/dragongif/'))return await dragonRouter(request,env);
      if (url.pathname.startsWith('/api/avatar/')||url.pathname.startsWith('/api/profile/avatar'))return await media(request,env);
      if (url.pathname.startsWith('/api/community/')) return await community(request,env,animeDetail);
      if (url.pathname.startsWith('/api/manga/social/')) return await mangaSocial(request,env);
      if (url.pathname.startsWith('/api/auth/')) return await auth(request,env);
      if (request.method !== 'GET') return json({ok:false,error:'Método não permitido.'},405,{Allow:'GET'});
      if (url.pathname === '/api/health') return json({ok:true,service:'AnimeDragon',version:'41.14.10',catalogVersion:CATALOG_VERSION,catalogSource:'AnimeFire',playbackProviders:providers().map(({id})=>id)});
      if(url.pathname==='/api/subtitles')return json({ok:true,available:false,subtitles:[],reason:'As legendas são fornecidas pela fonte de vídeo, quando disponíveis.'});
      if (url.pathname === '/api/playback/providers') return json({ok:true,providers:providers(env).map(({id,name,role})=>({id,name,role}))});
      if (url.pathname === '/api/playback') {
        const id=url.searchParams.get('id'),s=url.searchParams.get('season'),ep=url.searchParams.get('episode'),episodeId=url.searchParams.get('episodeId')||'';
        if (!animeFireId(id)||!/^\d{1,4}$/.test(s||'')||!/^\d{1,5}$/.test(ep||'')||Number(s)>1000||Number(ep)<1||Number(ep)>10000||(episodeId&&!animeFireId(episodeId)))
          throw fail(400,'Episódio inválido.');
        if(url.searchParams.has('provider')&&!['auto','animefire'].includes(url.searchParams.get('provider')))throw fail(400,'Provedor não encontrado.');
        const anime=await animeDetail(id),result=await animeFirePlayback(anime,Number(s),Number(ep),episodeId);
        const streams=result.streams||[];
        return json({ok:true,available:streams.length>0,streams,providers:[{id:'animefire',name:'AnimeFire',available:streams.length>0,reason:result.reason||''}],reason:streams.length?'':result.reason||'Nenhuma fonte disponível.'});
      }
      if (!/^\/api\/(?:catalog|nexus)\//.test(url.pathname)) throw fail(404,'Página não encontrada.');
      const isNexus=url.pathname.startsWith('/api/nexus/'),isNexusReader=/^\/api\/nexus\/capitulos\/\d+\/paginas$/.test(url.pathname);
      const cache=globalThis.caches?.default;
      const cacheUrl=new URL(url);cacheUrl.searchParams.set(isNexus?'_nexusCatalogVersion':'_catalogVersion',isNexus?NEXUS_CATALOG_VERSION:CATALOG_VERSION);
      const key=new Request(cacheUrl.toString(),{method:'GET'});
      const hit=cache?await cache.match(key):null;
      if (hit) return hit;
      const data=isNexus?await nexusCatalog(request,env):await catalog(request,env,ctx);
      const homeRequest=url.pathname==='/api/catalog/home';
      const response=json(data,200,{'Cache-Control':isNexusReader?'public, max-age=600, s-maxage=3600':isNexus?'public, max-age=30, s-maxage=60':data.summary?'public, max-age=15, s-maxage=15':homeRequest?'public, max-age=30, s-maxage=120':'public, max-age=60, s-maxage=60'});
      if (cache) ctx.waitUntil(cache.put(key,response.clone()));
      return response;
    } catch(e) {
      return json({ok:false,error:e.status?e.message:'Serviço temporariamente indisponível. Tente novamente.'},e.status || 503);
    }
  },
  async scheduled(controller,env,ctx) { if(env.DB) ctx.waitUntil(cleanupSessions(env)); }
};
