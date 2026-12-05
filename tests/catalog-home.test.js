import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

test('home loads from one upstream request and does not serially resolve every episode', async t => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(input);
    calls.push({ url, headers: new Headers(options.headers) });
    return Response.json({
      data: {
        hero: { items: [{ id: 'anime_1', titles: { BR: 'Anime de teste', JP: 'Anime de teste JP' }, poster_src: 'https://images.example/poster.jpg' }] },
        carousels: [
          { key: 'top-airing', items: [{ id: 'anime_1', titles: { BR: 'Anime de teste', JP: 'Anime de teste JP' } }] },
          { key: 'top-10', items: [] },
          { key: 'most-liked', items: [] },
          { key: 'new-animes', items: [] },
          { key: 'new-episodes', items: [{ id: 'episode_1' }, { id: 'episode_2' }] }
        ]
      }
    });
  };
  t.after(() => { globalThis.fetch = original; });

  const response = await worker.fetch(new Request('https://site.test/api/catalog/home'), {}, {});
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.featured[0].title, 'Anime de teste');
  assert.deepEqual(data.updated, []);
  assert.equal(calls.length, 1);
  const origin = calls[0].headers.get('origin');
  const referer = calls[0].headers.get('referer');
  assert.equal(origin, new URL(referer).origin);
  assert.equal(referer.endsWith('/'), true);
});
