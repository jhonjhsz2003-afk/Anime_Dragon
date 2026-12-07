const API='https://nexustoons.com/api/v1/';
const NEXUS_ORIGIN='https://nexustoons.com';
const NEXUS_CIPHER_SECRET='OrionNexus2025CryptoKey!Secure';
const fail=(status,message)=>Object.assign(new Error(message),{status});
const boundedInt=(value,fallback,min,max)=>{const n=Number.parseInt(value,10);return Number.isFinite(n)?Math.max(min,Math.min(max,n)):fallback};
const clean=(value,max=180)=>String(value||'').trim().slice(0,max);
function basicHeader(clientId,secret){return 'Basic '+btoa(`${clientId}:${secret}`)}
function queryFrom(url,keys){const out=new URLSearchParams();for(const key of keys){const value=clean(url.searchParams.get(key),key==='busca'?120:180);if(value)out.set(key,value)}return out}
function makeSbox(key){const box=Uint8Array.from({length:256},(_,i)=>i);let j=0;for(let i=0;i<256;i++){j=(j+box[i]+key[i%key.length])%256;[box[i],box[j]]=[box[j],box[i]]}const inverse=new Uint8Array(256);for(let i=0;i<256;i++)inverse[box[i]]=i;return inverse}
function rotateRight(value,bits){bits%=8;return 255&(value>>>bits|value<<8-bits)}
async function decodeChapter(envelope){
 if(!envelope||typeof envelope.d!=='string'||!Number.isInteger(envelope.k)||![1,2].includes(envelope.v))throw fail(502,'A Nexus retornou um capítulo em formato inválido.');
 const index=envelope.v===1?0:envelope.k;if(index<0||index>=5)throw fail(502,'A Nexus retornou uma versão de capítulo não suportada.');
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(`_orion_key_${index}_v2_${NEXUS_CIPHER_SECRET}`)),key=new Uint8Array(hash),inverse=makeSbox(key),binary=atob(envelope.d),input=Uint8Array.from(binary,c=>c.charCodeAt(0)),output=new Uint8Array(input.length);
 for(let i=input.length-1;i>=0;i--){let value=input[i]^(i>0?input[i-1]:key[key.length-1]);value=inverse[value];const shift=((key[(i+3)%key.length]+(i&255))&255)%7+1;output[i]=rotateRight(value,shift)^key[i%key.length]}
 try{return JSON.parse(new TextDecoder().decode(output))}catch{throw fail(502,'Não foi possível abrir as páginas deste capítulo.')}
}
async function nexusReaderChapter(chapterId,url){
 let response;try{response=await fetch(`${NEXUS_ORIGIN}/api/chapter/${chapterId}`,{headers:{Accept:'application/json, text/plain, */*','Referer':`${NEXUS_ORIGIN}/`,'Origin':NEXUS_ORIGIN,'User-Agent':'Mozilla/5.0 (compatible; AnimeDragon/40.3; +https://site.anime-dragon.workers.dev)'},signal:AbortSignal.timeout(15000)})}catch(error){throw fail(503,error?.name==='TimeoutError'?'O capítulo demorou para responder.':'Não foi possível buscar o capítulo na NexusToons.')}
 if(!response.ok)throw fail(response.status===404?404:response.status===403?403:503,response.status===404?'Capítulo não encontrado na NexusToons.':response.status===403?'A NexusToons não liberou este capítulo.':'A NexusToons não conseguiu carregar o capítulo.');
 const envelope=await response.json().catch(()=>null),chapter=envelope?.d?await decodeChapter(envelope):envelope;
 if(!chapter||typeof chapter!=='object')throw fail(502,'A Nexus retornou os dados do capítulo em formato inválido.');
 const manga=chapter.manga||{};
 if(manga.isNsfw&&url.searchParams.get('adulto')!=='incluir')throw fail(403,'Ative “Incluir obras +18” para abrir este capítulo.');
 const access=String(chapter.accessLevel||'').toLowerCase();if(chapter.isVipOnly||access!=='public'||Number(chapter.coinCost||0)>0)throw fail(403,'Este capítulo exige acesso autorizado na NexusToons.');
 const pages=Array.isArray(chapter.pages)?chapter.pages.map((page,index)=>({pageNumber:Number(page.pageNumber)||index+1,imageUrl:page.imageUrl})).filter(page=>{try{const host=new URL(page.imageUrl).hostname;return host==='img.nx-toons.xyz'||host.endsWith('.nx-toons.xyz')}catch{return false}}).sort((a,b)=>a.pageNumber-b.pageNumber):[];
 const content=typeof chapter.content==='string'?chapter.content:typeof chapter.textContent==='string'?chapter.textContent:'';
 if(chapter.contentType==='images'&&!pages.length)throw fail(502,'A Nexus não retornou imagens para este capítulo.');
 if(chapter.contentType!=='images'&&!content)throw fail(502,'A Nexus não retornou o texto deste capítulo.');
 return{ok:true,contentType:chapter.contentType==='images'?'images':'text',manga:{id:manga.id,title:manga.title||'',slug:manga.slug||''},chapter:{id:chapter.id||chapterId,number:String(chapter.number||''),title:chapter.title||'',totalPages:Number(chapter.totalPages)||pages.length},pages,content};
}
export async function nexusCatalog(request,env={}){
 const url=new URL(request.url),path=url.pathname,clientId=clean(env.NEXUS_CLIENT_ID||'anime-dragon',100),secret=String(env.NEXUS_CLIENT_SECRET||'');
 const reader=path.match(/^\/api\/nexus\/capitulos\/(\d{1,12})\/paginas$/);if(reader)return nexusReaderChapter(reader[1],url);
 if(!secret)throw fail(503,'Catálogo Nexus sem configuração: adicione NEXUS_CLIENT_SECRET aos secrets do Worker.');
 let endpoint='',params=new URLSearchParams();
 if(path==='/api/nexus/obras'){
  params=queryFrom(url,['ordem','busca','tipo','status','genero','atualizadas_desde','adulto']);params.set('pagina',String(boundedInt(url.searchParams.get('pagina'),1,1,10000)));params.set('por_pagina',String(boundedInt(url.searchParams.get('por_pagina'),30,1,100)));
  if(!params.has('ordem'))params.set('ordem','atualizadas');if(!['incluir','somente'].includes(params.get('adulto')))params.delete('adulto');endpoint='catalogo/obras';
 }else if(path==='/api/nexus/generos'){endpoint='catalogo/generos';}
 else if(path==='/api/nexus/lancamentos'){params=queryFrom(url,['desde','adulto']);params.set('limite',String(boundedInt(url.searchParams.get('limite'),50,1,200)));if(!['incluir','somente'].includes(params.get('adulto')))params.delete('adulto');endpoint='catalogo/lancamentos';}
 else{
  const match=path.match(/^\/api\/nexus\/obras\/([^/]+)(\/capitulos)?$/);if(!match)throw fail(404,'Rota Nexus não encontrada.');let id;try{id=decodeURIComponent(match[1])}catch{throw fail(400,'ID ou slug inválido.')};if(!id||id.length>180||/[\u0000-\u001f/\\]/.test(id))throw fail(400,'ID ou slug inválido.');
  if(match[2]){params.set('pagina',String(boundedInt(url.searchParams.get('pagina'),1,1,10000)));params.set('por_pagina',String(boundedInt(url.searchParams.get('por_pagina'),100,1,500)));const order=clean(url.searchParams.get('ordem'),20);if(order)params.set('ordem',order);endpoint=`catalogo/obras/${encodeURIComponent(id)}/capitulos`;}
  else{params=queryFrom(url,['adulto']);if(!['incluir','somente'].includes(params.get('adulto')))params.delete('adulto');endpoint=`catalogo/obras/${encodeURIComponent(id)}`;}
 }
 const target=new URL(endpoint,API);target.search=params.toString();let response;try{response=await fetch(target,{headers:{Accept:'application/json',Authorization:basicHeader(clientId,secret)},signal:AbortSignal.timeout(12000)});}catch(error){throw fail(503,error?.name==='TimeoutError'?'A Catálogo API Nexus demorou para responder.':'Não foi possível conectar à Catálogo API Nexus.');}
 const payload=await response.json().catch(()=>null);if(!response.ok){const message=response.status===401?'A Nexus rejeitou as credenciais do app. Confira NEXUS_CLIENT_SECRET.':response.status===403?'A Nexus negou acesso a este conteúdo ou app.':response.status===429?'Limite de chamadas da Nexus atingido; aguarde um pouco e tente novamente.':'A Catálogo API Nexus retornou um erro.';throw fail(response.status>=500?503:response.status,message)}if(!payload||typeof payload!=='object')throw fail(502,'A Catálogo API Nexus retornou JSON inválido.');return payload;
}
