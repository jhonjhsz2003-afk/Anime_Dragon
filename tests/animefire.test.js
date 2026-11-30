import test from 'node:test';
import assert from 'node:assert/strict';
import {animeFirePlayback} from '../server/anfire.js';

const anime={title:'Dragon Ball Super: Beerus',original_title:'Dragon Ball Super'};

test('AnimeFire resolve anime, season, episode and HLS stream',async t=>{
 const original=globalThis.fetch,calls=[];
 globalThis.fetch=async input=>{
  const url=new URL(input);calls.push(url.pathname+url.search);
  if(url.pathname==='/animes/pesquisar')return Response.json({data:[{id:'3mt8QzH8m1t',titles:{BR:'Dragon Ball Super: Beerus',JP:'Dragon Ball Super'}}],meta:{last_page:1}});
  if(url.pathname==='/anime/3mt8QzH8m1t')return Response.json({data:{seasons:[{number:1,first_episode_number:1}],episodes:[{id:'1wwiwMQS99T',number:1,season:1}]}});
  if(url.pathname==='/episode/1wwiwMQS99T')return Response.json({data:{anime:{id:'3mt8QzH8m1t'},streams:[{audio:'dublado',url:'https://akumast.net/i/token/master.jpg',is_offline:false},{audio:'legendado',url:'https://akumast.net/i/token/other.jpg',is_offline:true}]}});
  return new Response('',{status:404});
 };
 t.after(()=>{globalThis.fetch=original});
 const result=await animeFirePlayback(anime,1,1);
 assert.equal(result.streams.length,1);
 assert.equal(result.streams[0].url,'https://akumast.net/i/token/master.jpg');
 assert.equal(result.streams[0].type,'application/vnd.apple.mpegurl');
 assert.deepEqual(calls.map(path=>path.split('?')[0]),['/animes/pesquisar','/anime/3mt8QzH8m1t','/episode/1wwiwMQS99T']);
});

test('AnimeFire does not choose between ambiguous exact title matches',async t=>{
 const original=globalThis.fetch;
 globalThis.fetch=async()=>Response.json({data:[{id:'a',titles:{BR:anime.title}},{id:'b',titles:{BR:anime.title}}],meta:{last_page:1}});
 t.after(()=>{globalThis.fetch=original});
 const result=await animeFirePlayback(anime,1,1);
 assert.equal(result.streams.length,0);
 assert.match(result.reason,/correspondência exata/);
});

test('AnimeFire ignores offline streams and unapproved hosts',async t=>{
 const original=globalThis.fetch;
 globalThis.fetch=async input=>{const path=new URL(input).pathname;if(path==='/animes/pesquisar')return Response.json({data:[{id:'a',titles:{BR:anime.title}}],meta:{last_page:1}});if(path==='/anime/a')return Response.json({data:{seasons:[{number:1,first_episode_number:1}],episodes:[{id:'e',number:1,season:1}]}});if(path==='/episode/e')return Response.json({data:{streams:[{url:'https://evil.example/i/one.jpg'},{url:'https://akumast.net/i/offline.jpg',is_offline:true}]}});return new Response('',{status:404})};
 t.after(()=>{globalThis.fetch=original});
 const result=await animeFirePlayback(anime,1,1);
 assert.equal(result.streams.length,0);
});
