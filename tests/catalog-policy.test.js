import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';
import {catalogScore,currentCatalogItem,rankDiverseCatalog,mergeCatalogItems,currentBroadcast} from '../server/catalog-policy.js';
const now=new Date('2026-10-07T18:00:00Z');
const item=(id,extra={})=>({id,title:'Anime '+id,first_air_date:'2026-09-01',vote_average:8,vote_count:500,popularity:100,genre_ids:[16,10759],...extra});

test('weekly hype and a recent episode can outrank a brand-new low-confidence premiere',()=>{
  const returning=item(1,{first_air_date:'1999-01-01',last_episode_to_air:{air_date:'2026-10-06'},weekly_trending:.9});
  const premiere=item(2,{first_air_date:'2026-10-07',vote_average:10,vote_count:1,popularity:1});
  assert.ok(catalogScore(returning,now)>catalogScore(premiere,now));
  assert.equal(currentCatalogItem(returning,now),true);
  assert.equal(currentCatalogItem(item(3,{first_air_date:'1999-01-01'}),now),false);
  assert.equal(currentCatalogItem(item(4,{first_air_date:'2027-01-01',weekly_trending:1}),now),false);
  assert.equal(currentCatalogItem(item(5,{first_air_date:'1999-01-01',last_episode_to_air:{air_date:'2027-01-01'}}),now),false);
});

test('recent broadcast provenance admits a returning series before detail enrichment but rejects old reruns',()=>{
  const returning=item(91,{first_air_date:'2001-01-01',current_airing:true,current_airing_since:'2026-09-02',current_airing_until:'2026-10-07'});
  assert.equal(currentCatalogItem(returning,now),true);assert.equal(currentBroadcast(returning,now),true);
  assert.equal(currentCatalogItem({...returning,current_airing_since:'2026-07-01'},now),false);
  assert.equal(currentCatalogItem({...returning,status:'Ended',last_episode_to_air:{air_date:'2005-01-01'}},now),false);
  assert.equal(currentCatalogItem({...returning,last_episode_to_air:{air_date:'2026-10-08'}},now),false);
  assert.equal(currentCatalogItem({...returning,status:'Ended',last_episode_to_air:{air_date:'2026-09-30'}},now),true);
});

test('similarly strong recommendations mix genres while romance remains available',()=>{
  const romance=[1,2,3,4,5].map(id=>item(id,{curation_genres:['Romance','Drama']}));
  const action=item(6,{curation_genres:['Action','Adventure'],popularity:90});
  const mystery=item(7,{curation_genres:['Mystery'],popularity:80});
  const comedy=item(8,{curation_genres:['Comedy'],popularity:80});
  const chosen=rankDiverseCatalog([...romance,action,mystery,comedy],now,6);
  assert.equal(chosen[0].id,1);
  assert.ok(chosen.some(p=>p.id===6));assert.ok(chosen.some(p=>p.id===7));assert.ok(chosen.some(p=>p.id===8));
  assert.ok(chosen.some(p=>p.curation_genres.includes('Romance')));
  assert.equal(new Set(chosen.map(p=>p.id)).size,chosen.length);
});

test('reliable audience ratings outrank a perfect single vote and duplicate rows preserve live signals',()=>{
  const known=item(1,{vote_average:8.4,vote_count:2000}),unknown=item(2,{vote_average:10,vote_count:1});
  assert.ok(catalogScore(known,now,{quality:true})>catalogScore(unknown,now,{quality:true}));
  const [merged]=mergeCatalogItems([item(1,{weekly_trending:1,last_episode_to_air:{air_date:'2026-10-07'}}),item(1,{last_episode_to_air:null,popularity:0,curation_genres:['Romance']})]);
  assert.equal(merged.weekly_trending,1);assert.equal(merged.popularity,100);
  assert.equal(merged.last_episode_to_air.air_date,'2026-10-07');assert.deepEqual(merged.curation_genres,['Romance']);
});

test('sparse weekly rows preserve enriched details while a complete ended detail can clear its next episode',()=>{
  const rich=item(99,{genres:[{id:16,name:'Animação'},{id:10759,name:'Ação'}],seasons:[{season_number:1,episode_count:12}],number_of_episodes:12,status:'Returning Series',overview:'Sinopse completa',next_episode_to_air:{air_date:'2026-10-14',season_number:1,episode_number:13},last_episode_to_air:{air_date:'2026-10-07',season_number:1,episode_number:12}});
  const weekly=item(99,{genres:[],seasons:[],number_of_episodes:0,status:'',overview:'',vote_average:0,next_episode_to_air:null,last_episode_to_air:null,weekly_trending:1});
  const [merged]=mergeCatalogItems([rich,weekly]);
  for(const name of ['genres','seasons','number_of_episodes','status','overview','vote_average','next_episode_to_air','last_episode_to_air'])assert.deepEqual(merged[name],rich[name]);
  assert.equal(merged.weekly_trending,1);
  const [reversed]=mergeCatalogItems([weekly,rich]);
  assert.deepEqual(reversed.seasons,rich.seasons);assert.equal(reversed.number_of_episodes,12);assert.equal(reversed.weekly_trending,1);
  const [ended]=mergeCatalogItems([rich,{...rich,status:'Ended',next_episode_to_air:null}]);
  assert.equal(ended.status,'Ended');assert.equal(ended.next_episode_to_air,null);
  assert.deepEqual(ended.last_episode_to_air,rich.last_episode_to_air);
});

test('AnimeFire cards are verified against AniList so Chinese animation and live action never enter home',async t=>{
  const queries=[];
  t.mock.method(globalThis,'fetch',async(input,options={})=>{
    const url=new URL(input);
    if(url.hostname==='api.animefire.one')return Response.json({data:{hero:{items:[
      {id:'tokyo',titles:{BR:'Tokyo Revengers'}},
      {id:'paw',titles:{BR:'Paw & Palaces'}},
      {id:'kdrama',titles:{BR:'A Imperatriz se Casou Novamente'}}
    ]},carousels:[]}});
    if(url.hostname==='graphql.anilist.co'){
      const search=JSON.parse(options.body).variables.search;queries.push(search);
      if(search==='Tokyo Revengers')return Response.json({data:{Page:{media:[{countryOfOrigin:'JP',format:'TV',title:{romaji:'Tokyo Revengers',english:'Tokyo Revengers',native:'東京リベンジャーズ'},synonyms:[]}]}}});
      if(search==='Paw & Palaces')return Response.json({data:{Page:{media:[{countryOfOrigin:'CN',format:'ONA',title:{romaji:'Zi Jin: Yu Miao Fang',english:'Paw & Palaces',native:'紫禁·御喵房'},synonyms:[]}]}}});
      return Response.json({data:{Page:{media:[]}}});
    }
    throw new Error('Unexpected upstream '+url.href);
  });
  const response=await worker.fetch(new Request('https://policy.test/api/catalog/home'),{},{}),data=await response.json();
  assert.equal(response.status,200);
  assert.deepEqual(data.featured.map(entry=>entry.title),['Tokyo Revengers']);
  assert.ok(queries.includes('Tokyo Revengers'));
  assert.ok(queries.includes('Paw & Palaces'));
  assert.ok(queries.includes('A Imperatriz se Casou Novamente'));
});
