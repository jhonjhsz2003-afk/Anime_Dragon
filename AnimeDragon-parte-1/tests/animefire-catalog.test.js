import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

const homePayload = (count=3) => ({data:{hero:{items:[]},carousels:[
  {key:'top-airing',items:[]},{key:'top-10',items:[]},{key:'most-liked',items:[]},{key:'new-animes',items:[]},
  {key:'new-episodes',items:Array.from({length:count},(_,index)=>({id:`episode_${index+1}`,title:`Episódio ${index+1}`,created_at:`2026-12-04T${String(20-index).padStart(2,'0')}:00:00.000000Z`,season:1,number:index+1}))}
]}});
const episodePayload = id => ({data:{id,anime:{id:`anime_${id}`,titles:{BR:`Anime ${id}`},poster_src:'https://image.tmdb.org/t/p/original/poster.jpg'},title:`Capítulo ${id}`,season:1,number:3,streams:[]}});

async function withAnimeFire(t,count,run){
 const original=globalThis.fetch,calls=[];
 globalThis.fetch=async input=>{const url=new URL(input);calls.push(url.pathname+url.search);if(url.pathname==='/home')return Response.json(homePayload(count));const match=url.pathname.match(/^\/episode\/(.+)$/);if(match)return Response.json(episodePayload(decodeURIComponent(match[1])));return new Response('',{status:404});};
 t.after(()=>{globalThis.fetch=original});
 return run(calls);
}

test('release route shows real recent episodes from AnimeFire without inventing future dates',async t=>withAnimeFire(t,3,async calls=>{
 const response=await worker.fetch(new Request('https://site.test/api/catalog/releases?page=1&summary=1'),{},{});
 assert.equal(response.status,200);
 const data=await response.json();
 assert.equal(data.source,'AnimeFire');
 assert.equal(data.summary,false);
 assert.equal(data.items.length,3);
 assert.equal(data.items[0].isRecent,true);
 assert.equal(data.items[0].air_date,'2026-12-04');
 assert.equal(data.items[0].anime.title,'Anime episode_1');
 assert.equal(data.items[0].episode_name,'Capítulo episode_1');
 assert.equal(calls.filter(path=>path.startsWith('/episode/')).length,3);
}));

test('home enriches recent episodes with bounded parallel lookups and no extra anime-detail calls',async t=>withAnimeFire(t,10,async calls=>{
 const response=await worker.fetch(new Request('https://site.test/api/catalog/home'),{},{});
 assert.equal(response.status,200);
 const data=await response.json();
 assert.equal(data.updated.length,8);
 assert.equal(data.updated[0].last_episode_to_air.episode_number,3);
 assert.equal(data.updated[0].last_episode_to_air.animefire_episode_id,'episode_1');
 assert.equal(calls.filter(path=>path.startsWith('/episode/')).length,8);
 assert.equal(calls.some(path=>path.startsWith('/anime/')),false);
}));
