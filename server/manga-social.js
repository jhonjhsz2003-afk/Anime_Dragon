import {database} from './database.js';
import {getUser,throttle} from './auth.js';

const fail=(status,message)=>Object.assign(new Error(message),{status});
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const validId=id=>/^[A-Za-z0-9_-]{1,100}$/.test(id);

export async function mangaSocial(request,env){
 env=await database(env);const url=new URL(request.url),match=url.pathname.match(/^\/api\/manga\/social\/([A-Za-z0-9_-]{1,100})$/);if(!match)throw fail(404,'Obra não encontrada.');
 const obraId=match[1],user=await getUser(request,env);
 if(request.method==='GET'){
  const [counts,mine]=await Promise.all([
   env.DB.prepare(`SELECT SUM(favorite) favorites,SUM(reading) reading,SUM(reaction=1) likes,SUM(reaction=-1) dislikes,COUNT(first_read_at) readers FROM manga_user_state WHERE obra_id=?`).bind(obraId).first(),
   user?env.DB.prepare('SELECT favorite,reading,reaction FROM manga_user_state WHERE user_id=? AND obra_id=?').bind(user.id,obraId).first():null
  ]);
  return json({ok:true,counts:Object.fromEntries(Object.entries(counts||{}).map(([key,value])=>[key,Number(value)||0])),mine:{favorite:!!mine?.favorite,reading:!!mine?.reading,reaction:Number(mine?.reaction)||0},signedIn:!!user});
 }
 if(request.method!=='POST')throw fail(405,'Método não permitido.');if(!user)throw fail(401,'Entre na sua conta para salvar sua atividade.');
 if(request.headers.get('Origin')!==url.origin)throw fail(403,'Origem inválida.');if(!request.headers.get('Content-Type')?.includes('application/json'))throw fail(415,'Formato inválido.');
 const raw=await request.text();if(raw.length>1000)throw fail(413,'Dados muito longos.');let data;try{data=JSON.parse(raw)}catch{throw fail(400,'Dados inválidos.');}
 await throttle(env,`manga:${user.id}`,100);const now=new Date().toISOString();
 if(data.action==='read'){
  await env.DB.prepare(`INSERT INTO manga_user_state(user_id,obra_id,first_read_at,last_read_at,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id,obra_id) DO UPDATE SET first_read_at=COALESCE(first_read_at,excluded.first_read_at),last_read_at=excluded.last_read_at,updated_at=excluded.updated_at`).bind(user.id,obraId,now,now,now).run();
 }else if(data.action==='favorite'||data.action==='reading'){
  if(typeof data.enabled!=='boolean')throw fail(400,'Ação inválida.');const column=data.action;
  await env.DB.prepare(`INSERT INTO manga_user_state(user_id,obra_id,${column},updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id,obra_id) DO UPDATE SET ${column}=excluded.${column},updated_at=excluded.updated_at`).bind(user.id,obraId,data.enabled?1:0,now).run();
 }else if(data.action==='reaction'){
  if(![-1,0,1].includes(data.value))throw fail(400,'Reação inválida.');
  await env.DB.prepare(`INSERT INTO manga_user_state(user_id,obra_id,reaction,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id,obra_id) DO UPDATE SET reaction=excluded.reaction,updated_at=excluded.updated_at`).bind(user.id,obraId,data.value,now).run();
 }else throw fail(400,'Ação não reconhecida.');
 return json({ok:true});
}
