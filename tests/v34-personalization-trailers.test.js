import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateIdentity,profileIdentity} from '../server/profile-identity.js';
import {localStickerPaths} from '../server/local-media-index.js';
import {contentSecurityPolicy} from '../server/media-policy.js';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');

test('v34: seis repetiÃ§Ãµes sÃ£o vÃ¡lidas e tamanhos sobrevivem Ã  serializaÃ§Ã£o',()=>{
 const id='/assets/profile-media/Stickers/v34-repeat.webp';localStickerPaths.add(id);
 try{
  const items=Array.from({length:6},(_,i)=>({id,x:12+i*14,y:40,size:10+i*3}));
  const base={profile_cover:'aurora',profile_frame:'stardust',profile_title:'Personagem',profile_stickers:'[]'};
  const result=validateIdentity({cover:'aurora',frame:'stardust',title:'Personagem',stickers:items},base);
  assert.deepEqual(result.stickers,items);
  assert.deepEqual(profileIdentity({...base,profile_stickers:JSON.stringify({stickers:result.stickers,bioStyle:'ice'})}).stickers,items);
  assert.throws(()=>validateIdentity({title:'Personagem',stickers:[...items,items[0]]},base),/seis/);
 }finally{localStickerPaths.delete(id)}
});

test('v34: editor substitui sticker sem salvar primeiro e mantÃ©m a aba atual',()=>{
 const js=read('web/js/app.js');
 assert.match(js,/id="sticker-replace"/);
 assert.match(js,/profileStickers\[selected\]=\{\.\.\.profileStickers\[selected\],id\}/);
 assert.doesNotMatch(js,/if\(profileStickers\.some\(s=>s\.id===id\)\)/);
 assert.match(js,/button\.disabled=false;toast\('Perfil salvo!/);
 assert.doesNotMatch(js,/toast\('Perfil salvo![^\n]*render\(\)/);
 assert.doesNotMatch(js,/Nome exibido no perfil:/);
 const css=read('web/css/refinements-v34.css');
 assert.match(css,/\.profile-cover-stickers \.cover-sticker \{max-width:none!important/);
 assert.match(css,/\.header-username \.name-letters/);
});

test('v34: política permite somente os domínios controlados usados pelos trailers',()=>{
 const csp=contentSecurityPolicy();
 assert.match(csp,/frame-src 'self' https:\/\/www\.youtube-nocookie\.com/);
 assert.match(csp,/script-src 'self' https:\/\/www\.youtube\.com/);
 assert.doesNotMatch(csp,/frame-src[^;]*\*/);
 assert.doesNotMatch(read('web/_headers'),/youtube/i);
});
