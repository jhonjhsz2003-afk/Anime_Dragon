import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

test('home makes one AnimeFire request and excludes TMDB results without Japanese anime metadata', async t => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    calls.push({ url, headers: new Headers(options.headers) });
    if(url.hostname==='api.themoviedb.org'){const q=url.searchParams.get('query');return Response.json({results:q==='Gu An'?[{id:88,name:'Gu An',original_name:'Gu An',original_language:'ko',origin_country:['KR'],genre_ids:[18]}]:[{id:77,name:'Anime de teste',original_name:'Anime de teste JP',original_language:'ja',origin_country:['JP'],genre_ids:[16]}]});}
    return Response.json({
      data: {
        hero: { items: [{ id: 'anime_1', titles: { BR: 'Anime de teste', JP: 'Anime de teste JP' }, poster_src: 'https://images.example/poster.jpg' },{id:'gu_an',titles:{BR:'Gu An',JP:'Gu An'}}] },
        carousels: [
          { key: 'top-airing', items: [{ id: 'anime_1', titles: { BR: 'Anime de teste', JP: 'Anime de teste JP' } },{id:'gu_an',titles:{BR:'Gu An',JP:'Gu An'}}] },
          { key: 'top-10', items: [] },
          { key: 'most-liked', items: [] },
          { key: 'new-animes', items: [] },
          { key: 'new-episodes', items: [{ id: 'episode_1' }, { id: 'episode_2' }] }
        ]
      }
    });
  };
  t.after(() => { globalThis.fetch = original; });

  const response = await worker.fetch(new Request('https://site.test/api/catalog/home'), {TMDB_API_KEY:'test'}, {});
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.featured[0].title, 'Anime de teste');
  assert.equal(data.trending.some(item=>item.title==='Gu An'),false);
  assert.deepEqual(data.updated, []);
  assert.equal(calls.length, 3);
  const origin = calls[0].headers.get('origin');
  const referer = calls[0].headers.get('referer');
  assert.equal(origin, new URL(referer).origin);
  assert.equal(referer.endsWith('/'), true);
});


test('home keeps sparse AnimeFire anime cards when optional TMDB credentials are absent', async t => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => Response.json({data:{
    hero:{items:[
      {id:'anime_sparse',titles:{BR:'Tokyo Revengers'},poster_src:'https://images.example/tokyo.jpg'},
      {id:'korean_drama',titles:{BR:'Drama coreano'},original_language:'ko',origin_country:['KR'],type:'drama'}
    ]},
    carousels:[{key:'top-airing',items:[]},{key:'top-10',items:[]},{key:'most-liked',items:[]},{key:'new-animes',items:[]},{key:'new-episodes',items:[]}]
  }});
  t.after(() => { globalThis.fetch = original; });

  const response = await worker.fetch(new Request('https://site.test/api/catalog/home'), {}, {});
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.featured.length, 1);
  assert.equal(data.featured[0].title, 'Tokyo Revengers');
  assert.equal(data.featured.some(item => item.title === 'Drama coreano'), false);
});
