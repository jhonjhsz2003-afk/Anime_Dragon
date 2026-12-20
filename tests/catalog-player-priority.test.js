import test from 'node:test';
import assert from 'node:assert/strict';
import {animeFireSeason,animeFirePlayback} from '../server/anfire.js';
import {preferredPlaybackIndex,samePlaybackAudio} from '../web/js/playback-watchdog.js';

test('prioriza dublado e mantém o áudio nas novas tentativas',()=>{
 const sources=[{audio:'legendado'},{audio:'dublado'},{audio:'dublado'}];
 assert.equal(preferredPlaybackIndex(sources),1);
 assert.equal(preferredPlaybackIndex(sources,'legendado'),0);
 assert.equal(preferredPlaybackIndex([sources[0]],'dublado'),-1);
 assert.equal(preferredPlaybackIndex([sources[0]]),0);
 assert.equal(samePlaybackAudio(sources[0],sources[1]),false);
 assert.equal(samePlaybackAudio(sources[1],sources[2]),true);
});

test('agrupa versões do episódio e ordena fontes por áudio',async t=>{
 const original=globalThis.fetch;
 globalThis.fetch=async input=>{
  const path=new URL(input).pathname;
  if(path==='/anime/abc')return Response.json({data:{hero:{id:'abc',titles:{BR:'Teste'}},seasons:[{number:1}],episodes:[
   {id:'sub',number:1,season:1,audio:'legendado'},
   {id:'dub',number:1,season:1,audio:'dublado'},
   {id:'two',number:2,season:1,audio:'legendado'}
  ]}});
  if(path==='/episode/dub')return Response.json({data:{anime:{id:'abc'},season:1,number:1,streams:[
   {audio:'legendado',url:'https://akumast.net/i/a/sub.jpg'},
   {audio:'dublado',url:'https://akumast.net/i/a/dub.jpg'}
  ]}});
  return new Response('',{status:404});
 };
 t.after(()=>{globalThis.fetch=original});
 const result=await animeFireSeason('abc',1);
 assert.equal(result.season.episodes.length,2);
 assert.equal(result.item.number_of_episodes,2);
 assert.equal(result.season.episodes[0].animefire_episode_id,'dub');
 assert.deepEqual(result.season.episodes[0].episode_variants.map(v=>v.id),['dub','sub']);
 assert.equal(result.season.episodes[1].audio,'legendado');
 const playback=await animeFirePlayback({id:'abc'},1,1,'dub');
 assert.deepEqual(playback.streams.map(s=>s.audio),['dublado','legendado']);
});
