const FORMATS=new Set(['TV','TV_SHORT','MOVIE','SPECIAL','OVA','ONA']);
const normalize=value=>String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const cache=new Map();
const CACHE_MS=30*60*1000;

function namesOf(card){
 return [...new Set([card?.titles?.BR,card?.titles?.US,card?.titles?.JP,card?.title,card?.original_title].filter(value=>typeof value==='string'&&value.trim()))];
}
function exactMatches(card,rows){
 const names=new Set(namesOf(card).map(normalize).filter(Boolean));
 return (rows||[]).filter(row=>[row?.title?.romaji,row?.title?.english,row?.title?.native,...(row?.synonyms||[])].some(value=>names.has(normalize(value))));
}

export async function verifyJapaneseCards(cards,fetcher=globalThis.fetch){
 const rows=(cards||[]).filter(card=>card?.id),unique=[...new Map(rows.map(card=>[String(card.id),card])).values()];
 const pending=[],keys=new Map(),now=Date.now();
 for(const card of unique){
  const name=namesOf(card)[0],key=normalize(name);
  if(!key)continue;
  const entry=cache.get(key);
  if(entry&&entry.until>now)continue;
  keys.set(String(card.id),key);pending.push({card,key,name});
 }
 if(pending.length&&typeof fetcher==='function'){
  try{
   const query='query { '+pending.map((entry,index)=>`item${index}: Page(page:1,perPage:5){ media(search:${JSON.stringify(entry.name)},type:ANIME){ id countryOfOrigin format title { romaji english native } synonyms } }`).join(' ')+' }';
   const response=await fetcher('https://graphql.anilist.co',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({query}),signal:AbortSignal.timeout(5500)});
   if(!response.ok)throw new Error('AniList HTTP '+response.status);
   const payload=await response.json();
   if(payload?.errors?.length)throw new Error('AniList verification unavailable');
   for(let index=0;index<pending.length;index++){
    const {card,key}=pending[index],matches=exactMatches(card,payload?.data?.[`item${index}`]?.media||[]);
    let japanese=null;
    if(matches.length){
     japanese=matches.some(item=>item.countryOfOrigin!=='JP')?false:matches.some(item=>item.countryOfOrigin==='JP'&&FORMATS.has(String(item.format||'').toUpperCase()));
    }
    cache.set(key,{value:japanese,until:Date.now()+CACHE_MS});
   }
  }catch{
   // A falha do AniList não bloqueia o catálogo AnimeFire; resultados conhecidos ficam em cache.
  }
 }
 return rows.filter(card=>{
  const key=normalize(namesOf(card)[0]);
  return !key||cache.get(key)?.value!==false;
 });
}
