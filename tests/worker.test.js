import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';
import {contentSecurityPolicy} from '../server/media-policy.js';
import {providers} from '../server/providers.js';

test('AnimeDragon informa AnimeFire como única origem de catálogo e reprodução',async()=>{
 const env={};
 const health=await(await worker.fetch(new Request('https://anime.test/api/health'),env,{})).json();
 assert.equal(health.service,'AnimeDragon');
 assert.equal(health.catalogSource,'AnimeFire');
 assert.equal(health.version,'41.0.0');
 assert.deepEqual(health.playbackProviders,['animefire']);
 const available=await(await worker.fetch(new Request('https://anime.test/api/playback/providers'),env,{})).json();
 assert.deepEqual(available.providers.map(p=>p.id),['animefire']);
 assert.deepEqual(providers().map(p=>p.id),['animefire']);
});

test('reprodução consulta AnimeFire com IDs opacos e retorna somente fontes aprovadas',async t=>{
 const previous=globalThis.fetch;t.after(()=>{globalThis.fetch=previous});
 const calls=[];
 globalThis.fetch=async input=>{
  const u=new URL(input);calls.push(u.pathname);
  if(u.pathname==='/anime/anime_x')return Response.json({data:{hero:{id:'anime_x',titles:{BR:'Anime teste'}},seasons:[{number:1,first_episode_number:1}],episodes:[{id:'episode_x',season:1,number:1}]}});
  if(u.pathname==='/episode/episode_x')return Response.json({data:{anime:{id:'anime_x'},season:1,number:1,streams:[
   {audio:'dublado',is_offline:false,url:'https://akumast.net/i/token/h.jpg'},
   {audio:'legendado',is_offline:false,url:'https://akumast.net/i/token/sub.jpg'},
   {audio:'outro',is_offline:false,url:'https://evil.example/video.m3u8'}
  ]}});
  return new Response('',{status:404});
 };
 const r=await worker.fetch(new Request('https://anime.test/api/playback?id=anime_x&season=1&episode=1&episodeId=episode_x&provider=animefire'),{},{}),data=await r.json();
 assert.equal(r.status,200);assert.equal(data.available,true);
 assert.equal(data.providers[0].id,'animefire');
 assert.deepEqual(data.streams.map(s=>s.url),['https://akumast.net/i/token/h.jpg','https://akumast.net/i/token/sub.jpg']);
 assert.equal(data.embed,undefined);
 assert.deepEqual(calls,['/anime/anime_x','/episode/episode_x']);
 assert.equal(r.headers.get('Cache-Control'),'no-store');
});

test('erro HTTP da API AnimeFire fica visível no diagnóstico de reprodução',async t=>{
 const previous=globalThis.fetch;t.after(()=>{globalThis.fetch=previous});
 globalThis.fetch=async input=>{
  const u=new URL(input);
  if(u.pathname==='/anime/anime_x')return Response.json({data:{hero:{id:'anime_x',titles:{BR:'Anime teste'}},seasons:[{number:1}],episodes:[{id:'episode_x',season:1,number:1}]}});
  return new Response('indisponível',{status:503});
 };
 const r=await worker.fetch(new Request('https://anime.test/api/playback?id=anime_x&season=1&episode=1&episodeId=episode_x'),{},{}),data=await r.json();
 assert.equal(r.status,200);assert.equal(data.available,false);assert.match(data.reason,/HTTP 502/);
});

test('CSP mantém mídia AnimeFire e DragonGIF sem iframes de terceiros',()=>{
 const policy=contentSecurityPolicy();
 assert.match(policy,/connect-src[^;]*api\.animefire\.one/);
 assert.match(policy,/connect-src[^;]*akumast\.net/);
 assert.match(policy,/frame-src 'self'/);
});

test('worker aplica CSP às páginas HTML e bloqueia métodos não permitidos',async()=>{
 const env={ASSETS:{fetch:async()=>new Response('<html>ok</html>',{headers:{'content-type':'text/html'}})}};
 const page=await worker.fetch(new Request('https://anime.test/'),env,{});
 assert.equal(page.headers.get('Content-Security-Policy'),contentSecurityPolicy());
 const method=await worker.fetch(new Request('https://anime.test/api/playback',{method:'POST'}),{}, {});
 assert.equal(method.status,405);
});


test('rotas do catálogo expõem pesquisa, detalhes e episódios AnimeFire ao site',async t=>{
 const previous=globalThis.fetch;t.after(()=>{globalThis.fetch=previous});
 const calls=[];
 globalThis.fetch=async input=>{
  const u=new URL(input);calls.push(u.pathname);
  if(u.pathname==='/animes/pesquisar')return Response.json({data:[{id:'anime_x',titles:{BR:'Anime teste'}}],meta:{current_page:1,last_page:1}});
  if(u.pathname==='/anime/anime_x')return Response.json({data:{hero:{id:'anime_x',titles:{BR:'Anime teste'},poster_src:'https://img.example/poster.jpg'},seasons:[{number:1,first_episode_number:1}],episodes:[{id:'episode_x',number:1,season:1,title:'Episódio 1'}]}});
  return new Response('',{status:404});
 };
 const env={};
 const search=await(await worker.fetch(new Request('https://anime.test/api/catalog/search?q=Anime'),env,{})).json();
 assert.equal(search.results[0].id,'anime_x');
 const detail=await(await worker.fetch(new Request('https://anime.test/api/catalog/tv/anime_x'),env,{})).json();
 assert.equal(detail.item.title,'Anime teste');
 const season=await(await worker.fetch(new Request('https://anime.test/api/catalog/tv/anime_x/season/1'),env,{})).json();
 assert.equal(season.season.episodes[0].animefire_episode_id,'episode_x');
 assert.deepEqual(calls,['/animes/pesquisar','/anime/anime_x','/anime/anime_x']);
});
