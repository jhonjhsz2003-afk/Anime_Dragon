import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

test('home keeps Japanese anime and excludes Chinese animation and Korean live-action', async t => {
  const original = globalThis.fetch;
  const sourceCalls = [];
  const animeCalls = [];
  const cards = [
    { id: 'jp_anime', status: 'airing', published_at: '2023-10-22', titles: { JP: 'Kusuriya no Hitorigoto', US: 'The Apothecary Diaries', BR: 'Diários de uma Apotecária' } },
    { id: 'cn_donghua', status: 'airing', published_at: '2026-07-16', titles: { JP: 'Dongda Gao Wu Xueyuan', US: 'Oriental Martial Academy', BR: 'Oriental Martial Academy' } },
    { id: 'kr_live', status: 'completed', published_at: '2026-11-03', titles: { JP: 'Saikon Shounin wo Youkyuu Shimasu', US: 'The Remarried Empress', BR: 'A Imperatriz Se Casou Novamente' } }
  ];
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.hostname === 'api.animefire.one') {
      sourceCalls.push({ url, headers: new Headers(options.headers) });
      return Response.json({
        data: {
          hero: { items: cards },
          carousels: [
            { key: 'top-airing', items: cards },
            { key: 'top-10', items: [] },
            { key: 'most-liked', items: [] },
            { key: 'new-animes', items: [] },
            { key: 'new-episodes', items: [] }
          ]
        }
      });
    }
    if (url.hostname === 'graphql.anilist.co') {
      const search = JSON.parse(options.body).variables.search;
      animeCalls.push(search);
      if (search === 'Kusuriya no Hitorigoto') {
        return Response.json({ data: { Page: { media: [{
          countryOfOrigin: 'JP', format: 'TV',
          title: { romaji: 'Kusuriya no Hitorigoto', english: 'The Apothecary Diaries', native: '薬屋のひとりごと' },
          synonyms: ['Diários de uma Apotecária']
        }] } } });
      }
      if (search === 'Dongda Gao Wu Xueyuan') {
        return Response.json({ data: { Page: { media: [{
          countryOfOrigin: 'CN', format: 'ONA', status: 'RELEASING', startDate: { year: 2026, month: 7, day: 16 },
          title: { romaji: 'Dongda Gao Wu Xueyuan', english: 'Oriental Martial Academy', native: '东方高武学院' },
          synonyms: []
        }] } } });
      }
      if (search === 'Saikon Shounin wo Youkyuu Shimasu') {
        return Response.json({ data: { Page: { media: [{
          countryOfOrigin: 'JP', format: 'TV', status: 'NOT_YET_RELEASED', startDate: { year: 2027, month: 1, day: 1 },
          title: { romaji: 'Saikon Shounin wo Youkyuu Shimasu', english: 'The Remarried Empress', native: '再婚承認を要求します' },
          synonyms: []
        }] } } });
      }
      return Response.json({ data: { Page: { media: [] } } });
    }
    throw new Error('Unexpected upstream ' + url.href);
  };
  t.after(() => { globalThis.fetch = original; });

  const response = await worker.fetch(new Request('https://site.test/api/catalog/home?test=jp-filter'), {}, {});
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.ok, true);
  assert.deepEqual(data.featured.map(entry => entry.id), ['jp_anime']);
  assert.deepEqual(data.trending.map(entry => entry.id), ['jp_anime']);
  assert.deepEqual(data.updated, []);
  assert.equal(sourceCalls.length, 1);
  assert.ok(animeCalls.includes('Kusuriya no Hitorigoto'));
  assert.ok(animeCalls.includes('Dongda Gao Wu Xueyuan'));
  assert.ok(animeCalls.includes('Saikon Shounin wo Youkyuu Shimasu'));
  const origin = sourceCalls[0].headers.get('origin');
  const referer = sourceCalls[0].headers.get('referer');
  assert.equal(origin, new URL(referer).origin);
  assert.equal(referer.endsWith('/'), true);
});

test('search and discovery apply the same Japanese-only catalog policy', async t => {
  const original = globalThis.fetch;
  const cards = [
    { id: 'search_jp', status: 'airing', published_at: '2023-10-22', titles: { JP: 'Kusuriya no Hitorigoto' } },
    { id: 'search_cn', status: 'airing', published_at: '2026-07-16', titles: { JP: 'Dongda Gao Wu Xueyuan' } },
    { id: 'search_live', status: 'completed', published_at: '2026-11-03', titles: { JP: 'Saikon Shounin wo Youkyuu Shimasu' } }
  ];
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.hostname === 'api.animefire.one') return Response.json({ data: cards, meta: { current_page: 1, last_page: 1 } });
    if (url.hostname === 'graphql.anilist.co') {
      const search = JSON.parse(options.body).variables.search;
      if (search === 'Kusuriya no Hitorigoto') return Response.json({ data: { Page: { media: [{
        countryOfOrigin: 'JP', format: 'TV', status: 'FINISHED', startDate: { year: 2023, month: 10, day: 22 },
        title: { romaji: search, english: 'The Apothecary Diaries', native: '薬屋のひとりごと' }, synonyms: []
      }] } } });
      if (search === 'Dongda Gao Wu Xueyuan') return Response.json({ data: { Page: { media: [{
        countryOfOrigin: 'CN', format: 'ONA', status: 'RELEASING', startDate: { year: 2026, month: 7, day: 16 },
        title: { romaji: search, english: 'Oriental Martial Academy', native: '东方高武学院' }, synonyms: []
      }] } } });
      if (search === 'Saikon Shounin wo Youkyuu Shimasu') return Response.json({ data: { Page: { media: [{
        countryOfOrigin: 'JP', format: 'TV', status: 'NOT_YET_RELEASED', startDate: { year: 2027, month: 1, day: 1 },
        title: { romaji: search, english: 'The Remarried Empress', native: '再婚承認を要求します' }, synonyms: []
      }] } } });
      return Response.json({ data: { Page: { media: [] } } });
    }
    throw new Error('Unexpected upstream ' + url.href);
  };
  t.after(() => { globalThis.fetch = original; });
  const response = await worker.fetch(new Request('https://site.test/api/catalog/search?q=imperatriz&test=jp-filter'), {}, {});
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(data.results.map(entry => entry.id), ['search_jp']);
});
