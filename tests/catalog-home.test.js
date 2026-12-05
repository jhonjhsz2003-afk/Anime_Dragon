import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

test('home verifies Japanese anime through AniList and rejects Chinese animation and Korean live action', async t => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    calls.push(url.hostname);
    if (url.hostname === 'api.animefire.one') return Response.json({
      data: {
        hero: { items: [
          { id: 'tokyo', titles: { BR: 'Tokyo Revengers' } },
          { id: 'paw', titles: { BR: 'Paw & Palaces' } },
          { id: 'kdrama', titles: { BR: 'A Imperatriz se Casou Novamente' } }
        ] },
        carousels: [
          { key: 'top-airing', items: [] },
          { key: 'top-10', items: [] },
          { key: 'most-liked', items: [] },
          { key: 'new-animes', items: [] },
          { key: 'new-episodes', items: [] }
        ]
      }
    });
    if (url.hostname === 'graphql.anilist.co') {
      const search = JSON.parse(options.body).variables.search;
      if (search === 'Tokyo Revengers') return Response.json({ data: { Page: { media: [
        { countryOfOrigin: 'JP', format: 'TV', title: { romaji: 'Tokyo Revengers', english: 'Tokyo Revengers', native: '東京リベンジャーズ' }, synonyms: [] }
      ] } } });
      if (search === 'Paw & Palaces') return Response.json({ data: { Page: { media: [
        { countryOfOrigin: 'CN', format: 'ONA', title: { romaji: 'Zi Jin: Yu Miao Fang', english: 'Paw & Palaces', native: '紫禁·御喵房' }, synonyms: [] }
      ] } } });
      return Response.json({ data: { Page: { media: [] } } });
    }
    throw new Error('Unexpected upstream ' + url.href);
  };
  t.after(() => { globalThis.fetch = original; });

  const response = await worker.fetch(new Request('https://site.test/api/catalog/home'), {}, {});
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.featured.length, 1);
  assert.equal(data.featured[0].title, 'Tokyo Revengers');
  assert.equal(data.trending.some(item => item.title === 'Paw & Palaces'), false);
  assert.equal(data.trending.some(item => item.title === 'A Imperatriz se Casou Novamente'), false);
  assert.equal(calls.filter(host => host === 'api.animefire.one').length, 1);
  assert.equal(calls.filter(host => host === 'graphql.anilist.co').length, 3);
});

test('home fails closed for titles AniList cannot verify when no TMDB credential exists', async t => {
  const original = globalThis.fetch;
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.hostname === 'api.animefire.one') return Response.json({ data: {
      hero: { items: [{ id: 'unknown', titles: { BR: 'Título sem registro' } }] },
      carousels: [{ key: 'top-airing', items: [] }, { key: 'top-10', items: [] }, { key: 'most-liked', items: [] }, { key: 'new-animes', items: [] }, { key: 'new-episodes', items: [] }]
    } });
    if (url.hostname === 'graphql.anilist.co') return Response.json({ data: { Page: { media: [] } } });
    throw new Error('Unexpected upstream ' + url.href);
  };
  t.after(() => { globalThis.fetch = original; });

  const response = await worker.fetch(new Request('https://site.test/api/catalog/home'), {}, {});
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(data.featured, []);
  assert.deepEqual(data.trending, []);
});
