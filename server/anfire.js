const API='https://api.animefire.one';
const SITE='https://animefire.one';
const CDN='akumast.net';
const normalize=value=>String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const audioKind=value=>{const text=normalize(value);return /\b(dublado|dubbed|dub)\b/.test(text)?'dublado':/\b(legendado|subbed|sub)\b/.test(text)?'legendado':''};
const audioRank=value=>audioKind(value)==='dublado'?0:audioKind(value)==='legendado'?1:2;
const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(value);
const safeUrl=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash?u:null}catch{return null}};
export async function animeFireJson(path,signal){
 const response=await fetch(new URL(path,API),{headers:{Accept:'application/json',Referer:SITE+'/',Origin:SITE,'Accept-Language':'pt-BR,pt;q=0.9,en;q=0.7'},signal,redirect:'manual'});
 if(!response.ok)throw Object.assign(new Error(`AnimeFire HTTP ${response.status}`),{status:response.status===404?404:502});
 return response.json();
}
export const animeFireId=value=>validId(value);
export const animeFireCardToCatalog=card=>{
 const title=card?.titles?.BR||card?.titles?.US||card?.titles?.JP||'Sem título';
 const date=card?.published_at||'';
 return {id:String(card.id),media_type:'tv',provider_id:'animefire',title,original_title:card?.titles?.JP||card?.titles?.US||'',overview:card?.synopsis||'',poster_path:card?.poster_src||null,backdrop_path:card?.backdrop_src||null,vote_average:Number(card?.score||0),first_air_date:date,genres:(card?.genres||[]).map(name=>({id:String(name).toLowerCase(),name})),status:card?.status||'',number_of_episodes:Number(card?.episode_count||0),seasons:(card?.seasons||[]).map(s=>({season_number:Number(s.number),episode_count:Number(s.episode_count)||0,air_date:s.premieres_at||null})),next_episode_to_air:card?.next_episode_to_air||null,last_episode_to_air:card?.last_episode_to_air||null,audio:card?.audio||'',animefire_poster_src:card?.poster_src||null,animefire_backdrop_src:card?.backdrop_src||null};
};
function animeFromDetails(payload){
 const d=payload?.data||{},hero=d.hero||{},episodes=Array.isArray(d.episodes)?d.episodes:[],starts=new Map((d.seasons||[]).map(s=>[Number(s.number),Number(s.first_episode_number)||1]));
 const maxEpisode=[...episodes].sort((a,b)=>(Number(b.season)||0)-(Number(a.season)||0)||(Number(b.number)||0)-(Number(a.number)||0))[0];
 const next=hero.next_air,seasonRows=(d.seasons||[]).map(s=>({season_number:Number(s.number),episode_count:new Set(episodes.filter(e=>Number(e.season)===Number(s.number)).map(e=>Number(e.number))).size,air_date:s.premieres_at||null}));
 const card={...hero,episode_count:episodes.length,seasons:d.seasons||[],next_episode_to_air:next?{season_number:Number(maxEpisode?.season||1),episode_number:(Number(maxEpisode?.number)||0)+1,name:'Próximo episódio',air_date:next.date||''}:null,last_episode_to_air:maxEpisode?{season_number:Number(maxEpisode.season)||1,episode_number:Number(maxEpisode.number)||0,name:maxEpisode.title||'',air_date:maxEpisode.created_at?.slice(0,10)||''}:null};
 const item=animeFireCardToCatalog(card);
 item.seasons=seasonRows;item.number_of_episodes=seasonRows.reduce((sum,s)=>sum+s.episode_count,0);item.overview=hero.synopsis||'';item.original_title=hero.titles?.JP||hero.titles?.US||'';
 const recommendations=Array.isArray(d.recommendations)?d.recommendations:Array.isArray(d.recommendations?.items)?d.recommendations.items:[];
 item.recommendations=recommendations.map(animeFireCardToCatalog);
 item.animefire={id:String(hero.id||''),audio:hero.audio||'',age_rating:hero.age_rating||null,format:d.format||'tv',first_episode:hero.first_episode||null,trailer:hero.trailer||null,next_air:next||null,episode_starts:Object.fromEntries(starts)};
 return {item,episodes};
}
export async function animeFireDetail(id,signal){
 if(!validId(String(id)))throw Object.assign(new Error('ID AnimeFire inválido.'),{status:400});
 return animeFromDetails(await animeFireJson(`/anime/${encodeURIComponent(id)}?v=3`,signal));
}
export async function animeFireSeason(id,season,signal){
 const {item,episodes}=await animeFireDetail(id,signal),number=Number(season);
 if(!item.seasons.some(row=>row.season_number===number))throw Object.assign(new Error('Temporada não encontrada.'),{status:404});
 const start=Number(item.animefire.episode_starts[number])||1;
 const groups=new Map();
 for(const row of episodes.filter(row=>Number(row.season)===number)){
  const key=Number(row.number);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);
 }
 const rows=[...groups.entries()].sort((a,b)=>a[0]-b[0]).map(([ep,entries])=>{
  const variants=[...entries].sort((a,b)=>audioRank(a.audio)-audioRank(b.audio)).map(e=>({id:String(e.id),audio:audioKind(e.audio)||e.audio||''}));
  const e=entries.find(row=>String(row.id)===variants[0].id);
  return {id:String(e.id),animefire_episode_id:String(e.id),episode_variants:variants,name:e.title||`Episódio ${e.number}`,episode_number:ep,air_date:e.created_at?.slice(0,10)||'',runtime:null,still_path:e.still_src||null,overview:e.synopsis||'',season_number:number,audio:audioKind(e.audio)||e.audio||'',absolute_episode_number:ep+(start-1)};
 });
 return {item,season:{name:number?`Temporada ${number}`:'Especiais',episodes:rows}};
}
const namesOf=anime=>[...new Set([anime?.title,anime?.original_title].filter(x=>typeof x==='string'&&x.trim()).map(x=>x.trim()))].slice(0,5);
function findExact(rows,name){const key=normalize(name),matches=(rows||[]).filter(row=>Object.values(row?.titles||{}).some(value=>normalize(value)===key));return matches.length===1?matches[0]:null}
async function searchAnime(names,signal){for(const name of names){const matches=new Map(),first=await animeFireJson(`/animes/pesquisar?${new URLSearchParams({q:name,page:'1',v:'3'})}`,signal),last=Math.min(3,Number(first?.meta?.last_page)||1);for(const row of first?.data||[])if(Object.values(row?.titles||{}).some(value=>normalize(value)===normalize(name)))matches.set(String(row.id),row);for(let page=2;page<=last;page++){const payload=await animeFireJson(`/animes/pesquisar?${new URLSearchParams({q:name,page:String(page),v:'3'})}`,signal);for(const row of payload?.data||[])if(Object.values(row?.titles||{}).some(value=>normalize(value)===normalize(name)))matches.set(String(row.id),row);}if(matches.size===1)return matches.values().next().value;if(matches.size>1)return null;}return null;}
export async function animeFirePlayback(anime,season,episode,episodeId=''){
 try{
  const signal=AbortSignal.timeout(14000);
  let validAnimeId=String(anime?.id||anime?.animefire?.id||'');
  if(!validId(validAnimeId)){
   const match=await searchAnime(namesOf(anime),signal);
   if(!match||!validId(String(match.id||'')))return {streams:[],reason:'Não foi possível encontrar uma correspondência exata no AnimeFire.'};
   validAnimeId=String(match.id);
  }
  let selectedId=String(episodeId||'');
  if(!validId(selectedId)){
   const details=await animeFireJson(`/anime/${encodeURIComponent(validAnimeId)}?v=3`,signal),rows=details?.data?.episodes||[];
   const found=rows.filter(row=>Number(row.season||1)===Number(season)&&Number(row.number)===Number(episode));
   if(found.length!==1)return {streams:[],reason:found.length?'O episódio corresponde a mais de uma entrada.':'Não encontrei esse episódio no AnimeFire.'};
   selectedId=String(found[0].id);
  }
  if(!validId(selectedId))return {streams:[],reason:'O ID do episódio AnimeFire é inválido.'};
  const playback=(await animeFireJson(`/episode/${encodeURIComponent(selectedId)}?v=3`,signal))?.data;
  const returnedAnimeId=String(playback?.anime?.id||playback?.anime_id||validAnimeId);
  const returnedSeason=Number(playback?.season??season),returnedEpisode=Number(playback?.number??episode);
  if(returnedAnimeId!==validAnimeId||returnedSeason!==Number(season)||returnedEpisode!==Number(episode))return {streams:[],reason:'O episódio não corresponde ao anime ou número selecionado.'};
  const streams=(playback?.streams||[]).filter(row=>!row?.is_offline&&typeof row?.url==='string').map((row,index)=>{const u=safeUrl(row.url);if(!u||u.hostname!==CDN||!u.pathname.startsWith('/i/'))return null;const audio=audioKind(row.audio),label=audio==='dublado'?'Dublado':audio==='legendado'?'Legendado':'Áudio não informado',chapters=(Array.isArray(row.chapters)?row.chapters:[]).map(chapter=>({type:String(chapter?.type||'').slice(0,40),start:Number(chapter?.start),end:Number(chapter?.end)})).filter(chapter=>chapter.type&&Number.isFinite(chapter.start)&&Number.isFinite(chapter.end)&&chapter.start>=0&&chapter.end>chapter.start);return {kind:'direct',url:u.href,type:'application/vnd.apple.mpegurl',audio,name:`AnimeFire · ${label}${row.is_mtl?' · tradução automática':''} · ${index+1}`,providerId:'animefire',chapters,headers:{Referer:SITE+'/'}}}).filter(Boolean).sort((a,b)=>audioRank(a.audio)-audioRank(b.audio));
  return {streams,reason:streams.length?'':'Não há fonte online compatível para este episódio.'};
 }catch(error){return {streams:[],reason:error?.name==='TimeoutError'?'A consulta ao AnimeFire demorou demais.':'Não foi possível consultar o AnimeFire agora.'}}
}
