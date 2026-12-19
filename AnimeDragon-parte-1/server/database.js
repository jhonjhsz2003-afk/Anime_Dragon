const ready = new WeakMap();

// Inspect the actual D1 tables: CREATE TABLE IF NOT EXISTS does not upgrade
// the older display_name/INTEGER schema. Never replace tables or rewrite hashes.
async function authLayout(db,retries=1) {
  const columns=await db.prepare("SELECT 'users' AS table_name,name,type,pk FROM pragma_table_info('users') UNION ALL SELECT 'sessions' AS table_name,name,type,pk FROM pragma_table_info('sessions')").all();
  const userColumns=columns.results.filter(c=>c.table_name==='users'),sessionColumns=columns.results.filter(c=>c.table_name==='sessions');
  const names=new Set(userColumns.map(c=>c.name)),sessionNames=new Set(sessionColumns.map(c=>c.name));
  const legacyNames=names.has('display_name');
  if(legacyNames){
    const definitions={username:'TEXT',password_salt:'TEXT',avatar_url:'TEXT',bio:"TEXT DEFAULT ''",updated_at:'TEXT'};
    const missing=Object.entries(definitions).filter(([name])=>!names.has(name));
    if(missing.length){
      try{await db.batch(missing.map(([name,type])=>db.prepare(`ALTER TABLE users ADD COLUMN ${name} ${type}`)));}
      catch(e){
        // Another isolate may have applied the same additive migration first.
        if(!retries||!/duplicate column name/i.test(String(e.message)+' '+String(e.cause?.message)))throw e;
        return authLayout(db,retries-1);
      }
    }
    const migrated=await db.prepare("SELECT value FROM app_config WHERE key='auth_legacy_v93'").first();
    if(missing.length||!migrated)await db.batch([
      db.prepare("UPDATE users SET username=COALESCE(username,display_name),avatar_url=COALESCE(avatar_url,avatar),updated_at=COALESCE(updated_at,created_at) WHERE username IS NULL OR avatar_url IS NULL OR updated_at IS NULL"),
      // Historical display names may repeat. Preserve them, while enforcing
      // uniqueness atomically for accounts using the current password format.
      db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS users_username_v93 ON users(username) WHERE password_salt IS NOT NULL'),
      db.prepare("INSERT OR IGNORE INTO app_config(key,value) VALUES('auth_legacy_v93','1')")
    ]);
  }
  return {integerUsers:userColumns.some(c=>c.name==='id'&&c.pk&&c.type.toUpperCase()==='INTEGER'),legacyNames,sessionKey:sessionNames.has('token_hash')?'token_hash':'id'};
}

export async function database(env) {

  if (!env.DB) throw Object.assign(new Error('O banco de contas não está conectado ao site. Tente novamente mais tarde.'), {status:503});

  if (!ready.has(env.DB)) {

    const task = (async()=>{

      await env.DB.batch(schema.map(sql=>env.DB.prepare(sql)));
      const layout=await authLayout(env.DB);

      await migrateAnimeIds(env.DB);

      await env.DB.batch([

        env.DB.prepare("INSERT OR IGNORE INTO anime_library SELECT * FROM anime_collections WHERE NOT EXISTS(SELECT 1 FROM app_config WHERE key='library_v9')"),

        env.DB.prepare("INSERT OR IGNORE INTO app_config(key,value) VALUES('library_v9','1'),('animefire_ids_v1','1')")

      ]);

      // Existing deployments keep their server secret. New deployments initialize

      // a random installation key once, with an atomic insert, without a setup form.

      const generated=[...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join('');

      await env.DB.prepare("INSERT OR IGNORE INTO app_config(key,value) VALUES('installation_key',?)").bind(env.AUTH_SECRET || generated).run();

      const row=await env.DB.prepare("SELECT value FROM app_config WHERE key='installation_key'").first();

      const secret=env.AUTH_SECRET || row.value;

      if(secret.length<32)throw Object.assign(new Error('A configuração de acesso precisa ser atualizada pelo administrador.'),{status:503});

      return {...env,AUTH_SECRET:secret,AUTH_LAYOUT:layout};

    })();

    ready.set(env.DB,task);task.catch(()=>ready.delete(env.DB));

  }

  return ready.get(env.DB);

}

async function migrateAnimeIds(db){

  const specs=[
    ['anime_collections','user_id,anime_id,kind,created_at','user_id TEXT NOT NULL,anime_id TEXT NOT NULL,kind TEXT NOT NULL,created_at TEXT NOT NULL','PRIMARY KEY(user_id,anime_id,kind)'],
    ['anime_library','user_id,anime_id,kind,created_at','user_id TEXT NOT NULL,anime_id TEXT NOT NULL,kind TEXT NOT NULL,created_at TEXT NOT NULL','PRIMARY KEY(user_id,anime_id,kind)'],
    ['anime_reactions','user_id,anime_id,value,updated_at','user_id TEXT NOT NULL,anime_id TEXT NOT NULL,value INTEGER NOT NULL,updated_at TEXT NOT NULL','PRIMARY KEY(user_id,anime_id)'],
    ['anime_comments','id,user_id,anime_id,season,episode,parent_id,body,spoiler,created_at,updated_at','id TEXT NOT NULL,user_id TEXT NOT NULL,anime_id TEXT NOT NULL,season INTEGER,episode INTEGER,parent_id TEXT,body TEXT NOT NULL,spoiler INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL,updated_at TEXT NOT NULL','PRIMARY KEY(id)'],
    ['comment_keys','user_id,anime_id,fingerprint,comment_id','user_id TEXT NOT NULL,anime_id TEXT NOT NULL,fingerprint TEXT NOT NULL,comment_id TEXT NOT NULL','PRIMARY KEY(user_id,anime_id,fingerprint)'],
    ['episode_progress','user_id,anime_id,season,episode,watched,updated_at','user_id TEXT NOT NULL,anime_id TEXT NOT NULL,season INTEGER NOT NULL,episode INTEGER NOT NULL,watched INTEGER NOT NULL DEFAULT 1,updated_at TEXT NOT NULL','PRIMARY KEY(user_id,anime_id,season,episode)'],
    ['playback_activity','user_id,anime_id,season,episode,updated_at','user_id TEXT NOT NULL,anime_id TEXT NOT NULL,season INTEGER NOT NULL,episode INTEGER NOT NULL,updated_at TEXT NOT NULL','PRIMARY KEY(user_id,anime_id)'],
    ['leaderboard_sessions','user_id,session_key,anime_id,season,episode,started_at,last_ping_at,active_ms','user_id TEXT NOT NULL,session_key TEXT NOT NULL,anime_id TEXT NOT NULL,season INTEGER NOT NULL,episode INTEGER NOT NULL,started_at INTEGER NOT NULL,last_ping_at INTEGER NOT NULL,active_ms INTEGER NOT NULL DEFAULT 0','PRIMARY KEY(user_id)']
  ];
  const names=specs.map(([table])=>`'${table}'`).join(',');
  const layouts=await db.prepare(`SELECT name,sql,(SELECT value FROM app_config WHERE key='animefire_ids_v1') AS migrated FROM sqlite_master WHERE type='table' AND name IN (${names})`).all();
  if(layouts.results?.[0]?.migrated)return;
  const definitions=new Map((layouts.results||[]).map(row=>[row.name,row.sql||'']));
  let changed=false;
  for(const [table,columns,definition,keys] of specs){
    if(!/\banime_id\s+INTEGER\b/i.test(definitions.get(table)||''))continue;
    const backup=`${table}_animefire_v1`;
    await db.batch([
      db.prepare(`ALTER TABLE ${table} RENAME TO ${backup}`),
      db.prepare(`CREATE TABLE ${table}(${definition},${keys})`),
      db.prepare(`INSERT OR IGNORE INTO ${table}(${columns}) SELECT ${columns} FROM ${backup}`),
      db.prepare(`DROP TABLE ${backup}`)
    ]);
    changed=true;
  }
  if(changed)await db.batch([
    db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS library_status_unique ON anime_library(user_id,anime_id) WHERE kind IN (\'watching\',\'completed\',\'paused\',\'dropped\')'),
    db.prepare('CREATE INDEX IF NOT EXISTS anime_reactions_by_anime ON anime_reactions(anime_id)'),
    db.prepare('CREATE INDEX IF NOT EXISTS anime_comments_order ON anime_comments(anime_id,created_at DESC,id DESC)'),
    db.prepare('CREATE INDEX IF NOT EXISTS anime_comments_parent ON anime_comments(parent_id,anime_id,created_at,id)')
  ]);

}

export const schema = [
 `CREATE TABLE IF NOT EXISTS profile_identity_v28(user_id TEXT PRIMARY KEY,cover TEXT NOT NULL,frame TEXT NOT NULL,title TEXT NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS profile_stickers_v29(user_id TEXT PRIMARY KEY,stickers TEXT NOT NULL DEFAULT '[]')`,
 `CREATE TABLE IF NOT EXISTS user_appearance_v28(user_id TEXT PRIMARY KEY,name_color TEXT NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS profile_identity(user_id TEXT PRIMARY KEY,cover TEXT NOT NULL DEFAULT 'aurora' CHECK(cover IN ('aurora','inferno','nebula','moon')),frame TEXT NOT NULL DEFAULT 'flame' CHECK(frame IN ('flame','crystal','halo','plain')),title TEXT NOT NULL DEFAULT 'Explorador de universos')`,
 `CREATE TABLE IF NOT EXISTS profile_media(user_id TEXT PRIMARY KEY,mime TEXT NOT NULL,data TEXT NOT NULL,x REAL NOT NULL DEFAULT 50,y REAL NOT NULL DEFAULT 50,zoom REAL NOT NULL DEFAULT 100)`,
 `CREATE TABLE IF NOT EXISTS site_settings(id INTEGER PRIMARY KEY CHECK(id=1),config TEXT NOT NULL,updated_at TEXT NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS site_assets(id TEXT PRIMARY KEY,name TEXT NOT NULL,mime TEXT NOT NULL,data BLOB NOT NULL,created_at TEXT NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS site_presence(visitor_id TEXT PRIMARY KEY,user_id TEXT,last_seen INTEGER NOT NULL)`,
 `CREATE INDEX IF NOT EXISTS site_presence_last_seen ON site_presence(last_seen)`,
 `CREATE TABLE IF NOT EXISTS site_traffic_minute(minute INTEGER PRIMARY KEY,online_sessions INTEGER NOT NULL,registered_total INTEGER NOT NULL)`,

 `CREATE TABLE IF NOT EXISTS user_appearance(user_id TEXT PRIMARY KEY,name_color TEXT NOT NULL DEFAULT 'ice' CHECK(name_color IN ('ice','blue','cyan','green','gold','orange','pink','violet')))`,

 `CREATE TABLE IF NOT EXISTS profile_privacy(user_id TEXT PRIMARY KEY,visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('private','public')))`,

 `CREATE TABLE IF NOT EXISTS leaderboard_optin(user_id TEXT PRIMARY KEY, joined_at TEXT NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS leaderboard_sessions(user_id TEXT PRIMARY KEY,session_key TEXT NOT NULL,anime_id TEXT NOT NULL,season INTEGER NOT NULL,episode INTEGER NOT NULL,started_at INTEGER NOT NULL,last_ping_at INTEGER NOT NULL,active_ms INTEGER NOT NULL DEFAULT 0)`,
 `CREATE TABLE IF NOT EXISTS leaderboard_daily_activity(user_id TEXT NOT NULL,day TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(user_id,day))`,
 `CREATE INDEX IF NOT EXISTS ranking_recent_days ON leaderboard_daily_activity(day)`,

 `CREATE TABLE IF NOT EXISTS playback_activity(user_id TEXT NOT NULL,anime_id TEXT NOT NULL,season INTEGER NOT NULL,episode INTEGER NOT NULL,updated_at TEXT NOT NULL,PRIMARY KEY(user_id,anime_id))`,



 `CREATE TABLE IF NOT EXISTS anime_library(user_id TEXT NOT NULL,anime_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('favorite','watchlater','watching','completed','paused','dropped')),created_at TEXT NOT NULL,PRIMARY KEY(user_id,anime_id,kind))`,

 `CREATE UNIQUE INDEX IF NOT EXISTS library_status_unique ON anime_library(user_id,anime_id) WHERE kind IN ('watching','completed','paused','dropped')`,

 `CREATE TABLE IF NOT EXISTS comment_reactions(user_id TEXT NOT NULL,comment_id TEXT NOT NULL,value INTEGER NOT NULL CHECK(value IN (-1,1)),PRIMARY KEY(user_id,comment_id))`,

 `CREATE INDEX IF NOT EXISTS comment_votes_by_comment ON comment_reactions(comment_id,value)`,

 `CREATE TABLE IF NOT EXISTS comment_keys(user_id TEXT NOT NULL,anime_id TEXT NOT NULL,fingerprint TEXT NOT NULL,comment_id TEXT NOT NULL UNIQUE,PRIMARY KEY(user_id,anime_id,fingerprint))`,

 `CREATE TABLE IF NOT EXISTS episode_progress(user_id TEXT NOT NULL,anime_id TEXT NOT NULL,season INTEGER NOT NULL,episode INTEGER NOT NULL,watched INTEGER NOT NULL DEFAULT 1,updated_at TEXT NOT NULL,PRIMARY KEY(user_id,anime_id,season,episode))`,

 `CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, password_salt TEXT NOT NULL, avatar_url TEXT, bio TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,

 `CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,expires_at TEXT NOT NULL,created_at TEXT NOT NULL)`,

 `CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id)`,

 `CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions(expires_at)`,

 `CREATE TABLE IF NOT EXISTS auth_limits(id TEXT PRIMARY KEY,attempts INTEGER NOT NULL DEFAULT 0,expires_at INTEGER NOT NULL)`,

 `CREATE INDEX IF NOT EXISTS auth_limits_expires_idx ON auth_limits(expires_at)`,

 `CREATE TABLE IF NOT EXISTS app_config(key TEXT PRIMARY KEY,value TEXT NOT NULL)`,

 `CREATE TABLE IF NOT EXISTS anime_collections(user_id TEXT NOT NULL,anime_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('favorite','watchlater')),created_at TEXT NOT NULL,PRIMARY KEY(user_id,anime_id,kind))`,

 `CREATE TABLE IF NOT EXISTS anime_reactions(user_id TEXT NOT NULL,anime_id TEXT NOT NULL,value INTEGER NOT NULL CHECK(value IN (-1,1)),updated_at TEXT NOT NULL,PRIMARY KEY(user_id,anime_id))`,

 `CREATE TABLE IF NOT EXISTS manga_user_state(user_id TEXT NOT NULL,obra_id TEXT NOT NULL,favorite INTEGER NOT NULL DEFAULT 0,reading INTEGER NOT NULL DEFAULT 0,reaction INTEGER NOT NULL DEFAULT 0 CHECK(reaction IN (-1,0,1)),first_read_at TEXT,last_read_at TEXT,updated_at TEXT NOT NULL,PRIMARY KEY(user_id,obra_id))`,

 `CREATE INDEX IF NOT EXISTS manga_user_state_by_obra ON manga_user_state(obra_id)`,

 `CREATE TABLE IF NOT EXISTS manga_read_chapters(user_id TEXT NOT NULL,obra_id TEXT NOT NULL,chapter_id TEXT NOT NULL,read_at TEXT NOT NULL,PRIMARY KEY(user_id,obra_id,chapter_id))`,

 `CREATE INDEX IF NOT EXISTS manga_read_chapters_by_work ON manga_read_chapters(obra_id,user_id)`,

 `CREATE TABLE IF NOT EXISTS manga_comments(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,obra_id TEXT NOT NULL,body TEXT NOT NULL,created_at TEXT NOT NULL)`,

 `CREATE INDEX IF NOT EXISTS manga_comments_by_work ON manga_comments(obra_id,created_at DESC)`,

 `CREATE INDEX IF NOT EXISTS anime_reactions_by_anime ON anime_reactions(anime_id)`,

 `CREATE TABLE IF NOT EXISTS anime_comments(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,anime_id TEXT NOT NULL,season INTEGER,episode INTEGER,parent_id TEXT,body TEXT NOT NULL,spoiler INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL,updated_at TEXT NOT NULL)`,

 `CREATE INDEX IF NOT EXISTS anime_comments_order ON anime_comments(anime_id,created_at DESC,id DESC)`,

 `CREATE INDEX IF NOT EXISTS anime_comments_parent ON anime_comments(parent_id,anime_id,created_at,id)`,

 `CREATE TABLE IF NOT EXISTS comment_reports(user_id TEXT NOT NULL,comment_id TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(user_id,comment_id))`

];
