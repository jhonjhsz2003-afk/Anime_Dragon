const API='https://api.animefire.one';
const SITE='https://animefire.one';
const CDN='akumast.net';
const normalize=value=>String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const safeUrl=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash?u:null}catch{return null}};
async function json(url,signal){const response=await fetch(url,{headers:{Accept:'application/json',Referer:SITE+'/',Origin:SITE,'Accept-Language':'pt-BR,pt;q=0.9,en;q=0.7'},signal,redirect:'error'});if(!response.ok)throw new Error(`HTTP ${response.status}`);return response.json()}
function namesOf(anime){return [...new Set([anime?.title,anime?.original_title,...(anime?.alternative_titles?.results||[]).map(x=>x.title),...(anime?.translations?.translations||[]).map(x=>x.data?.name)].filter(x=>typeof x==='string'&&x.trim()).map(x=>x.trim()))].slice(0,8)}
function findExact(rows,name){const key=normalize(name),matches=(rows||[]).filter(row=>Object.values(row?.titles||{}).some(value=>normalize(value)===key));return matches.length===1?matches[0]:null}
async function search(names,signal){for(const name of names){const url=new URL('/animes/pesquisar',API);url.searchParams.set('q',name);url.searchParams.set('page','1');url.searchParams.set('v','3');let payload=await json(url,signal),found=findExact(payload?.data,name);if(found)return found;const last=Math.min(4,Number(payload?.meta?.last_page)||1);for(let page=2;page<=last;page++){url.searchParams.set('page',String(page));payload=await json(url,signal);found=findExact(payload?.data,name);if(found)return found}}return null}
export async function animeFirePlayback(anime,season,episode){
 const names=namesOf(anime);if(!names.length)return {streams:[],reason:'Não há título para procurar no AnimeFire.'};
 try{
  const signal=AbortSignal.timeout(14000),match=await search(names,signal);if(!match?.id)return {streams:[],reason:'Não encontrei uma correspondência exata no AnimeFire.'};
  const detailsUrl=new URL(`/anime/${encodeURIComponent(match.id)}`,API);detailsUrl.searchParams.set('v','3');const details=(await json(detailsUrl,signal))?.data;
  const starts=new Map((details?.seasons||[]).map(row=>[Number(row.number),Number(row.first_episode_number)||1]));
  const found=(details?.episodes||[]).filter(row=>{const s=Number(row.season??1),n=Number(row.number),absolute=n+(starts.get(s)||1)-1;return s===season&&n===episode||(s===1&&season===1&&absolute===episode)});
  if(found.length!==1)return {streams:[],reason:found.length?'O episódio corresponde a mais de uma entrada.':'Não encontrei esse episódio no AnimeFire.'};
  const url=new URL(`/episode/${encodeURIComponent(found[0].id)}`,API);url.searchParams.set('v','3');const playback=(await json(url,signal))?.data;
  const streams=(playback?.streams||[]).filter(row=>!row?.is_offline&&typeof row?.url==='string').map((row,index)=>{const u=safeUrl(row.url);if(!u||u.hostname!==CDN||!u.pathname.startsWith('/i/'))return null;const audio=row.audio==='dublado'?'Dublado':'Legendado';return {kind:'direct',url:u.href,type:'application/vnd.apple.mpegurl',name:`AnimeFire · ${audio}${row.is_mtl?' · tradução automática':''} · ${index+1}`,providerId:'animefire',headers:{Referer:SITE+'/'}}}).filter(Boolean);
  return {streams,reason:streams.length?'':'Não há fonte online compatível para este episódio.'};
 }catch(error){return {streams:[],reason:error?.name==='TimeoutError'?'A consulta ao AnimeFire demorou demais.':'Não foi possível consultar o AnimeFire agora.'}}
}
