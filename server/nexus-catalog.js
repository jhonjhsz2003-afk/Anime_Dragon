const API='https://nexustoons.com/api/v1/';
const fail=(status,message)=>Object.assign(new Error(message),{status});
const boundedInt=(value,fallback,min,max)=>{const n=Number.parseInt(value,10);return Number.isFinite(n)?Math.max(min,Math.min(max,n)):fallback};
const clean=(value,max=180)=>String(value||'').trim().slice(0,max);
function basicHeader(clientId,secret){return 'Basic '+btoa(`${clientId}:${secret}`)}
function queryFrom(url,keys){const out=new URLSearchParams();for(const key of keys){const value=clean(url.searchParams.get(key),key==='busca'?120:180);if(value)out.set(key,value)}return out}
export async function nexusCatalog(request,env={}){
 const url=new URL(request.url),path=url.pathname,clientId=clean(env.NEXUS_CLIENT_ID||'anime-dragon',100),secret=String(env.NEXUS_CLIENT_SECRET||'');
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
