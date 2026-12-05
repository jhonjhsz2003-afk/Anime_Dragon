const API='https://api.animefire.one';
const SITE='https://animefire.one';
const CDN='akumast.net';
const REQUEST_TIMEOUT_MS=10000;
const normalize=value=>String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(value);
const safeUrl=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash?u:null}catch{return null}};
export async function catalogSourceJson(path,signal){
 const target=new URL(path,API);
 const timeout=AbortSignal.timeout(REQUEST_TIMEOUT_MS);
 const requestSignal=signal?AbortSignal.any([signal,timeout]):timeout;
 let response;
 try {
  response=await fetch(target,{headers:{Accept:'application/json, text/plain, */*',Referer:SITE+'/',Origin:SITE,'Accept-Language':'pt-BR,pt;q=0.9,en;q=0.7'},signal:requestSignal,redirect:'follow'});
 } catch(error) {
  // Mantém a causa técnica nos logs do Worker para distinguir DNS, bloqueio,
  // timeout e falha de conexão sem revelar detalhes ao visitante.
  console.error('[CatalogSource] fetch failed',{path:target.pathname+target.search,name:error?.name||'Error',message:String(error?.message||'').slice(0,240),cause:String(error?.cause?.message||'').slice(0,160)});
  throw error;
 }
 if(!response.ok){
  console.error('[CatalogSource] upstream HTTP error',{path:target.pathname+target.search,status:response.status,cfRay:response.headers.get('cf-ray')||null,contentType:response.headers.get('content-type')||null});
  throw Object.assign(new Error(`Origem HTTP ${response.status}`),{status:response.status===404?404:502});
 }
 const contentType=response.headers.get('content-type')||'';
 if(contentType && !/json/i.test(contentType)){
  console.error('[CatalogSource] non-JSON upstream response',{path:target.pathname+target.search,status:response.status,contentType});
  throw Object.assign(new Error('A origem retornou uma resposta que não é JSON.'),{status:502});
 }
 try { const data=await response.json(); if(!data || typeof data!=='object')throw new SyntaxError('Formato JSON inválido'); return data; }
 catch(error) {
  console.error('[CatalogSource] invalid JSON response',{path:target.pathname+target.search,status:response.status,contentType:response.headers.get('content-type')||null,name:error?.name||'Error'});
  throw error;
 }
}
export const validCatalogSourceId=value=>validId(value);
// Fail closed: the upstream feed can occasionally mix live-action or Korean titles.
// Keep only cards carrying explicit Japanese-anime identity; never infer from a poster or translated title.
export function isJapaneseAnimeCard(card){
 if(!card||typeof card!=='object')return false;
 const language=String(card.original_language||card.language||'').toLowerCase();
 const countries=card.origin_country||card.production_countries||card.countries||[];
 const countryCodes=(Array.isArray(countries)?countries:[]).map(x=>String(typeof x==='string'?x:x?.iso_3166_1||x?.code||'').toUpperCase());
 const format=String(card.format||card.type||card.media_type||'').toLowerCase();
 const title=String(card?.titles?.JP||card?.title_jp||card?.original_title||'').trim();
 const genres=Array.isArray(card.genre_ids)?card.genre_ids.map(Number):[];
 const genreNames=(Array.isArray(card.genres)?card.genres:[]).map(value=>String(typeof value==='string'?value:value?.name||'')).join(' ');
 if(language!=='ja'||!countryCodes.includes('JP')||!title)return false;
 if(/movie|film|live.?action|drama|korean|dorama/.test(format))return false;
 if(!genres.includes(16)&&!/(animation|animação|anime)/i.test(genreNames))return false;
 return true;
}
export const sourceCardToCatalog=card=>{
 const title=card?.titles?.BR||card?.titles?.US||card?.titles?.JP||'Sem título';
 const date=card?.published_at||'';
 return {id:String(card.id),media_type:'tv',provider_id:'primary',original_language:card?.original_language||null,origin_country:card?.origin_country||null,title,original_title:card?.titles?.JP||card?.titles?.US||'',overview:card?.synopsis||'',poster_path:card?.poster_src||null,backdrop_path:card?.backdrop_src||null,vote_average:Number(card?.score||0),first_air_date:date,genres:(card?.genres||[]).map(name=>({id:String(name).toLowerCase(),name})),status:card?.status||'',number_of_episodes:Number(card?.episode_count||0),seasons:(card?.seasons||[]).map(s=>({season_number:Number(s.number),episode_count:Number(s.episode_count)||0,air_date:s.premieres_at||null})),next_episode_to_air:card?.next_episode_to_air||null,last_episode_to_air:card?.last_episode_to_air||null,audio:card?.audio||''};
};
function animeFromDetails(payload){
 const d=payload?.data||{},hero=d.hero||{},episodes=Array.isArray(d.episodes)?d.episodes:[],starts=new Map((d.seasons||[]).map(s=>[Number(s.number),Number(s.first_episode_number)||1]));
 const maxEpisode=[...episodes].sort((a,b)=>(Number(b.season)||0)-(Number(a.season)||0)||(Number(b.number)||0)-(Number(a.number)||0))[0];
 const next=hero.next_air,seasonRows=(d.seasons||[]).map(s=>({season_number:Number(s.number),episode_count:episodes.filter(e=>Number(e.season)===Number(s.number)).length,air_date:s.premieres_at||null}));
 const card={...hero,episode_count:episodes.length,seasons:d.seasons||[],next_episode_to_air:next?{season_number:Number(maxEpisode?.season||1),episode_number:(Number(maxEpisode?.number)||0)+1,name:'Próximo episódio',air_date:next.date||''}:null,last_episode_to_air:maxEpisode?{season_number:Number(maxEpisode.season)||1,episode_number:Number(maxEpisode.number)||0,name:maxEpisode.title||'',air_date:maxEpisode.created_at?.slice(0,10)||''}:null};
 const item=sourceCardToCatalog(card);
 item.seasons=seasonRows;item.number_of_episodes=episodes.length;item.overview=hero.synopsis||'';item.original_title=hero.titles?.JP||hero.titles?.US||'';
 const recommendations=Array.isArray(d.recommendations)?d.recommendations:Array.isArray(d.recommendations?.items)?d.recommendations.items:[];
 item.recommendations=recommendations.map(sourceCardToCatalog);
 item.primary={id:String(hero.id||''),audio:hero.audio||'',age_rating:hero.age_rating||null,format:d.format||'tv',first_episode:hero.first_episode||null,trailer:hero.trailer||null,next_air:next||null,episode_starts:Object.fromEntries(starts)};
 return {item,episodes};
}
export async function catalogSourceDetail(id,signal){
 if(!validId(String(id)))throw Object.assign(new Error('ID de anime inválido.'),{status:400});
 return animeFromDetails(await catalogSourceJson(`/anime/${encodeURIComponent(id)}?v=3`,signal));
}
export async function catalogSourceSeason(id,season,signal){
 const {item,episodes}=await catalogSourceDetail(id,signal),number=Number(season);
 if(!item.seasons.some(row=>row.season_number===number))throw Object.assign(new Error('Temporada não encontrada.'),{status:404});
 const start=Number(item.primary.episode_starts[number])||1;
 return {item,season:{name:number?`Temporada ${number}`:'Especiais',episodes:episodes.filter(row=>Number(row.season)===number).sort((a,b)=>Number(a.number)-Number(b.number)).map(e=>({id:String(e.id),source_episode_id:String(e.id),name:e.title||`Episódio ${e.number}`,episode_number:Number(e.number),air_date:e.created_at?.slice(0,10)||'',runtime:null,still_path:e.still_src||null,overview:e.synopsis||'',season_number:number,audio:e.audio||'',absolute_episode_number:Number(e.number)+(start-1)}))}};
}
const namesOf=anime=>[...new Set([anime?.title,anime?.original_title].filter(x=>typeof x==='string'&&x.trim()).map(x=>x.trim()))].slice(0,5);
function findExact(rows,name){const key=normalize(name),matches=(rows||[]).filter(row=>Object.values(row?.titles||{}).some(value=>normalize(value)===key));return matches.length===1?matches[0]:null}
async function searchAnime(names,signal){for(const name of names){const matches=new Map(),first=await catalogSourceJson(`/animes/pesquisar?${new URLSearchParams({q:name,page:'1',v:'3'})}`,signal),last=Math.min(3,Number(first?.meta?.last_page)||1);for(const row of first?.data||[])if(Object.values(row?.titles||{}).some(value=>normalize(value)===normalize(name)))matches.set(String(row.id),row);for(let page=2;page<=last;page++){const payload=await catalogSourceJson(`/animes/pesquisar?${new URLSearchParams({q:name,page:String(page),v:'3'})}`,signal);for(const row of payload?.data||[])if(Object.values(row?.titles||{}).some(value=>normalize(value)===normalize(name)))matches.set(String(row.id),row);}if(matches.size===1)return matches.values().next().value;if(matches.size>1)return null;}return null;}
export async function catalogSourcePlayback(anime,season,episode,episodeId=''){
 try{
  const signal=AbortSignal.timeout(14000);
  let validAnimeId=String(anime?.id||anime?.primary?.id||'');
  if(!validId(validAnimeId)){
   const match=await searchAnime(namesOf(anime),signal);
   if(!match||!validId(String(match.id||'')))return {streams:[],reason:'Não foi possível encontrar uma correspondência exata para este anime.'};
   validAnimeId=String(match.id);
  }
  let selectedId=String(episodeId||'');
  if(!validId(selectedId)){
   const details=await catalogSourceJson(`/anime/${encodeURIComponent(validAnimeId)}?v=3`,signal),rows=details?.data?.episodes||[];
   const found=rows.filter(row=>Number(row.season||1)===Number(season)&&Number(row.number)===Number(episode));
   if(found.length!==1)return {streams:[],reason:found.length?'O episódio corresponde a mais de uma entrada.':'Não encontrei esse episódio.'};
   selectedId=String(found[0].id);
  }
  if(!validId(selectedId))return {streams:[],reason:'O ID do episódio é inválido.'};
  const playback=(await catalogSourceJson(`/episode/${encodeURIComponent(selectedId)}?v=3`,signal))?.data;
  const returnedAnimeId=String(playback?.anime?.id||playback?.anime_id||validAnimeId);
  const returnedSeason=Number(playback?.season??season),returnedEpisode=Number(playback?.number??episode);
  if(returnedAnimeId!==validAnimeId||returnedSeason!==Number(season)||returnedEpisode!==Number(episode))return {streams:[],reason:'O episódio não corresponde ao anime ou número selecionado.'};
  const streams=(playback?.streams||[]).filter(row=>!row?.is_offline&&typeof row?.url==='string').map((row,index)=>{const u=safeUrl(row.url);if(!u||u.hostname!==CDN||!u.pathname.startsWith('/i/'))return null;const audio=row.audio==='dublado'?'Dublado':'Legendado',chapters=(Array.isArray(row.chapters)?row.chapters:[]).map(chapter=>({type:String(chapter?.type||'').slice(0,40),start:Number(chapter?.start),end:Number(chapter?.end)})).filter(chapter=>chapter.type&&Number.isFinite(chapter.start)&&Number.isFinite(chapter.end)&&chapter.start>=0&&chapter.end>chapter.start);return {kind:'direct',url:u.href,type:'application/vnd.apple.mpegurl',name:`serviço de catálogo · ${audio}${row.is_mtl?' · tradução automática':''} · ${index+1}`,providerId:'primary',chapters,headers:{Referer:SITE+'/'}}}).filter(Boolean);
  return {streams,reason:streams.length?'':'Não há fonte online compatível para este episódio.'};
 }catch(error){
  const message=String(error?.message||'').replace(/[\r\n]+/g,' ').slice(0,180);
  const reason=error?.name==='TimeoutError'?'A consulta demorou demais.':error?.status?`O serviço de catálogo respondeu com erro HTTP ${error.status}.`:error instanceof SyntaxError?'O serviço retornou uma resposta inválida.':error?.name==='TypeError'?'Não foi possível conectar ao serviço de catálogo.':message?`Falha ao consultar o serviço de catálogo: ${message}`:'Não foi possível consultar o catálogo agora.';
  return {streams:[],reason};
 }
}
