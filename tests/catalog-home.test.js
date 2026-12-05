import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

const jp = {
  id: 101, countryOfOrigin: 'JP', format: 'TV', status: 'FINISHED',
  startDate: { year: 2023, month: 10, day: 22 },
  title: { romaji: 'Kusuriya no Hitorigoto', english: 'The Apothecary Diaries', native: '薬屋のひとりごと' },
  synonyms: ['Diários de uma Apotecária']
};
const futureAdaptation = {
  id: 202, countryOfOrigin: 'JP', format: 'TV', status: 'NOT_YET_RELEASED',
  startDate: { year: 2027, month: 1, day: 1 },
  title: { romaji: 'Saikon Shounin wo Youkyuu Shimasu', english: 'The Remarried Empress', native: '再婚承認を要求します' },
  synonyms: ['A Imperatriz Se Casou Novamente']
};
function indexResponse() {
  return Response.json({ data: {
    popular1: { media: [jp, futureAdaptation] },
    popular2: { media: [] }, trending1: { media: [jp, futureAdaptation] }, trending2: { media: [] }
  } });
}

test('home filters by one cached AniList index and rejects Chinese animation and a future adaptation dated as released', async t => {
  const original = globalThis.fetch;
  const calls = [];
  const cards = [
    { id: 'jp_anime', status: 'airing', published_at: '2023-10-22', titles: { JP: 'Kusuriya no Hitorigoto', US: 'The Apothecary Diaries', BR: 'Diários de uma Apotecária' } },
    { id: 'cn_donghua', status: 'airing', published_at: '2026-07-16', titles: { JP: 'Dongda Gao Wu Xueyuan', US: 'Oriental Martial Academy', BR: 'Oriental Martial Academy' } },
    { id: 'kr_live', status: 'completed', published_at: '2026-11-03', titles: { JP: 'Saikon Shounin wo Youkyuu Shimasu', US: 'The Remarried Empress', BR: 'A Imperatriz Se Casou Novamente' } }
  ];
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input); calls.push(url.hostname + url.pathname);
    if (url.hostname === 'api.animefire.one') return Response.json({ data: {
      hero: { items: cards },
      carousels: [
        { key: 'top-airing', items: cards }, { key: 'top-10', items: [] },
        { key: 'most-liked', items: [] }, { key: 'new-animes', items: [] },
        { key: 'new-episodes', items: [] }
      ]
    } });
    if (url.hostname === 'graphql.anilist.co') {
      const query = JSON.parse(options.body).query;
      assert.match(query, /popular1: Page/);
      assert.equal(query.split('media(type:ANIME,countryOfOrigin:"JP"').length - 1, 4);
      assert.equal(query.split('{ id countryOfOrigin format status startDate').length - 1, 4);
      return indexResponse();
    }
    throw new Error('Unexpected upstream ' + url.href);
  };
  t.after(() => { globalThis.fetch = original; });

  const response = await worker.fetch(new Request('https://site.test/api/catalog/home?test=bulk-index'), {}, {});
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(data.featured.map(entry => entry.id), ['jp_anime']);
  assert.deepEqual(data.trending.map(entry => entry.id), ['jp_anime']);
  assert.deepEqual(data.updated, []);
  assert.equal(calls.filter(call => call === 'graphql.anilist.co/').length, 1);
  assert.equal(calls.filter(call => call === 'api.animefire.one/home').length, 1);
});

test('search and discovery use the same Japanese-only index without per-card network calls', async t => {
  const original = globalThis.fetch;
  const cards = [
    { id: 'search_jp', status: 'airing', published_at: '2023-10-22', titles: { JP: 'Kusuriya no Hitorigoto' } },
    { id: 'search_cn', status: 'airing', published_at: '2026-07-16', titles: { JP: 'Dongda Gao Wu Xueyuan', BR: 'Oriental Martial Academy' } },
    { id: 'search_future', status: 'completed', published_at: '2026-11-03', titles: { JP: 'Saikon Shounin wo Youkyuu Shimasu', BR: 'A Imperatriz Se Casou Novamente' } }
  ];
  const calls = [];
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input); calls.push(url.hostname + url.pathname);
    if (url.hostname === 'api.animefire.one') return Response.json({ data: cards, meta: { current_page: 1, last_page: 1 } });
    if (url.hostname === 'graphql.anilist.co') return indexResponse();
    throw new Error('Unexpected upstream ' + url.href);
  };
  t.after(() => { globalThis.fetch = original; });

  for (const path of ['/api/catalog/search?q=anime&test=bulk', '/api/catalog/discover?page=1&test=bulk']) {
    const response = await worker.fetch(new Request('https://site.test' + path), {}, {});
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.deepEqual(data.results.map(entry => entry.id), ['search_jp']);
  }
  assert.equal(calls.filter(call => call === 'graphql.anilist.co/').length, 1);
  assert.equal(calls.filter(call => call.startsWith('api.animefire.one/')).length, 2);
});
