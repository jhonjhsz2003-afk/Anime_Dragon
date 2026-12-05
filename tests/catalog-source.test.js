import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogSourcePlayback,catalogSourceDetail,catalogSourceSeason,isJapaneseAnimeCard} from '../server/catalog-source.js';

const anime={title:'Dragon Ball Super: Beerus',original_title:'Dragon Ball Super'};

test('catalog rejects Korean, live-action and unverified non-Japanese cards',()=>{
 assert.equal(isJapaneseAnimeCard({id:1,titles:{JP:'日本語'}}),false);
 assert.equal(isJapaneseAnimeCard({id:6,titles:{JP:'日本語'},original_language:'ja',origin_country:['JP']}),false);
 assert.equal(isJapaneseAnimeCard({id:7,titles:{JP:'日本語'},original_language:'ja',origin_country:['JP'],genre_ids:[16]}),true);
 assert.equal(isJapaneseAnimeCard({id:2,titles:{JP:'韓国ドラマ'},original_language:'ko',origin_country:['KR']}),false);
 assert.equal(isJapaneseAnimeCard({id:3,titles:{BR:'Série coreana'},original_language:'ko',origin_country:['KR']}),false);
 assert.equal(isJapaneseAnimeCard({id:4,titles:{JP:'Drama'},type:'live-action',origin_country:['JP']}),false);
 assert.equal(isJapaneseAnimeCard({id:5,titles:{BR:'Título sem país'}}),false);
});

test('serviço de catálogo resolve anime, season, episode and HLS stream',async t=>{
 const original=globalThis.fetch,calls=[];
 globalThis.fetch=async input=>{
  const url=new URL(input);calls.push(url.pathname+url.search);
  if(url.pathname==='/animes/pesquisar')return Response.json({data:[{id:'3mt8QzH8m1t',titles:{BR:'Dragon Ball Super: Beerus',JP:'Dragon Ball Super'}}],meta:{last_page:1}});
  if(url.pathname==='/anime/3mt8QzH8m1t')return Response.json({data:{seasons:[{number:1,first_episode_number:1}],episodes:[{id:'1wwiwMQS99T',number:1,season:1}]}});
  if(url.pathname==='/episode/1wwiwMQS99T')return Response.json({data:{anime:{id:'3mt8QzH8m1t'},season:1,number:1,streams:[{audio:'dublado',url:'https://akumast.net/i/token/master.jpg',is_offline:false,chapters:[{type:'Intro',start:10,end:100}]},{audio:'legendado',url:'https://akumast.net/i/token/other.jpg',is_offline:true}]}});
  return new Response('',{status:404});
 };
 t.after(()=>{globalThis.fetch=original});
 const result=await catalogSourcePlayback(anime,1,1);
 assert.equal(result.streams.length,1);
 assert.equal(result.streams[0].url,'https://akumast.net/i/token/master.jpg');
 assert.equal(result.streams[0].type,'application/vnd.apple.mpegurl');
 assert.deepEqual(result.streams[0].chapters,[{type:'Intro',start:10,end:100}]);
 assert.deepEqual(calls.map(path=>path.split('?')[0]),['/animes/pesquisar','/anime/3mt8QzH8m1t','/episode/1wwiwMQS99T']);
});

test('serviço de catálogo does not choose between ambiguous exact title matches',async t=>{
 const original=globalThis.fetch;
 globalThis.fetch=async()=>Response.json({data:[{id:'a',titles:{BR:anime.title}},{id:'b',titles:{BR:anime.title}}],meta:{last_page:1}});
 t.after(()=>{globalThis.fetch=original});
 const result=await catalogSourcePlayback(anime,1,1);
 assert.equal(result.streams.length,0);
 assert.match(result.reason,/correspondência exata/);
});

test('serviço de catálogo details accept the recommendations.items shape and retain opaque episode ids',async t=>{
 const original=globalThis.fetch,calls=[];
 globalThis.fetch=async input=>{const url=new URL(input);calls.push(url.pathname);if(url.pathname==='/anime/abc')return Response.json({data:{hero:{id:'abc',titles:{BR:'Anime teste'},poster_src:'https://image.tmdb.org/t/p/original/poster.jpg'},seasons:[{number:1,first_episode_number:1}],episodes:[{id:'episode_x9',number:1,season:1,title:'Capítulo 1'}],recommendations:{title:'Animes parecidos',items:[{id:'related_1',titles:{BR:'Outro anime'}}]}}});if(url.pathname==='/episode/episode_x9')return Response.json({data:{id:'episode_x9',anime:{id:'abc'},season:1,number:1,streams:[{url:'https://akumast.net/i/token/video.jpg',audio:'legendado',chapters:[{type:'Opening',start:12,end:102}]}]}});return new Response('',{status:404});};
 t.after(()=>{globalThis.fetch=original});
 const detail=await catalogSourceDetail('abc');assert.equal(detail.item.title,'Anime teste');assert.equal(detail.item.recommendations[0].id,'related_1');
 const season=await catalogSourceSeason('abc',1);assert.equal(season.season.episodes[0].source_episode_id,'episode_x9');
 const playback=await catalogSourcePlayback(detail.item,1,1,'episode_x9');assert.equal(playback.streams.length,1);assert.equal(playback.streams[0].chapters[0].type,'Opening');
 assert.deepEqual(calls,['/anime/abc','/anime/abc','/episode/episode_x9']);
});

test('serviço de catálogo ignores offline streams and unapproved hosts',async t=>{
 const original=globalThis.fetch;
 globalThis.fetch=async input=>{const path=new URL(input).pathname;if(path==='/animes/pesquisar')return Response.json({data:[{id:'a',titles:{BR:anime.title}}],meta:{last_page:1}});if(path==='/anime/a')return Response.json({data:{seasons:[{number:1,first_episode_number:1}],episodes:[{id:'e',number:1,season:1}]}});if(path==='/episode/e')return Response.json({data:{streams:[{url:'https://evil.example/i/one.jpg'},{url:'https://akumast.net/i/offline.jpg',is_offline:true}]}});return new Response('',{status:404})};
 t.after(()=>{globalThis.fetch=original});
 const result=await catalogSourcePlayback(anime,1,1);
 assert.equal(result.streams.length,0);
});
