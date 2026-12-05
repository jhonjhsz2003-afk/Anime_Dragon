import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';
import {contentSecurityPolicy} from '../server/media-policy.js';
import {providers} from '../server/providers.js';

test('AnimeDragon expõe catálogo e reprodução por rotas próprias',async()=>{
 const env={};
 const health=await(await worker.fetch(new Request('https://anime.test/api/health'),env,{})).json();
 assert.equal(health.service,'AnimeDragon');
 assert.equal(health.catalogSource,undefined);
 assert.equal(health.version,'44.4.0');
 assert.deepEqual(health.playbackProviders,['primary']);
 const available=await(await worker.fetch(new Request('https://anime.test/api/playback/providers'),env,{})).json();
 assert.deepEqual(available.providers.map(p=>p.id),['primary']);
 assert.deepEqual(providers().map(p=>p.id),['primary']);
});

test('reprodução consulta serviço de catálogo com IDs opacos e retorna somente fontes aprovadas',async t=>{
 const previous=globalThis.fetch;t.after(()=>{globalThis.fetch=previous});
 const calls=[];
 globalThis.fetch=async input=>{
  const u=new URL(input);calls.push(u.pathname);
  if(u.hostname==='api.themoviedb.org')return Response.json({results:[{id:77,name:'Anime teste',original_name:'Anime teste JP',original_language:'ja',origin_country:['JP'],genre_ids:[16]}]});
  if(u.pathname==='/anime/anime_x')return Response.json({data:{hero:{id:'anime_x',titles:{BR:'Anime teste',JP:'Anime teste JP'}},seasons:[{number:1,first_episode_number:1}],episodes:[{id:'episode_x',season:1,number:1}]}});
  if(u.pathname==='/episode/episode_x')return Response.json({data:{anime:{id:'anime_x'},season:1,number:1,streams:[
   {audio:'dublado',is_offline:false,url:'https://akumast.net/i/token/h.jpg'},
   {audio:'legendado',is_offline:false,url:'https://akumast.net/i/token/sub.jpg'},
   {audio:'outro',is_offline:false,url:'https://evil.example/video.m3u8'}
  ]}});
  return new Response('',{status:404});
 };
 const r=await worker.fetch(new Request('https://anime.test/api/playback?id=anime_x&season=1&episode=1&episodeId=episode_x&provider=primary'),{},{}),data=await r.json();
 assert.equal(r.status,200);assert.equal(data.available,true);
 assert.equal(data.providers[0].id,'primary');
 assert.deepEqual(data.streams.map(s=>s.url),['https://akumast.net/i/token/h.jpg','https://akumast.net/i/token/sub.jpg']);
 assert.equal(data.embed,undefined);
 assert.deepEqual(calls,['/anime/anime_x','/episode/episode_x']);
 assert.equal(r.headers.get('Cache-Control'),'no-store');
});

test('erros HTTP da origem são tratados sem expor detalhes internos',async t=>{
 const previous=globalThis.fetch;t.after(()=>{globalThis.fetch=previous});
 globalThis.fetch=async input=>{
  const u=new URL(input);
  if(u.pathname==='/anime/anime_x')return Response.json({data:{hero:{id:'anime_x',titles:{BR:'Anime teste',JP:'Anime teste JP'}},seasons:[{number:1}],episodes:[{id:'episode_x',season:1,number:1}]}});
  return new Response('indisponível',{status:503});
 };
 const r=await worker.fetch(new Request('https://anime.test/api/playback?id=anime_x&season=1&episode=1&episodeId=episode_x'),{},{}),data=await r.json();
 assert.equal(r.status,200);assert.equal(data.available,false);assert.match(data.reason,/HTTP 502/);
});

test('CSP mantém as conexões necessárias sem expor a origem de catálogo ao navegador',()=>{
 const policy=contentSecurityPolicy();
 assert.match(policy,/connect-src 'self'/);
 assert.doesNotMatch(policy,/api\.[a-z-]+\.[a-z]{2,}|cdn/i);
 assert.match(policy,/frame-src 'self'/);
 assert.doesNotMatch(policy,/streambetter/i);
});

test('worker aplica CSP às páginas HTML e bloqueia métodos não permitidos',async()=>{
 const env={ASSETS:{fetch:async()=>new Response('<html>ok</html>',{headers:{'content-type':'text/html'}})}};
 const page=await worker.fetch(new Request('https://anime.test/'),env,{});
 assert.equal(page.headers.get('Content-Security-Policy'),contentSecurityPolicy());
 const method=await worker.fetch(new Request('https://anime.test/api/playback',{method:'POST'}),{}, {});
 assert.equal(method.status,405);
});


test('rotas do catálogo expõem pesquisa, detalhes e episódios serviço de catálogo ao site',async t=>{
 const previous=globalThis.fetch;t.after(()=>{globalThis.fetch=previous});
 const calls=[];
 globalThis.fetch=async(input,options={})=>{
  const u=new URL(input);
  if(u.hostname==='graphql.anilist.co'){const media=[{id:77,countryOfOrigin:'JP',format:'TV',status:'RELEASING',startDate:{year:2020,month:1,day:1},title:{romaji:'Anime teste JP',english:'Anime teste',native:'Anime teste JP'},synonyms:[]}];return Response.json({data:{popular1:{media},popular2:{media:[]},trending1:{media:[]},trending2:{media:[]}}});}
  calls.push(u.pathname);
  if(u.hostname==='api.themoviedb.org')return Response.json({results:[{id:77,name:'Anime teste',original_name:'Anime teste JP',original_language:'ja',origin_country:['JP'],genre_ids:[16]}]});
  if(u.pathname==='/animes/pesquisar')return Response.json({data:[{id:'anime_x',titles:{BR:'Anime teste',JP:'Anime teste JP'}}],meta:{current_page:1,last_page:1}});
  if(u.pathname==='/anime/anime_x')return Response.json({data:{hero:{id:'anime_x',titles:{BR:'Anime teste'},poster_src:'https://img.example/poster.jpg'},seasons:[{number:1,first_episode_number:1}],episodes:[{id:'episode_x',number:1,season:1,title:'Episódio 1'}]}});
  return new Response('',{status:404});
 };
 const env={TMDB_API_KEY:'test'};
 const search=await(await worker.fetch(new Request('https://anime.test/api/catalog/search?q=Anime'),env,{})).json();
 assert.equal(search.results[0].id,'anime_x');
 const detail=await(await worker.fetch(new Request('https://anime.test/api/catalog/tv/anime_x'),env,{})).json();
 assert.equal(detail.item.title,'Anime teste');
 const season=await(await worker.fetch(new Request('https://anime.test/api/catalog/tv/anime_x/season/1'),env,{})).json();
 assert.equal(season.season.episodes[0].source_episode_id,'episode_x');
 assert.deepEqual(calls,['/animes/pesquisar','/anime/anime_x','/anime/anime_x']);
});
