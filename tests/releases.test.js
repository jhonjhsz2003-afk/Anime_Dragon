import test from 'node:test';
import assert from 'node:assert/strict';
import {getReleases,releaseEvents,releaseToday,sortReleaseEvents} from '../server/releases.js';
import worker from '../worker.js';
const now=new Date('2026-10-07T15:00:00Z'),today='2026-10-07';
const anime=(id,extra={})=>({id,name:`Anime ${id}`,media_type:'tv',adult:false,origin_country:['JP'],genres:[{id:16}],first_air_date:'2020-01-01',seasons:[],...extra});
const normalize=item=>({id:item.id,title:item.name||item.title,first_air_date:item.first_air_date,seasons:(item.seasons||[]).filter(season=>season.episode_count>0)});
test('release dates use the site calendar at midnight and reject missing or impossible dates',()=>{
 assert.equal(releaseToday(new Date('2026-10-08T02:59:59Z')),'2026-10-07');assert.equal(releaseToday(new Date('2026-10-08T03:00:00Z')),'2026-10-08');
 for(const date of [null,'','2026-02-30','2026-13-01','2026-10-07','2026-10-06'])assert.deepEqual(releaseEvents(anime(1,{first_air_date:date}),{today}),[]);
 assert.deepEqual(releaseEvents(anime(2,{status:'Planned',first_air_date:'',number_of_episodes:0}),{today}),[]);
});
test('new series, seasons and episodes keep their real dates and avoid duplicate premiere cards',()=>{
 const series=anime(1,{first_air_date:'2026-10-10',seasons:[{season_number:1,air_date:'2026-10-10',episode_count:0}],next_episode_to_air:{air_date:'2026-10-10',season_number:1,episode_number:1,name:'Primeiro capítulo'}});
 const season=anime(2,{seasons:[{season_number:1,air_date:'2020-01-01',episode_count:12},{season_number:3,air_date:'2026-10-08',episode_count:0}],last_episode_to_air:{air_date:'2025-01-01',season_number:2,episode_number:12},next_episode_to_air:{air_date:'2026-10-08',season_number:3,episode_number:1,name:'Retorno'}});
 const continuing=anime(3,{next_episode_to_air:{air_date:'2026-10-09',season_number:1,episode_number:345,name:'O próximo'}});
 const events=[series,season,continuing].flatMap(item=>releaseEvents(item,{normalize,today}));assert.equal(events.length,3);
 assert.deepEqual(sortReleaseEvents(events).map(event=>[event.kind,event.air_date,event.season_number,event.episode_number]),[['season','2026-10-08',3,1],['episode','2026-10-09',1,345],['series','2026-10-10',1,1]]);
 assert.equal(events.find(event=>event.kind==='season').anime.seasons.length,1,'a zero-episode future season still has its own announcement');
 assert.deepEqual(sortReleaseEvents([...events,...events]).map(event=>event.key),sortReleaseEvents(events).map(event=>event.key));
});
test('unknown numbers stay unknown and aired metadata cannot masquerade as a future premiere',()=>{
 const unknown=releaseEvents(anime(1,{first_air_date:'2026-10-12'}),{today});assert.equal(unknown[0].season_number,null);assert.equal(unknown[0].episode_number,null);
 const aired=anime(2,{first_air_date:'2026-10-12',seasons:[{season_number:1,air_date:'2026-10-12'}],last_episode_to_air:{season_number:1,episode_number:8,air_date:'2026-10-06'},next_episode_to_air:{season_number:1,episode_number:7,air_date:'2026-10-12'}});assert.deepEqual(releaseEvents(aired,{today}),[]);
 assert.deepEqual(releaseEvents(anime(3,{media_type:'movie',first_air_date:'2026-10-12'}),{today}),[]);
 assert.deepEqual(releaseEvents(anime(4,{adult:true,first_air_date:'2026-10-12'}),{today}),[]);
 assert.deepEqual(releaseEvents(anime(5,{next_episode_to_air:{season_number:1,episode_number:0,air_date:'2026-10-12'}}),{today}),[]);
});
test('public discovery queries only future dates, deduplicates candidates and sorts announced events',async()=>{
 const calls=[],details=new Map([[1,anime(1,{first_air_date:'2026-10-10'})],[2,anime(2,{next_episode_to_air:{season_number:2,episode_number:7,air_date:'2026-10-08'}})],[3,anime(3)]]);
 const result=await getReleases({now,page:2,normalize,discover:async params=>{calls.push(params);return {results:params['first_air_date.gte']?[details.get(1)]:[details.get(1),details.get(2),details.get(3)],totalPages:3};},detail:async id=>{calls.push(id);return details.get(id);}});
 assert.equal(result.ok,true);assert.equal(result.asOf,today);assert.equal(result.hasMore,true);assert.equal(result.page,2);assert.equal(result.partial,undefined);
 assert.deepEqual(result.items.map(event=>event.anime.id),[2,1]);assert.equal(calls.filter(call=>typeof call==='number').length,3);
 assert.ok(calls.some(call=>call['first_air_date.gte']==='2026-10-08'));assert.ok(calls.some(call=>call['air_date.gte']==='2026-10-08'));assert.ok(calls.filter(call=>typeof call==='object').every(call=>call.timezone==='America/Sao_Paulo'));
});
test('requests remain within the free Worker subrequest budget and limit concurrent detail work',async()=>{
 let queries=0,reads=0,active=0,peak=0;
 const result=await getReleases({now,normalize,discover:async params=>{queries++;return {results:Array.from({length:25},(_,i)=>anime((params['first_air_date.gte']?0:30)+i+1,{first_air_date:'2026-10-12'})),totalPages:1};},detail:async id=>{reads++;active++;peak=Math.max(peak,active);await new Promise(resolve=>setImmediate(resolve));active--;return anime(id,{first_air_date:'2026-10-12'});}});
 assert.equal(queries,2);assert.equal(reads,40);assert.equal(result.items.length,40);assert.ok(peak<=6);assert.ok(queries+reads<=50);
});
test('partial detail failures preserve confirmed future series without inventing future episodes',async()=>{
 const result=await getReleases({now,normalize,discover:async params=>({results:[anime(params['first_air_date.gte']?1:2,{first_air_date:params['first_air_date.gte']?'2026-10-12':'2020-01-01'})],totalPages:1}),detail:async()=>{throw Error('Unavailable');}});
 assert.equal(result.partial,true);assert.equal(result.complete,false);assert.deepEqual(result.resolvedIds,[]);assert.deepEqual(result.items.map(event=>[event.kind,event.anime.id]),[['series',1]]);
});
test('summary paints announced premieres without waiting for broadcast discovery or fetching details',async()=>{
 const calls=[],background=[];let finish;
 const result=await getReleases({now,summary:true,normalize,waitUntil:task=>background.push(task),discover:async params=>{calls.push(params);return params['first_air_date.gte']?{results:[anime(21,{first_air_date:'2026-10-12'}),anime(22)],totalPages:3}:new Promise(resolve=>finish=resolve);},detail:async()=>{assert.fail('summary must not fetch details');}});
 assert.equal(calls.length,2);assert.equal(result.summary,true);assert.equal(result.phase,'summary');assert.equal(result.complete,false);assert.equal(result.hasMore,true);assert.deepEqual(result.resolvedIds,[]);
 assert.deepEqual(result.items.map(entry=>[entry.kind,entry.anime.id,entry.season_number,entry.episode_number]),[['series',21,null,null]]);
 finish({results:[anime(23,{next_episode_to_air:{air_date:'2026-10-08',season_number:1,episode_number:2}})],totalPages:4});await Promise.all(background);
});
test('summary and full stages share discovery requests and reserve detail lookups for the full stage',async()=>{
 const {createCache}=await import('../server/cache.js'),cache=createCache();let queries=0,reads=0;
 const discover=params=>cache.get(JSON.stringify(params),60000,async()=>{queries++;return {results:[anime(params['first_air_date.gte']?31:32,{first_air_date:'2026-10-12'})],totalPages:1};});
 const options={now,normalize,discover,detail:async id=>{reads++;return anime(id,{first_air_date:'2026-10-12'});}};
 const preview=await getReleases({...options,summary:true});assert.equal(reads,0);assert.equal(preview.items.length,1);
 const complete=await getReleases(options);assert.equal(queries,2);assert.equal(reads,2);assert.equal(complete.complete,true);assert.equal(complete.phase,'complete');assert.deepEqual(complete.resolvedIds,[31,32]);
});
test('a bounded response can retain usable dates while slow details finish in the background',async()=>{
 const finish=[],background=[];
 const result=await getReleases({now,budgetMs:12,normalize,waitUntil:task=>background.push(task),discover:async()=>({results:[anime(1,{first_air_date:'2026-10-12'})],totalPages:1}),detail:()=>new Promise(resolve=>finish.push(()=>resolve(anime(1,{first_air_date:'2026-10-12'}))))});
 assert.equal(result.partial,true);assert.equal(result.items.length,1);finish.forEach(resolve=>resolve());await Promise.all(background);
});
test('complete discovery outages produce a retryable error instead of an invented calendar',async()=>{
 await assert.rejects(getReleases({now,discover:async()=>{throw Error('Offline');},detail:async()=>null}),error=>error.status===503&&/lançamentos/.test(error.message));
});
test('the public Worker can use the server-side TMDB credential for future anime premieres',async t=>{
 const calls=[];
 t.mock.method(globalThis,'fetch',async(input,options={})=>{
  const address=new URL(input);calls.push({path:address.pathname,auth:options.headers?.Authorization||''});
  if(address.pathname==='/3/discover/tv'){assert.equal(address.searchParams.get('with_original_language'),'ja');assert.equal(address.searchParams.get('with_origin_country'),'JP');assert.equal(address.searchParams.get('with_genres'),'16');return Response.json({results:[{id:42,name:'Estreia TMDB',first_air_date:'2099-02-03',poster_path:'/poster.jpg',original_language:'ja',origin_country:['JP'],genre_ids:[16],genre_ids:[16]},{id:43,name:'Série coreana',first_air_date:'2099-02-03',original_language:'ko',origin_country:['KR'],genre_ids:[16]},{id:44,name:'Série japonesa comum',first_air_date:'2099-02-03',original_language:'ja',origin_country:['JP'],genre_ids:[18]}],total_pages:2});}
  assert.fail('summary mode must not fetch details');
 });
 const response=await worker.fetch(new Request('https://catalog.test/api/catalog/releases?page=1&summary=1'),{TMDB_READ_ACCESS_TOKEN:'test-token'},{});
 const data=await response.json();
 assert.equal(response.status,200);assert.equal(data.source,'TMDB');assert.equal(data.items.length,1);
 assert.equal(data.items[0].anime.title,'Estreia TMDB');assert.equal(data.items[0].anime.provider_id,'tmdb');
 assert.ok(calls.length>=1);assert.ok(calls.every(call=>call.auth==='Bearer test-token'));
});
test('the public Worker fallback shows future Japanese premieres and airing episodes without TMDB secrets', async t => {
 const original = globalThis.fetch;
 const airingAt = Math.floor(Date.parse('2099-01-03T15:00:00Z') / 1000);
 globalThis.fetch = async (input, options = {}) => {
  const address = new URL(input);
  if (address.hostname === 'graphql.anilist.co') return Response.json({ data: {
   premieres: { pageInfo: { lastPage: 1 }, media: [
    { id: 901, isAdult: false, format: 'TV', startDate: { year: 2099, month: 1, day: 2 }, title: { romaji: 'Premiere Anime', english: 'Premiere Anime', native: 'Premiere Anime' }, synonyms: [] }
   ] },
   schedule: { pageInfo: { lastPage: 1 }, airingSchedules: [
    { airingAt, episode: 12, media: { id: 902, isAdult: false, countryOfOrigin: 'JP', format: 'TV', title: { romaji: 'Schedule Anime', english: 'Schedule Anime', native: 'Schedule Anime' }, synonyms: [] } }
   ] }
  } });
  if (address.hostname === 'api.animefire.one' && address.pathname === '/home') return Response.json({ data: {
   hero: { items: [
    { id: 'premiere_anime', titles: { BR: 'Premiere Anime', US: 'Premiere Anime' }, poster_src: 'https://img.example/premiere.jpg', published_at: '2099-01-02' },
    { id: 'schedule_anime', titles: { BR: 'Schedule Anime', US: 'Schedule Anime' }, poster_src: 'https://img.example/schedule.jpg', published_at: '2026-01-01', status: 'airing' }
   ] }, carousels: []
  } });
  assert.fail('The matched feed entries should not need extra title searches: ' + address.href);
 };
 t.after(() => { globalThis.fetch = original; });
 const response = await worker.fetch(new Request('https://catalog.test/api/catalog/releases?page=1&summary=1'), {}, {});
 const data = await response.json();
 assert.equal(response.status, 200);
 assert.equal(data.ok, true);
 assert.equal(data.source, 'AniList + AnimeFire');
 assert.deepEqual(data.items.map(event => [event.kind, event.anime.id]), [
  ['series', 'premiere_anime'], ['episode', 'schedule_anime']
 ]);
 assert.equal(data.items[1].episode_number, 12);
});
import { getAniListReleases } from '../server/anilist-releases.js';
test('AniList fallback keeps episodes that air later today in the Brazil timezone', async t => {
 const original = globalThis.fetch;
 const now = new Date('2026-10-07T15:00:00Z');
 const airingAt = Math.floor(Date.parse('2026-10-07T16:00:00Z') / 1000);
 globalThis.fetch = async input => {
  const address = new URL(input);
  if (address.hostname === 'graphql.anilist.co') return Response.json({ data: {
   premieres: { pageInfo: { lastPage: 1 }, media: [] },
   schedule: { pageInfo: { lastPage: 1 }, airingSchedules: [
    { airingAt, episode: 4, media: { id: 904, isAdult: false, countryOfOrigin: 'JP', format: 'TV', title: { romaji: 'Same Day Anime', english: 'Same Day Anime', native: '同日アニメ' }, synonyms: [] } }
   ] }
  } });
  if (address.hostname === 'api.animefire.one' && address.pathname === '/home') return Response.json({ data: {
   hero: { items: [{ id: 'same_day_anime', titles: { BR: 'Same Day Anime', US: 'Same Day Anime', JP: '同日アニメ' }, poster_src: 'https://img.example/same-day.jpg' }] },
   carousels: []
  } });
  assert.fail('Unexpected upstream request: ' + address.href);
 };
 t.after(() => { globalThis.fetch = original; });
 const result = await getAniListReleases({ page: 1, now });
 assert.equal(result.items.length, 1);
 assert.equal(result.items[0].kind, 'episode');
 assert.equal(result.items[0].air_date, '2026-10-07');
 assert.equal(result.items[0].episode_number, 4);
});
