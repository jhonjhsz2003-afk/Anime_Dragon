import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateIdentity,profileIdentity} from '../server/profile-identity.js';
import {providers} from '../server/providers.js';
import {contentSecurityPolicy} from '../server/media-policy.js';
const txt=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');

test('v28: AnimeFire is the only playback provider',()=>{
 assert.deepEqual(providers().map(x=>x.id),['animefire']);
 assert.match(contentSecurityPolicy(),/https:\/\/api\.animefire\.one/);
 assert.match(contentSecurityPolicy(),/https:\/\/akumast\.net/);
 assert.match(txt('web/_headers'),/akumast\.net/);
 assert.match(txt('worker.js'),/animeFirePlayback/);
 assert.match(txt('web/js/sources.js'),/isAnimeFireSource/);
});
test('v28: future TMDB dates do not disable listed episodes',()=>{
 const app=txt('web/js/app.js'),player=txt('web/js/player.js');
 assert.match(app,/state\.episodes\.filter\(e=>Number\(e\.episode_number\)>0\)/);
 assert.match(player,/availableEpisodes=o\.episodes\.filter\(x=>Number\(x\.episode_number\)>0\)/);
 assert.doesNotMatch(app,/future\?'disabled'/);
 assert.doesNotMatch(player,/future\?'disabled'/);
 assert.match(app,/Data prevista:/);
});
test('v28: supports exactly 30 new original frames with migration for old settings',()=>{
 const css=txt('web/css/profile-v28.css');
 const matches=[...css.matchAll(/^\.identity-ring-([a-z-]+)\{--frame-a:/gm)].map(x=>x[1]);
 assert.equal(matches.length,30);assert.equal(new Set(matches).size,30);
 for(const frame of matches){
  const value=validateIdentity({cover:'nebula',frame,title:'Explorador de universos'},{profile_cover:'aurora',profile_frame:'flame'});
  assert.equal(value.frame,frame);
 }
 assert.equal(profileIdentity({profile_cover:'aurora',profile_frame:'flame'}).frame,'azure-dragon');
 assert.equal(profileIdentity({profile_cover:'aurora',profile_frame:'plain'}).frame,'onyx');
});
