import { database } from './database.js';

import { getUser, throttle } from './auth.js';
import {identityColumns,identityJoin,profileIdentity} from './profile-identity.js';
import {storedAvatarFrame} from './local-avatar.js';

const fail=(status,message)=>Object.assign(new Error(message),{status});

const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});

const commentFields=`c.*,u.username,u.avatar_url,pm.x avatar_x,pm.y avatar_y,pm.zoom avatar_zoom,
 COALESCE((SELECT name_color FROM user_appearance_v28 WHERE user_id=u.id),(SELECT name_color FROM user_appearance WHERE user_id=u.id),'ice') name_color,
 (SELECT COALESCE(SUM(value),0) FROM comment_reactions WHERE comment_id=c.id) comment_score,
 (SELECT COUNT(*) FROM comment_reactions WHERE comment_id=c.id AND value=1) likes,
 (SELECT COUNT(*) FROM comment_reactions WHERE comment_id=c.id AND value=-1) dislikes,
 (SELECT value FROM comment_reactions WHERE comment_id=c.id AND user_id=?) reaction,
 (SELECT COUNT(*) FROM anime_comments child WHERE child.parent_id=c.id AND child.anime_id=c.anime_id) reply_count`;
const commentJoins='anime_comments c JOIN users u ON u.id=c.user_id LEFT JOIN profile_media pm ON pm.user_id=u.id';
function publicComment(c,user){
 // Empty bodies are deletion placeholders. Published comments require 2+ characters,
 // so existing databases need no new column or rewritten discussion records.
 const deleted=c.body==='';
 return {id:c.id,userId:deleted?null:String(c.user_id),nameColor:deleted?'ice':c.name_color,
  likes:deleted?0:c.likes,dislikes:deleted?0:c.dislikes,reaction:deleted?0:c.reaction||0,
  body:deleted?'Comentário excluído.':c.body,spoiler:!deleted&&!!c.spoiler,season:c.season,episode:c.episode,
  parentId:c.parent_id,replyCount:c.reply_count||0,deleted,createdAt:c.created_at,updatedAt:c.updated_at,
  name:deleted?'Comentário excluído':c.username,avatar:deleted?'/assets/avatar-default.svg':c.avatar_url,
  avatarFrame:deleted?{x:50,y:50,zoom:100}:storedAvatarFrame(c),
  mine:!deleted&&String(c.user_id)===user?.id};
}

let leaderboardSnapshot={until:0,day:'',leaders:[],pending:null};
export function invalidateLeaderboard(){leaderboardSnapshot.until=0;leaderboardSnapshot.pending=null;}
export async function community(request, env, validateAnime) {

 env=await database(env);

 const u=new URL(request.url), user=await getUser(request,env);

 if(u.pathname==='/api/community/watched' && request.method==='GET'){
   const ids=[...new Set((u.searchParams.get('ids')||'').split(',').map(x=>x.trim()).filter(x=>/^[A-Za-z0-9_-]{1,80}$/.test(x)))].slice(0,60);
   if(!ids.length)return json({ok:true,items:[]});
   const placeholders=ids.map(()=>'?').join(',');
   const [counts,mine]=await Promise.all([
     env.DB.prepare('SELECT anime_id,COUNT(*) total FROM anime_watched WHERE anime_id IN ('+placeholders+') GROUP BY anime_id').bind(...ids).all(),
     user?env.DB.prepare('SELECT anime_id FROM anime_watched WHERE user_id=? AND anime_id IN ('+placeholders+')').bind(user.id,...ids).all():{results:[]}
   ]);
   const totals=new Map((counts.results||[]).map(x=>[String(x.anime_id),Number(x.total)||0]));
   const marked=new Set((mine.results||[]).map(x=>String(x.anime_id)));
   return json({ok:true,items:ids.map(id=>({id,count:totals.get(id)||0,watched:marked.has(id)}))});
 }

 const profileMatch=u.pathname.match(/^\/api\/community\/profile\/([a-zA-Z0-9-]{1,80})$/);

 if(profileMatch){

   if(request.method!=='GET')throw fail(405,'Método não permitido.');

   const target=await env.DB.prepare(`SELECT users.id,users.username,users.avatar_url,users.bio,COALESCE(uav28.name_color,user_appearance.name_color,'ice') name_color,COALESCE(profile_privacy.visibility,'private') visibility,${identityColumns},pm.x avatar_x,pm.y avatar_y,pm.zoom avatar_zoom FROM users LEFT JOIN profile_privacy ON profile_privacy.user_id=users.id LEFT JOIN user_appearance ON user_appearance.user_id=users.id LEFT JOIN user_appearance_v28 uav28 ON uav28.user_id=users.id ${identityJoin} LEFT JOIN profile_media pm ON pm.user_id=users.id WHERE users.id=?`).bind(profileMatch[1]).first();

   if(!target)throw fail(404,'Perfil não encontrado.');

   target.id=String(target.id);
   const owner=user?.id===target.id;

   const profile={id:target.id,name:target.username,avatar:target.avatar_url,visibility:target.visibility,nameColor:target.name_color,identity:profileIdentity(target),avatarFrame:storedAvatarFrame(target)};

   if(!owner&&target.visibility!=='public')return json({ok:true,private:true,owner:false,profile});

   const [items,activity,progress]=await Promise.all([

     env.DB.prepare('SELECT anime_id,kind FROM anime_library WHERE user_id=? ORDER BY created_at DESC LIMIT 500').bind(target.id).all(),

     env.DB.prepare('SELECT anime_id,season,episode,updated_at FROM playback_activity WHERE user_id=? ORDER BY updated_at DESC LIMIT 50').bind(target.id).all(),

     env.DB.prepare('SELECT anime_id,COUNT(*) episodes FROM episode_progress WHERE user_id=? AND watched=1 GROUP BY anime_id').bind(target.id).all()

   ]);

   return json({ok:true,private:false,owner,profile:{...profile,bio:target.bio||''},items:items.results,activity:activity.results,progress:progress.results});

 }

 if(u.pathname==='/api/community/collections' && request.method==='GET') {

   if(!user)throw fail(401,'Entre para acessar sua coleção.');

   const data=await env.DB.prepare('SELECT anime_id,kind FROM anime_library WHERE user_id=? ORDER BY created_at DESC LIMIT 500').bind(user.id).all();

   return json({ok:true,items:data.results});

 }

 if(u.pathname==='/api/community/leaderboard/activity'){
   if(request.method!=='POST')throw fail(405,'Método não permitido.');
   if(!user)throw fail(401,'Faça login para registrar sua atividade.');
   if(request.headers.get('Origin')!==u.origin)throw fail(403,'Origem inválida.');
   if(!request.headers.get('Content-Type')?.includes('application/json'))throw fail(415,'Formato inválido.');
   const raw=await request.text();if(raw.length>600)throw fail(413,'Dados muito longos.');
   let data;try{data=JSON.parse(raw);}catch{throw fail(400,'Dados inválidos.');}
   if(!['start','pulse'].includes(data?.action))throw fail(400,'Ação inválida.');
   const member=await env.DB.prepare('SELECT user_id FROM leaderboard_optin WHERE user_id=?').bind(user.id).first();
   if(!member)return json({ok:true,participating:false});
   if(data.action==='start'){
     const animeId=String(data.animeId||''),season=Number(data.season),episode=Number(data.episode);
     if(!/^[A-Za-z0-9_-]{1,80}$/.test(animeId)||!Number.isSafeInteger(season)||season<0||season>1000||!Number.isSafeInteger(episode)||episode<1||episode>100000)throw fail(400,'Episódio inválido.');
     const now=Date.now();
     const prev=await env.DB.prepare('SELECT session_key,anime_id,season,episode,last_ping_at FROM leaderboard_sessions WHERE user_id=?').bind(user.id).first();
     // Repetir a abertura do mesmo episódio não reinicia nem multiplica pontos.
     if(prev&&String(prev.anime_id)===animeId&&Number(prev.season)===season&&Number(prev.episode)===episode&&now-Number(prev.last_ping_at)<120000)
       return json({ok:true,participating:true,token:prev.session_key});
     const token=crypto.randomUUID();
     await env.DB.prepare(`INSERT INTO leaderboard_sessions(user_id,session_key,anime_id,season,episode,started_at,last_ping_at,active_ms)
       VALUES(?,?,?,?,?,?,?,0) ON CONFLICT(user_id) DO UPDATE SET session_key=excluded.session_key,anime_id=excluded.anime_id,
       season=excluded.season,episode=excluded.episode,started_at=excluded.started_at,last_ping_at=excluded.last_ping_at,active_ms=0`)
       .bind(user.id,token,animeId,season,episode,now,now).run();
     return json({ok:true,participating:true,token});
   }
   if(typeof data.token!=='string'||!/^[a-f0-9-]{36}$/i.test(data.token))throw fail(400,'Sessão inválida.');
   const row=await env.DB.prepare('SELECT session_key,started_at,last_ping_at,active_ms FROM leaderboard_sessions WHERE user_id=?').bind(user.id).first();
   if(!row||row.session_key!==data.token)return json({ok:true,participating:true,expired:true});
   const now=Date.now(),gap=now-Number(row.last_ping_at);
   // Batidas rápidas, múltiplas abas e saltos de tempo não acumulam atividade.
   if(gap<45000)return json({ok:true,participating:true,credited:false});
   if(gap>110000)return json({ok:true,participating:true,expired:true});
   const active=Number(row.active_ms)+Math.min(gap,90000);
   const updated=await env.DB.prepare('UPDATE leaderboard_sessions SET last_ping_at=?,active_ms=? WHERE user_id=? AND session_key=? AND last_ping_at=?')
     .bind(now,active,user.id,data.token,row.last_ping_at).run();
   if((updated.meta?.changes??updated.changes??0)===0)return json({ok:true,participating:true,credited:false});
   if(active>=480000&&now-Number(row.started_at)>=480000){
     const day=new Date(now).toISOString().slice(0,10);
     await env.DB.prepare('INSERT OR IGNORE INTO leaderboard_daily_activity(user_id,day,created_at) VALUES(?,?,?)')
       .bind(user.id,day,new Date(now).toISOString()).run();
     invalidateLeaderboard();
   }
   return json({ok:true,participating:true,credited:active>=480000,activeSeconds:Math.floor(active/1000)});
 }

 if(u.pathname==='/api/community/leaderboard'){
   if(request.method==='GET'){
     const since=new Date(Date.now()-29*86400000).toISOString().slice(0,10);
     // Evita repetir agregação pesada em cada clique; a participação continua individual.
     const now=Date.now();
     if(leaderboardSnapshot.until<=now||leaderboardSnapshot.day!==since){
       if(!leaderboardSnapshot.pending){
         leaderboardSnapshot.pending=env.DB.prepare(`SELECT u.id,u.username name,u.avatar_url avatar,COUNT(d.day) active_days
           FROM leaderboard_optin opt
           JOIN users u ON u.id=opt.user_id
           JOIN leaderboard_daily_activity d ON d.user_id=u.id AND d.day>=?
           GROUP BY u.id,u.username,u.avatar_url
           ORDER BY active_days DESC,MIN(d.created_at) ASC,u.id ASC LIMIT 4`).bind(since).all().then(rows=>{
             leaderboardSnapshot={until:Date.now()+30000,day:since,leaders:rows.results||[],pending:null};
             return leaderboardSnapshot.leaders;
           }).catch(err=>{leaderboardSnapshot.pending=null;throw err;});
       }
     }
     const [leaders,me]=await Promise.all([
       leaderboardSnapshot.pending||Promise.resolve(leaderboardSnapshot.leaders),
       user?env.DB.prepare('SELECT user_id FROM leaderboard_optin WHERE user_id=?').bind(user.id).first():null
     ]);
     return json({ok:true,leaders,participating:!!me});
   }
   if(request.method!=='POST')throw fail(405,'Método não permitido.');
   if(!user)throw fail(401,'Entre para participar do ranking.');
   if(request.headers.get('Origin')!==u.origin)throw fail(403,'Origem inválida.');
   if(!request.headers.get('Content-Type')?.includes('application/json'))throw fail(415,'Formato inválido.');
   const data=await request.text();if(data.length>1024)throw fail(413,'Dados muito longos.');
   let payload;try{payload=JSON.parse(data)}catch{throw fail(400,'Dados inválidos.');}
   if(typeof payload?.participate!=='boolean')throw fail(400,'Escolha participar ou sair do ranking.');
   if(payload.participate)await env.DB.prepare('INSERT OR IGNORE INTO leaderboard_optin(user_id,joined_at) VALUES(?,?)').bind(user.id,new Date().toISOString()).run();
   else await env.DB.batch([
     env.DB.prepare('DELETE FROM leaderboard_sessions WHERE user_id=?').bind(user.id),
     env.DB.prepare('DELETE FROM leaderboard_daily_activity WHERE user_id=?').bind(user.id),
     env.DB.prepare('DELETE FROM leaderboard_optin WHERE user_id=?').bind(user.id)
   ]);
   invalidateLeaderboard();
   return json({ok:true,participating:payload.participate});
 }

 const match=u.pathname.match(/^\/api\/community\/([A-Za-z0-9_-]{1,80})$/);

 if(!match)throw fail(404,'Página não encontrada.');

 // IDs da origem do catálogo são opacos: podem conter letras, números, _ ou -.
 // Não converter para Number evita que comentários e coleções retornem 404
 // ou sejam associados a um ID diferente do anime exibido.
 const animeId=match[1];

 if(request.method==='GET') {

   const value=Number(u.searchParams.get('offset'));
   const after=Number.isSafeInteger(value)&&value>0?value:0;
   const limit=20, parentId=u.searchParams.get('parent'), threaded=u.searchParams.get('view')==='threads';

   const scopeSeason=u.searchParams.get('season'),scopeEpisode=u.searchParams.get('episode');

   const scoped=/^\d+$/.test(scopeSeason||'')&&/^\d+$/.test(scopeEpisode||'');

   const scopeWhere=scoped?' AND c.season=? AND c.episode=?':'';
   const scopeArgs=scoped?[animeId,Number(scopeSeason),Number(scopeEpisode)]:[animeId];
   let parent=null;
   if(parentId!==null){
     parent=await env.DB.prepare('SELECT c.id,c.user_id,c.parent_id,c.season,c.episode,c.body,u.username FROM anime_comments c JOIN users u ON u.id=c.user_id WHERE c.id=? AND c.anime_id=?').bind(parentId,animeId).first();
     if(!parent)throw fail(404,'O comentário original não existe mais.');
     if(scoped&&(parent.season!==Number(scopeSeason)||parent.episode!==Number(scopeEpisode)))throw fail(400,'O comentário pertence a outro episódio.');
   }
   const roots=" AND (c.parent_id IS NULL OR NOT EXISTS(SELECT 1 FROM anime_comments parent WHERE parent.id=c.parent_id AND parent.anime_id=c.anime_id))";
   // Older replies did not inherit episode scope. The validated parent's identity
   // is sufficient to find those existing replies without silently hiding them.
   const where=parent?' AND c.parent_id=?':scopeWhere+(threaded?roots:" AND c.body<>''");
   const args=parent?[animeId,parent.id]:scopeArgs;
   const order=u.searchParams.get('sort')||(parent?'oldest':'recent');
   const sorting=order==='popular'?'comment_score DESC,c.created_at DESC,c.id DESC':order==='oldest'?'c.created_at ASC,c.id ASC':'c.created_at DESC,c.id DESC';

   const [counts,mine,collections,comments,total,progress]=await Promise.all([

     env.DB.prepare('SELECT COALESCE(SUM(value=1),0) likes,COALESCE(SUM(value=-1),0) dislikes FROM anime_reactions WHERE anime_id=?').bind(animeId).first(),

     user?env.DB.prepare('SELECT value FROM anime_reactions WHERE user_id=? AND anime_id=?').bind(user.id,animeId).first():null,

     user?env.DB.prepare('SELECT kind FROM anime_library WHERE user_id=? AND anime_id=?').bind(user.id,animeId).all():{results:[]},

     env.DB.prepare(`SELECT ${commentFields} FROM ${commentJoins} WHERE c.anime_id=?${where} ORDER BY ${sorting} LIMIT ? OFFSET ?`).bind(user?.id||'',...args,limit,after).all(),

     env.DB.prepare(`SELECT COUNT(*) total FROM anime_comments c WHERE c.anime_id=?${where}`).bind(...args).first(),

     user?env.DB.prepare('SELECT season,episode FROM episode_progress WHERE user_id=? AND anime_id=? AND watched=1').bind(user.id,animeId).all():{results:[]}

   ]);

   const totalComments=await env.DB.prepare(`SELECT COUNT(*) total FROM anime_comments c WHERE c.anime_id=?${scopeWhere} AND c.body<>''`).bind(...scopeArgs).first();
   const hasMore=after+comments.results.length<total.total;
   return json({ok:true,progress:progress.results,...counts,reaction:mine?.value||0,collections:collections.results.map(x=>x.kind),
    total:total.total,totalComments:totalComments.total,offset:after,limit,hasMore,nextOffset:hasMore?after+comments.results.length:null,
    view:parent?'replies':threaded?'threads':'comments',parent:parent?{id:parent.id,parentId:parent.parent_id,name:parent.body===''?'Comentário excluído':parent.username,deleted:parent.body==='',season:parent.season,episode:parent.episode}:null,
    comments:comments.results.map(c=>publicComment(c,user))});

 }

 if(request.method!=='POST')throw fail(405,'Método não permitido.');

 if(!user)throw fail(401,'Entre na sua conta para participar.');

 if(request.headers.get('Origin')!==u.origin)throw fail(403,'Origem inválida.');

 if(!request.headers.get('Content-Type')?.includes('application/json'))throw fail(415,'Formato inválido.');

 const raw=await request.text();if(raw.length>6000)throw fail(413,'Texto muito longo.');

 let d;try{d=JSON.parse(raw)}catch{throw fail(400,'Dados inválidos.');}

 if(!d||typeof d!=='object'||Array.isArray(d))throw fail(400,'Dados inválidos.');

 await throttle(env,`community:${user.id}`,100);

 await validateAnime(animeId,env);

 const now=new Date().toISOString();

 if(d.action==='watched') {
   if(typeof d.enabled!=='boolean')throw fail(400,'Estado involido.');
   if(d.enabled)await env.DB.prepare('INSERT OR IGNORE INTO anime_watched(user_id,anime_id,created_at) VALUES(?,?,?)').bind(user.id,animeId,now).run();
   else await env.DB.prepare('DELETE FROM anime_watched WHERE user_id=? AND anime_id=?').bind(user.id,animeId).run();
 } else if(d.action==='reaction') {

   if(![-1,0,1].includes(d.value))throw fail(400,'Reação inválida.');

   if(d.value===0)await env.DB.prepare('DELETE FROM anime_reactions WHERE user_id=? AND anime_id=?').bind(user.id,animeId).run();

   else await env.DB.prepare('INSERT INTO anime_reactions(user_id,anime_id,value,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id,anime_id) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at').bind(user.id,animeId,d.value,now).run();

 } else if(d.action==='collection') {

   if(!['favorite','watchlater','watching','completed','paused','dropped'].includes(d.kind)||typeof d.enabled!=='boolean')throw fail(400,'Coleção inválida.');

   if(d.enabled){

     const changes=[];

     if(['watching','completed','paused','dropped'].includes(d.kind))changes.push(env.DB.prepare("DELETE FROM anime_library WHERE user_id=? AND anime_id=? AND kind IN ('watching','completed','paused','dropped')").bind(user.id,animeId));

     changes.push(env.DB.prepare('INSERT OR IGNORE INTO anime_library(user_id,anime_id,kind,created_at) VALUES(?,?,?,?)').bind(user.id,animeId,d.kind,now));

     await env.DB.batch(changes);

   }

   else await env.DB.prepare('DELETE FROM anime_library WHERE user_id=? AND anime_id=? AND kind=?').bind(user.id,animeId,d.kind).run();

 } else if(d.action==='commentReaction') {

   if(![-1,0,1].includes(d.value))throw fail(400,'Reação inválida.');

   const row=await env.DB.prepare("SELECT id FROM anime_comments WHERE id=? AND anime_id=? AND body<>''").bind(String(d.id),animeId).first();

   if(!row)throw fail(404,'Comentário não encontrado.');

   if(d.value===0)await env.DB.prepare('DELETE FROM comment_reactions WHERE user_id=? AND comment_id=?').bind(user.id,row.id).run();

   else await env.DB.prepare('INSERT INTO comment_reactions VALUES(?,?,?) ON CONFLICT(user_id,comment_id) DO UPDATE SET value=excluded.value').bind(user.id,row.id,d.value).run();

 } else if(d.action==='activity') {

   if(!Number.isInteger(d.season)||d.season<0||d.season>1000||!Number.isInteger(d.episode)||d.episode<1||d.episode>100000)throw fail(400,'Episódio inválido.');

   await env.DB.prepare('INSERT INTO playback_activity VALUES(?,?,?,?,?) ON CONFLICT(user_id,anime_id) DO UPDATE SET season=excluded.season,episode=excluded.episode,updated_at=excluded.updated_at').bind(user.id,animeId,d.season,d.episode,now).run();

 } else if(d.action==='progress') {

   if(!Number.isInteger(d.season)||d.season<0||d.season>1000||!Number.isInteger(d.episode)||d.episode<1||d.episode>100000||typeof d.watched!=='boolean')throw fail(400,'Episódio inválido.');

   if(d.watched)await env.DB.prepare('INSERT INTO episode_progress VALUES(?,?,?,?,1,?) ON CONFLICT(user_id,anime_id,season,episode) DO UPDATE SET watched=1,updated_at=excluded.updated_at').bind(user.id,animeId,d.season,d.episode,now).run();

   else await env.DB.prepare('DELETE FROM episode_progress WHERE user_id=? AND anime_id=? AND season=? AND episode=?').bind(user.id,animeId,d.season,d.episode).run();

 } else if(['comment','edit'].includes(d.action)) {

   const body=String(d.body||'').trim();if(body.length<2||body.length>2000)throw fail(400,'Escreva entre 2 e 2.000 caracteres.');

   const normalize=text=>text.normalize('NFKC').toLocaleLowerCase('pt-BR').replace(/\s+/g,' ').trim();

   const normalized=normalize(body);

   const oldComments=await env.DB.prepare('SELECT id,body FROM anime_comments WHERE user_id=? AND anime_id=?').bind(user.id,animeId).all();

   if(oldComments.results.some(c=>(d.action!=='edit'||c.id!==String(d.id||''))&&normalize(c.body)===normalized))throw fail(409,'Você já publicou este comentário neste anime. Edite o original para acrescentar algo.');

   const fingerprint=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(normalized)))].map(x=>x.toString(16).padStart(2,'0')).join('');

   const reserve=id=>env.DB.prepare('INSERT INTO comment_keys VALUES(?,?,?,?)').bind(user.id,animeId,fingerprint,id);

   const commit=async statements=>{try{await env.DB.batch(statements)}catch(e){if(String(e.message).includes('UNIQUE'))throw fail(409,'Este comentário já foi publicado.');throw e;}};

   if(d.action==='edit') {

     const row=await env.DB.prepare("SELECT user_id FROM anime_comments WHERE id=? AND anime_id=? AND body<>''").bind(String(d.id),animeId).first();

     if(String(row?.user_id)!==user.id)throw fail(403,'Você só pode editar seus comentários.');

     await commit([env.DB.prepare('DELETE FROM comment_keys WHERE comment_id=?').bind(String(d.id)),reserve(String(d.id)),env.DB.prepare('UPDATE anime_comments SET body=?,spoiler=?,updated_at=? WHERE id=?').bind(body,d.spoiler?1:0,now,String(d.id))]);

   } else {

     await throttle(env,`comment:${user.id}`,12);

     let parent=null;

     if(d.parentId){parent=await env.DB.prepare('SELECT id,season,episode FROM anime_comments WHERE id=? AND anime_id=?').bind(String(d.parentId),animeId).first();if(!parent)throw fail(400,'O comentário original não existe mais.');}

     // A reply always belongs to its parent's debate, even when the client omits
     // the episode or sends a conflicting one. This keeps it discoverable there.
     const season=parent?parent.season:Number.isInteger(d.season)&&d.season>=0?d.season:null,
      episode=parent?parent.episode:Number.isInteger(d.episode)&&d.episode>0?d.episode:null;

     const commentId=crypto.randomUUID();

     await commit([reserve(commentId),env.DB.prepare('INSERT INTO anime_comments(id,user_id,anime_id,season,episode,parent_id,body,spoiler,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(commentId,user.id,animeId,season,episode,parent?.id||null,body,d.spoiler?1:0,now,now)]);

     return json({ok:true,id:commentId,parentId:parent?.id||null,season,episode});

   }

 } else if(d.action==='delete') {

   const row=await env.DB.prepare("SELECT user_id,parent_id FROM anime_comments WHERE id=? AND anime_id=? AND body<>''").bind(String(d.id),animeId).first();

   if(String(row?.user_id)!==user.id)throw fail(403,'Você só pode excluir seus comentários.');

   await env.DB.batch([
    env.DB.prepare('DELETE FROM comment_reactions WHERE comment_id=?').bind(String(d.id)),
    env.DB.prepare('DELETE FROM comment_keys WHERE comment_id=?').bind(String(d.id)),
    env.DB.prepare("UPDATE anime_comments SET body='',spoiler=0,updated_at=? WHERE id=?").bind(now,String(d.id)),
    // Keep the node when other people have replied; its original text is erased.
    env.DB.prepare("DELETE FROM anime_comments WHERE id=? AND NOT EXISTS(SELECT 1 FROM anime_comments child WHERE child.parent_id=?)").bind(String(d.id),String(d.id)),
   env.DB.prepare('DELETE FROM comment_reports WHERE comment_id=?').bind(String(d.id))
   ]);

   // Once the last reply is removed, discard empty deletion placeholders up the
   // same ancestry chain. Other people's live conversations are never removed.
   let ancestor=row.parent_id;const visited=new Set();
   while(ancestor&&!visited.has(ancestor)){
    visited.add(ancestor);
    const node=await env.DB.prepare("SELECT parent_id FROM anime_comments WHERE id=? AND anime_id=? AND body=''").bind(ancestor,animeId).first();
    if(!node)break;
    const result=await env.DB.prepare("DELETE FROM anime_comments WHERE id=? AND body='' AND NOT EXISTS(SELECT 1 FROM anime_comments child WHERE child.parent_id=?)").bind(ancestor,ancestor).run();
    if((result.meta?.changes??result.changes??0)!==1)break;
    ancestor=node.parent_id;
   }

 } else if(d.action==='report') {

   const row=await env.DB.prepare("SELECT id FROM anime_comments WHERE id=? AND anime_id=? AND body<>''").bind(String(d.id),animeId).first();if(!row)throw fail(404,'Comentário não encontrado.');

   await env.DB.prepare('INSERT OR IGNORE INTO comment_reports(user_id,comment_id,created_at) VALUES(?,?,?)').bind(user.id,String(d.id),now).run();

 } else throw fail(400,'Ação inválida.');

 return json({ok:true});

}
