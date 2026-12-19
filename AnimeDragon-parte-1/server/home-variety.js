/** Distribui recomendações entre as vitrines sem repetir o mesmo anime. */
export function diversifyHomeRails(rails, limit=20){
 const names=['updated','recent','top','popular','trending'];
 const unique={};
 for(const name of names){
  const ids=new Set();
  unique[name]=(rails[name]||[]).filter(item=>{
   const id=String(item?.id||'');if(!/^[A-Za-z0-9_-]{1,80}$/.test(id)||ids.has(id))return false;
   ids.add(id);return true;
  });
 }
 const output=Object.fromEntries(names.map(name=>[name,[]]));
 const used=new Set();
 // Notícias da semana têm prioridade. As outras listas são alternadas para
 // impedir que uma vitrine consuma todos os animes antes da próxima.
 for(const item of unique.updated.slice(0,Math.min(limit,18))){output.updated.push(item);used.add(String(item.id))}
 const order=['recent','top','popular','trending'];
 for(let round=0;round<limit;round++){
  let madeProgress=false;
  for(const name of order){
   if(output[name].length>=limit)continue;
   const next=unique[name].find(item=>!used.has(String(item.id)));
   if(next){output[name].push(next);used.add(String(next.id));madeProgress=true}
  }
  if(!madeProgress)break;
 }
 // Catálogos pequenos não oferecem títulos exclusivos suficientes. Mantemos
 // o conteúdo das outras seções com um fallback curto, sem inventar títulos.
 for(const name of names){
  if(!unique[name].length)continue;
  for(const item of unique[name]){
   if(output[name].length>=Math.min(6,limit))break;
   if(!output[name].some(p=>String(p.id)===String(item.id)))output[name].push(item);
  }
 }
 return output;
}
