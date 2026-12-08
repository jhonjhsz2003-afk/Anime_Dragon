import {database} from './database.js';
import {getUser,throttle} from './auth.js';

const fail=(status,message)=>Object.assign(new Error(message),{status});
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const routeId=/^[A-Za-z0-9_-]{1,100}$/;

export async function mangaSocial(request,env){
 env=await database(env);const url=new URL(request.url),mineRoute=url.pathname==='/api/manga/social/mine';
 const user=await getUser(request,env);
 if(mineRoute){
  if(request.method!=='GET')throw fail(405,'Método não permitido.');if(!user)throw fail(401,'Entre na sua conta para acessar suas obras.');
  const items=await env.DB.prepare(`SELECT s.obra_id,s.favorite,s.reading,s.reaction,s.first_read_at,s.last_read_at,s.updated_at,(SELECT COUNT(*) FROM manga_read_chapters r WHERE r.user_id=s.user_id AND r.obra_id=s.obra_id) read_chapters FROM manga_user_state s WHERE s.user_id=? AND (s.favorite=1 OR s.reading=1 OR s.reaction<>0 OR s.first_read_at IS NOT NULL OR EXISTS(SELECT 1 FROM manga_read_chapters r WHERE r.user_id=s.user_id AND r.obra_id=s.obra_id)) ORDER BY s.updated_at DESC LIMIT 300`).bind(user.id).all();
  return json({ok:true,items:items.results||[]});
 }
 const match=url.pathname.match(/^\/api\/manga\/social\/([A-Za-z0-9_-]{1,100})$/);if(!match)throw fail(404,'Obra não encontrada.');const obraId=match[1];
 if(request.method==='GET'){
  const [counts,mine,readChapters,comments]=await Promise.all([
   env.DB.prepare(`SELECT SUM(favorite) favorites,SUM(reading) reading,SUM(reaction=1) likes,SUM(reaction=-1) dislikes,COUNT(first_read_at) readers FROM manga_user_state WHERE obra_id=?`).bind(obraId).first(),
   user?env.DB.prepare('SELECT favorite,reading,reaction FROM manga_user_state WHERE user_id=? AND obra_id=?').bind(user.id,obraId).first():null,
   user?env.DB.prepare('SELECT chapter_id FROM manga_read_chapters WHERE user_id=? AND obra_id=?').bind(user.id,obraId).all():{results:[]},
   env.DB.prepare(`SELECT c.id,c.body,c.created_at,u.id user_id,u.username,u.avatar_url FROM manga_comments c JOIN users u ON u.id=c.user_id WHERE c.obra_id=? ORDER BY c.created_at DESC LIMIT 60`).bind(obraId).all()
  ]);
  return json({ok:true,counts:Object.fromEntries(Object.entries(counts||{}).map(([key,value])=>[key,Number(value)||0])),mine:{favorite:!!mine?.favorite,reading:!!mine?.reading,reaction:Number(mine?.reaction)||0,readChapters:(readChapters.results||[]).map(row=>String(row.chapter_id))},signedIn:!!user,comments:(comments.results||[]).map(row=>({id:String(row.id),body:row.body,createdAt:row.created_at,userId:String(row.user_id),name:row.username,avatar:row.avatar_url||'/assets/avatar-default.svg',mine:String(row.user_id)===user?.id}))});
 }
 if(request.method!=='POST')throw fail(405,'Método não permitido.');if(!user)throw fail(401,'Entre na sua conta para salvar sua atividade.');
 if(request.headers.get('Origin')!==url.origin)throw fail(403,'Origem inválida.');if(!request.headers.get('Content-Type')?.includes('application/json'))throw fail(415,'Formato inválido.');
 const raw=await request.text();if(raw.length>3000)throw fail(413,'Dados muito longos.');let data;try{data=JSON.parse(raw)}catch{throw fail(400,'Dados inválidos.');}
 const readingAction=data.action==='read'||data.action==='chapterRead';
 await throttle(env,readingAction?`manga-reading:${user.id}`:`manga:${user.id}`,readingAction?2000:100);const now=new Date().toISOString();
 if(data.action==='read'){
  await env.DB.prepare(`INSERT INTO manga_user_state(user_id,obra_id,first_read_at,last_read_at,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id,obra_id) DO UPDATE SET first_read_at=COALESCE(first_read_at,excluded.first_read_at),last_read_at=excluded.last_read_at,updated_at=excluded.updated_at`).bind(user.id,obraId,now,now,now).run();
 }else if(data.action==='chapterRead'){
  const chapterId=String(data.chapterId||'');if(!routeId.test(chapterId)||typeof data.read!=='boolean')throw fail(400,'Capítulo inválido.');
  if(data.read)await env.DB.prepare('INSERT OR IGNORE INTO manga_read_chapters(user_id,obra_id,chapter_id,read_at) VALUES(?,?,?,?)').bind(user.id,obraId,chapterId,now).run();
  else await env.DB.prepare('DELETE FROM manga_read_chapters WHERE user_id=? AND obra_id=? AND chapter_id=?').bind(user.id,obraId,chapterId).run();
 }else if(data.action==='favorite'||data.action==='reading'){
  if(typeof data.enabled!=='boolean')throw fail(400,'Ação inválida.');const column=data.action;
  await env.DB.prepare(`INSERT INTO manga_user_state(user_id,obra_id,${column},updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id,obra_id) DO UPDATE SET ${column}=excluded.${column},updated_at=excluded.updated_at`).bind(user.id,obraId,data.enabled?1:0,now).run();
 }else if(data.action==='reaction'){
  if(![-1,0,1].includes(data.value))throw fail(400,'Reação inválida.');
  await env.DB.prepare(`INSERT INTO manga_user_state(user_id,obra_id,reaction,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id,obra_id) DO UPDATE SET reaction=excluded.reaction,updated_at=excluded.updated_at`).bind(user.id,obraId,data.value,now).run();
 }else if(data.action==='comment'){
  const body=String(data.body||'').trim();if(body.length<2||body.length>1500)throw fail(400,'Escreva um comentário entre 2 e 1.500 caracteres.');
  await env.DB.prepare('INSERT INTO manga_comments(id,user_id,obra_id,body,created_at) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),user.id,obraId,body,now).run();
 }else if(data.action==='deleteComment'){
  const commentId=String(data.commentId||'');if(!routeId.test(commentId))throw fail(400,'Comentário inválido.');
  const result=await env.DB.prepare('DELETE FROM manga_comments WHERE id=? AND obra_id=? AND user_id=?').bind(commentId,obraId,user.id).run();if((result.meta?.changes??result.changes??0)===0)throw fail(404,'Comentário não encontrado.');
 }else throw fail(400,'Ação não reconhecida.');
 return json({ok:true});
}
