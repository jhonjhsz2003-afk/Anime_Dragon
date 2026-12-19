import {database} from './database.js';
import {getUser,throttle} from './auth.js';
import {imageType,MAX_AVATAR_BYTES} from './media.js';

const fail=(status,message)=>Object.assign(new Error(message),{status});
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
const DEFAULT_CONFIG=Object.freeze({backgroundAsset:'/assets/fundo-natal.jpg',backgroundColor:'#080808',panelColor:'#131313',accentColor:'#67c8ff',textColor:'#fafafa',overlay:56,stickers:[]});
const PLACEMENTS=new Set(['global','header','hero','updated','popular','top','recent','content','footer']);
const assetId=value=>typeof value==='string'&&/^[a-f0-9-]{36}$/i.test(value);
const staticAsset=value=>typeof value==='string'&&/^\/assets\/(?!profile-media\/)[a-z0-9_./-]+\.(?:png|jpe?g|webp|gif)$/i.test(value)&&!value.split('/').some(part=>part==='.'||part==='..');
const gitStickerAsset=value=>typeof value==='string'&&/^\/api\/site\/git-stickers(?:-commit)?\/[A-Za-z0-9_-]{8,240}\/[a-f0-9]{40}$/i.test(value);
const assetRef=value=>assetId(value)||staticAsset(value)||gitStickerAsset(value);
const color=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
const bounded=(value,min,max)=>Math.max(min,Math.min(max,Number.isFinite(Number(value))?Number(value):min));
const defaults=()=>({...DEFAULT_CONFIG,stickers:[]});

function validateConfig(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw fail(400,'Configuração inválida.');
 const stickers=Array.isArray(input.stickers)?input.stickers:[];
 if(stickers.length>20)throw fail(400,'Use no máximo 20 figurinhas por vez.');
 const cleanStickers=stickers.map(item=>{
  if(!item||typeof item!=='object'||!assetRef(item.asset))throw fail(400,'Escolha uma figurinha válida.');
  return {asset:item.asset,placement:PLACEMENTS.has(item.placement)?item.placement:'global',x:Math.round(bounded(item.x,0,100)*100)/100,y:Math.round(bounded(item.y,0,100)*100)/100,size:Math.round(bounded(item.size,32,220)),rotation:Math.round(bounded(item.rotation,-360,360)),opacity:Math.round(item.opacity===undefined?100:bounded(item.opacity,0,100)),flipX:item.flipX===true,flipY:item.flipY===true};
 });
 const config={backgroundAsset:input.backgroundAsset===null?null:input.backgroundAsset,backgroundColor:input.backgroundColor,panelColor:input.panelColor,accentColor:input.accentColor,textColor:input.textColor,overlay:Math.round(bounded(input.overlay,0,85)),stickers:cleanStickers};
 if(config.backgroundAsset!==null&&!assetRef(config.backgroundAsset))throw fail(400,'Escolha uma imagem de fundo válida.');
 for(const key of ['backgroundColor','panelColor','accentColor','textColor'])if(!color(config[key]))throw fail(400,'Uma das cores escolhidas é inválida.');
 return config;
}
async function readBounded(request,max){
 const declared=Number(request.headers.get('Content-Length'));if(declared>max)throw fail(413,'Essa imagem excede o limite de 1,9 MB.');
 const reader=request.body?.getReader();if(!reader)throw fail(400,'Selecione uma imagem para enviar.');
 const chunks=[];let length=0;
 while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>max){await reader.cancel();throw fail(413,'Essa imagem excede o limite de 1,9 MB.');}chunks.push(value)}
 const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}return bytes;
}
async function readConfig(db){const row=await db.prepare('SELECT config FROM site_settings WHERE id=1').first();if(!row)return defaults();try{return validateConfig(JSON.parse(row.config))}catch{return defaults()}}
async function requireAdmin(request,env){const user=await getUser(request,env);if(!user)throw fail(401,'Entre na sua conta de proprietário para acessar esta área.');if(!env.ADMIN_USER_ID||String(user.id)!==String(env.ADMIN_USER_ID))throw fail(403,'Acesso restrito ao proprietário do site.');return user}
async function adminApi(request,env){
 env=await database(env);const url=new URL(request.url),user=await requireAdmin(request,env),path=url.pathname;
 if(path==='/api/admin/analytics'){
  if(request.method!=='GET')throw fail(405,'Método não permitido.');const now=Date.now(),cutoff=now-120000,minute=Math.floor(now/60000),sinceDate=new Date(now-13*86400000).toISOString().slice(0,10);
  const [counts,registrations]=await Promise.all([
   env.DB.prepare('SELECT (SELECT COUNT(*) FROM users) total,(SELECT COUNT(*) FROM site_presence WHERE last_seen>=?) online,(SELECT COUNT(DISTINCT user_id) FROM site_presence WHERE last_seen>=? AND user_id IS NOT NULL) active').bind(cutoff,cutoff).first(),
   env.DB.prepare('SELECT substr(created_at,1,10) day,COUNT(*) total FROM users WHERE created_at>=? GROUP BY substr(created_at,1,10) ORDER BY day').bind(sinceDate).all()
  ]);
  const total=Number(counts?.total)||0,live=Number(counts?.online)||0;
  await env.DB.prepare('INSERT INTO site_traffic_minute(minute,online_sessions,registered_total) VALUES(?,?,?) ON CONFLICT(minute) DO UPDATE SET online_sessions=excluded.online_sessions,registered_total=excluded.registered_total').bind(minute,live,total).run();
  await env.DB.prepare('DELETE FROM site_traffic_minute WHERE minute<?').bind(minute-10080).run();
  const history=await env.DB.prepare('SELECT minute,online_sessions onlineSessions,registered_total registeredTotal FROM site_traffic_minute WHERE minute>=? ORDER BY minute').bind(minute-59).all();
  return json({ok:true,asOf:new Date(now).toISOString(),onlineSessions:live,activeAccounts:Number(counts?.active)||0,totalAccounts:total,registrations:(registrations.results||[]).map(row=>({day:row.day,total:Number(row.total)||0})),traffic:(history.results||[])});
 }
 if(path==='/api/admin/git-stickers'){
  if(request.method!=='GET')throw fail(405,'Método não permitido.');
  const cache=globalThis.caches?.default,cacheKey=new Request(`${url.origin}/__cache/anime-dragon-git-stickers-main-v1`),refresh=url.searchParams.get('refresh')==='1';
  if(refresh)await throttle(env,`admin-git-stickers:${user.id}`,8);
  if(!refresh&&cache){const hit=await cache.match(cacheKey);if(hit)return new Response(hit.body,{headers:{...Object.fromEntries(hit.headers),'Cache-Control':'private, no-store','X-Sticker-Source':'github-cache'}})}
  try{
   let files,commitRef=null;
   let response;try{response=await fetch('https://api.github.com/repos/jhonjhsz2003-afk/AnimeDragon/contents/personagems?ref=main',{headers:{Accept:'application/vnd.github+json','User-Agent':'AnimeDragon-admin-sticker-library'},signal:AbortSignal.timeout(9000)})}catch{}
   if(response?.ok){files=await response.json();if(!Array.isArray(files))throw fail(502,'A pasta de figurinhas do GitHub não retornou uma lista válida.')}
   else{
    const page=await fetch('https://github.com/jhonjhsz2003-afk/AnimeDragon/tree/main/personagems',{headers:{Accept:'text/html','User-Agent':'Mozilla/5.0 AnimeDragon sticker-library'},signal:AbortSignal.timeout(9000)});
    if(!page.ok)throw fail(502,'O GitHub não respondeu ao atualizar a biblioteca.');
    const html=await page.text(),embedded=html.match(/<script type="application\/json" data-target="react-app\.embeddedData">([\s\S]*?)<\/script>/),payload=embedded?JSON.parse(embedded[1])?.payload?.codeViewTreeRoute:null,items=payload?.tree?.items,oid=payload?.refInfo?.currentOid;
    if(!Array.isArray(items)||!/^[a-f0-9]{40}$/i.test(String(oid||'')))throw fail(502,'Não foi possível ler a pasta de figurinhas do GitHub.');
    commitRef=oid;files=items.map(item=>({type:item.contentType==='file'?'file':'dir',name:item.name,sha:oid,size:0}));
   }
   const assets=files.filter(item=>item?.type==='file'&&typeof item.name==='string'&&/\.(?:png|jpe?g|webp|gif|jfif)$/i.test(item.name)&&typeof item.sha==='string'&&/^[a-f0-9]{40}$/i.test(item.sha)&&(!item.size||Number(item.size)<=10000000)&&!/[\\/\u0000-\u001f]/.test(item.name)&&!item.name.includes('..')).map(item=>({name:item.name,sha:item.sha,size:Number(item.size)||0,url:`/api/site/git-stickers${commitRef?'-commit':''}/${base64Url(item.name)}/${item.sha}`})).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
   const result=json(assets,200,{'Cache-Control':'private, no-store','X-Sticker-Source':'github'});
   if(cache)await cache.put(cacheKey,new Response(JSON.stringify(assets),{headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=60','X-Content-Type-Options':'nosniff'}}));
   return result;
  }catch(error){if(cache){const stale=await cache.match(cacheKey);if(stale)return new Response(stale.body,{headers:{...Object.fromEntries(stale.headers),'Cache-Control':'private, no-store','X-Sticker-Source':'github-stale'}})}throw error.status?error:fail(502,'Não foi possível consultar as figurinhas do GitHub agora. Tente atualizar novamente em instantes.')}
 }
 if(path==='/api/admin/site/config'){
  if(request.method==='GET'){const [config,assets]=await Promise.all([readConfig(env.DB),env.DB.prepare('SELECT id,name,mime,created_at createdAt FROM site_assets ORDER BY created_at DESC LIMIT 50').all()]);return json({ok:true,config,assets:assets.results||[]})}
  if(request.method!=='PUT')throw fail(405,'Método não permitido.');if(request.headers.get('Origin')!==url.origin)throw fail(403,'Origem inválida.');
  const text=await request.text();if(text.length>12000)throw fail(413,'Configuração muito longa.');let body;try{body=JSON.parse(text)}catch{throw fail(400,'Configuração inválida.')}
  const config=body.restoreDefaults===true?defaults():validateConfig(body.config);
  const ids=[config.backgroundAsset,...config.stickers.map(item=>item.asset)].filter(assetId);
  if(ids.length){const placeholders=ids.map(()=>'?').join(',');const rows=await env.DB.prepare(`SELECT id FROM site_assets WHERE id IN (${placeholders})`).bind(...ids).all();const found=new Set((rows.results||[]).map(row=>row.id));if(ids.some(id=>!found.has(id)))throw fail(400,'Uma mídia selecionada não existe mais. Atualize a biblioteca e tente de novo.');}
  const now=new Date().toISOString();await env.DB.prepare('INSERT INTO site_settings(id,config,updated_at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET config=excluded.config,updated_at=excluded.updated_at').bind(JSON.stringify(config),now).run();return json({ok:true,config});
 }
 if(path==='/api/admin/site/assets'){
  if(request.method!=='POST')throw fail(405,'Método não permitido.');if(request.headers.get('Origin')!==url.origin)throw fail(403,'Origem inválida.');if(!/^image\/(?:png|jpeg|webp|gif)$/.test(request.headers.get('Content-Type')||''))throw fail(415,'Envie PNG, JPG, WebP ou GIF.');
  await throttle(env,`admin-upload:${user.id}`,35);const bytes=await readBounded(request,MAX_AVATAR_BYTES),mime=imageType(bytes);if(!mime)throw fail(415,'O arquivo não parece ser uma imagem válida.');
  const count=await env.DB.prepare('SELECT COUNT(*) total FROM site_assets').first();if(Number(count?.total)>=50)throw fail(409,'A biblioteca atingiu 50 arquivos. Remova mídias antigas antes de enviar mais.');
  let name='imagem';try{name=decodeURIComponent(request.headers.get('X-Asset-Name')||'imagem')}catch{}name=name.replace(/[\p{Cc}\p{Cf}<>:"/\\|?*]/gu,' ').trim().slice(0,100)||'imagem';
  const id=crypto.randomUUID(),createdAt=new Date().toISOString();await env.DB.prepare('INSERT INTO site_assets(id,name,mime,data,created_at) VALUES(?,?,?,?,?)').bind(id,name,mime,bytes,createdAt).run();
  return json({ok:true,asset:{id,name,mime,createdAt,url:`/api/site/assets/${id}`}});
 }
 const remove=path.match(/^\/api\/admin\/site\/assets\/([a-f0-9-]{36})$/i);
 if(remove){if(request.method!=='DELETE')throw fail(405,'Método não permitido.');if(request.headers.get('Origin')!==url.origin)throw fail(403,'Origem inválida.');const config=await readConfig(env.DB);if(config.backgroundAsset===remove[1]||config.stickers.some(item=>item.asset===remove[1]))throw fail(409,'Remova essa mídia do fundo ou das figurinhas antes de excluí-la.');const result=await env.DB.prepare('DELETE FROM site_assets WHERE id=?').bind(remove[1]).run();if(!(result.meta?.changes??result.changes??0))throw fail(404,'Mídia não encontrada.');return json({ok:true});}
 throw fail(404,'Área administrativa não encontrada.');
}
async function publicApi(request,env){
 const path=new URL(request.url).pathname;
 if(path==='/api/site/config'){
  if(request.method!=='GET')throw fail(405,'Método não permitido.');env=await database(env);const config=await readConfig(env.DB);return json({ok:true,config},200,{'Cache-Control':'public, max-age=30, s-maxage=30'});
 }
 const gitImage=path.match(/^\/api\/site\/git-stickers(-commit)?\/([A-Za-z0-9_-]{8,240})\/([a-f0-9]{40})$/i);
 if(gitImage){
  if(request.method!=='GET')throw fail(405,'Método não permitido.');let name;
  try{const encoded=gitImage[2].replace(/-/g,'+').replace(/_/g,'/'),bytes=Uint8Array.from(atob(encoded),char=>char.charCodeAt(0));name=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{throw fail(400,'Figurinha inválida.')}
  if(!name||name.length>240||name.includes('..')||/[\\/\u0000-\u001f]/.test(name)||!/\.(?:png|jpe?g|webp|gif|jfif)$/i.test(name))throw fail(400,'Figurinha inválida.');
  const isCommit=Boolean(gitImage[1]),revision=isCommit?gitImage[3]:'main',upstream=`https://raw.githubusercontent.com/jhonjhsz2003-afk/AnimeDragon/${revision}/personagems/${encodeURIComponent(name)}`;
  let response;try{response=await fetch(upstream,{headers:{Accept:'image/*'},signal:AbortSignal.timeout(10000)})}catch{throw fail(502,'A imagem da figurinha não está disponível no GitHub.')}
  if(!response.ok)throw fail(404,'A figurinha não foi encontrada no GitHub. Atualize a biblioteca.');
  const declared=Number(response.headers.get('Content-Length'));if(declared>10000000)throw fail(413,'A figurinha ultrapassa o limite de 10 MB.');
  const reader=response.body?.getReader();if(!reader)throw fail(502,'O GitHub retornou uma imagem vazia.');const chunks=[];let length=0;
  while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>10000000){await reader.cancel();throw fail(413,'A figurinha ultrapassa o limite de 10 MB.')}chunks.push(value)}
  const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
  const header=new TextEncoder().encode(`blob ${bytes.length}\0`),blob=new Uint8Array(header.length+bytes.length);blob.set(header);blob.set(bytes,header.length);const digest=new Uint8Array(await crypto.subtle.digest('SHA-1',blob));
  const blobSha=[...digest].map(value=>value.toString(16).padStart(2,'0')).join('');if(!isCommit&&blobSha.toLowerCase()!==gitImage[3].toLowerCase())throw fail(409,'A figurinha mudou no GitHub. Atualize a biblioteca para carregar a versão nova.');
  const mime=imageType(bytes);if(!mime)throw fail(415,'O arquivo do GitHub não é uma imagem PNG, JPG, WebP ou GIF válida.');
  return new Response(bytes,{headers:{'Content-Type':mime,'Content-Length':String(bytes.length),'Cache-Control':'public, max-age=31536000, immutable','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; sandbox"}});
 }
 env=await database(env);
 const match=path.match(/^\/api\/site\/assets\/([a-f0-9-]{36})$/i);if(!match)throw fail(404,'Mídia não encontrada.');if(request.method!=='GET')throw fail(405,'Método não permitido.');
 const row=await env.DB.prepare('SELECT mime,data FROM site_assets WHERE id=?').bind(match[1]).first();if(!row)throw fail(404,'Mídia não encontrada.');
 return new Response(row.data,{headers:{'Content-Type':row.mime,'Content-Length':String(row.data.byteLength??row.data.length),'Cache-Control':'public, max-age=31536000, immutable','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Cross-Origin-Resource-Policy':'same-origin'}});
}
function base64Url(value){const bytes=new TextEncoder().encode(value);let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
export async function siteAdmin(request,env){const path=new URL(request.url).pathname;if(path.startsWith('/api/admin/'))return adminApi(request,env);return publicApi(request,env)}

let lastPresenceCleanup=0;
export async function sitePresence(request,env){
 if(request.method!=='POST')throw fail(405,'Método não permitido.');const url=new URL(request.url);if(request.headers.get('Origin')!==url.origin)throw fail(403,'Origem inválida.');
 if(!request.headers.get('Content-Type')?.includes('application/json'))throw fail(415,'Formato inválido.');env=await database(env);
 const raw=await request.text();if(raw.length>1200)throw fail(413,'Solicitação muito grande.');let data;try{data=JSON.parse(raw)}catch{throw fail(400,'Dados inválidos.')}
 if(!/^[a-f0-9-]{36}$/i.test(String(data?.visitorId||'')))throw fail(400,'Sessão inválida.');
 const ip=request.headers.get('CF-Connecting-IP')||'unknown';await throttle(env,`site-presence:${ip}`,5000);const now=Date.now();if(now-lastPresenceCleanup>3600000){lastPresenceCleanup=now;await env.DB.prepare('DELETE FROM site_presence WHERE last_seen<?').bind(now-86400000).run()}const user=await getUser(request,env);
 await env.DB.prepare('INSERT INTO site_presence(visitor_id,user_id,last_seen) VALUES(?,?,?) ON CONFLICT(visitor_id) DO UPDATE SET user_id=excluded.user_id,last_seen=excluded.last_seen WHERE site_presence.last_seen<?').bind(data.visitorId,user?.id||null,now,now-10000).run();
 return json({ok:true,expiresIn:90});
}
