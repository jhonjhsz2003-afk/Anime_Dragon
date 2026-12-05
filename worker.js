import {createCache} from './server/cache.js';
import {animeFireId,animeFireJson,animeFireCardToCatalog,animeFireDetail,animeFireSeason,animeFirePlayback} from './server/anfire.js';
import {community} from './server/community.js';
import {auth,cleanupSessions} from './server/auth.js';
import {dragonRouter} from './server/dragongif.js';
import {contentSecurityPolicy} from './server/media-policy.js';
import {media} from './server/media.js';
import {providers} from './server/providers.js';

const CATALOG_VERSION='animefire-api-v1';
const catalogCache=createCache(240);
const fail=(status,message)=>Object.assign(new Error(message),{status});
const pageNumber=value=>Math.min(500,Math.max(1,Math.trunc(Number(value))||1));
export const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
async function animeDetail(id){return (await animeFireDetail(String(id))).item;}
function rows(payload){return (payload?.data||[]).map(animeFireCardToCatalog);}
async function catalog(request){
 const url=new URL(request.url),path=url.pathname;
 if(path==='/api/catalog/home'){
  const payload=await animeFireJson('/home?v=3'),carousels=new Map((payload?.data?.carousels||[]).map(row=>[row.key,row.items||[]]));
  const hero=rows({data:payload?.data?.hero?.items||[]}),trending=rows({data:carousels.get('top-airing')||[]}),top=rows({data:carousels.get('top-10')||[]}),popular=rows({data:carousels.get('most-liked')||[]}),recent=rows({data:carousels.get('new-animes')||[]});
  const updated=[];for(const ep of (carousels.get('new-episodes')||[]).slice(0,12)){try{const playback=(await animeFireJson(`/episode/${encodeURIComponent(ep.id)}?v=3`))?.data,animeId=playback?.anime?.id;if(!animeFireId(animeId))continue;const item=(await animeFireDetail(animeId)).item;item.last_episode_to_air={season_number:Number(playback.season)||1,episode_number:Number(playback.number)||1,name:playback.title||'',air_date:playback.created_at?.slice(0,10)||'',animefire_episode_id:String(ep.id)};updated.push(item);}catch{}}
  const featured=hero.length?hero:trending.slice(0,8),distinct=new Map([...trending,...hero,...popular].map(item=>[String(item.id),item]));
  return {ok:true,catalogVersion:CATALOG_VERSION,trending:trending.length?trending:[...distinct.values()],anime:trending,featured,updated,top,popular,upcoming:[],recent,trendingSource:'animefire',updatedAt:new Date().toISOString()};
 }
 if(path==='/api/catalog/search'){
  const q=url.searchParams.get('q')?.trim().slice(0,120)||'',page=pageNumber(url.searchParams.get('page'));
  if(!q)return {ok:true,results:[],page:1,totalPages:0};
  const payload=await animeFireJson(`/animes/pesquisar?${new URLSearchParams({q,page:String(page),v:'3'})}`);
  return {ok:true,results:rows(payload),page:Number(payload?.meta?.current_page)||page,totalPages:Math.min(500,Number(payload?.meta?.last_page)||0)};
 }
 if(path==='/api/catalog/discover'){
  const page=pageNumber(url.searchParams.get('page')),genre=url.searchParams.get('genre')||'',audio=url.searchParams.get('audio')||'';
  const params=new URLSearchParams({page:String(page),v:'3'});if(genre)params.set('genre',genre);if(audio)params.set('audio',audio);
  const payload=await animeFireJson(`/animes?${params}`);
  return {ok:true,results:rows(payload),page:Number(payload?.meta?.current_page)||page,totalPages:Math.min(500,Number(payload?.meta?.last_page)||0)};
 }
 if(path==='/api/catalog/releases'){
  const home=await animeFireJson('/home?v=3'),heroes=home?.data?.hero?.items||[],items=[];
  for(const row of heroes.slice(0,20)){try{const item=(await animeFireDetail(row.id)).item,next=item.next_episode_to_air;if(!next?.air_date)continue;items.push({key:`${item.id}:episode:${next.season_number}:${next.episode_number}:${next.air_date}`,kind:'episode',air_date:next.air_date,season_number:next.season_number,episode_number:next.episode_number,episode_name:next.name||'',anime:item});}catch{}}
  const page=pageNumber(url.searchParams.get('page'));return {ok:true,items:page===1?items:[],asOf:new Date().toISOString().slice(0,10),from:new Date().toISOString().slice(0,10),timeZone:'UTC',source:'AnimeFire',page,totalPages:items.length?1:0,hasMore:false,summary:url.searchParams.get('summary')==='1'};
 }
 const detail=path.match(/^\/api\/catalog\/tv\/([A-Za-z0-9_-]{1,80})$/);
 if(detail)return {ok:true,item:(await animeFireDetail(detail[1])).item};
 const season=path.match(/^\/api\/catalog\/tv\/([A-Za-z0-9_-]{1,80})\/season\/(\d{1,4})$/);
 if(season)return {ok:true,season:(await animeFireSeason(season[1],Number(season[2]))).season};
 const similar=path.match(/^\/api\/catalog\/tv\/([A-Za-z0-9_-]{1,80})\/recommendations$/);
 if(similar){const item=(await animeFireDetail(similar[1])).item;return {ok:true,results:item.recommendations||[]};}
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
      if (url.pathname.startsWith('/api/dragongif/'))return await dragonRouter(request,env);
      if (url.pathname.startsWith('/api/avatar/')||url.pathname.startsWith('/api/profile/avatar'))return await media(request,env);
      if (url.pathname.startsWith('/api/community/')) return await community(request,env,animeDetail);
      if (url.pathname.startsWith('/api/auth/')) return await auth(request,env);
      if (request.method !== 'GET') return json({ok:false,error:'Método não permitido.'},405,{Allow:'GET'});
      if (url.pathname === '/api/health') return json({ok:true,service:'AnimeDragon',version:'41.0.0',catalogVersion:CATALOG_VERSION,catalogSource:'AnimeFire',playbackProviders:providers().map(({id})=>id)});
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
      if (!/^\/api\/catalog\//.test(url.pathname)) throw fail(404,'Página não encontrada.');
      const cache=globalThis.caches?.default;
      const cacheUrl=new URL(url);cacheUrl.searchParams.set('_catalogVersion',CATALOG_VERSION);
      const key=new Request(cacheUrl.toString(),{method:'GET'});
      const hit=cache?await cache.match(key):null;
      if (hit) return hit;
      const data=await catalog(request,env,ctx);
      const homeRequest=url.pathname==='/api/catalog/home';
      const response=json(data,200,{'Cache-Control':data.summary?'public, max-age=15, s-maxage=15':homeRequest?'public, max-age=30, s-maxage=120':'public, max-age=60, s-maxage=60'});
      if (cache) ctx.waitUntil(cache.put(key,response.clone()));
      return response;
    } catch(e) {
      return json({ok:false,error:e.status?e.message:'Serviço temporariamente indisponível. Tente novamente.'},e.status || 503);
    }
  },
  async scheduled(controller,env,ctx) { if(env.DB) ctx.waitUntil(cleanupSessions(env)); }
};
