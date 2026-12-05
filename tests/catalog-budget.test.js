import test from 'node:test';
import assert from 'node:assert/strict';
import {withinCatalogBudget} from '../server/catalog-budget.js';

test('optional catalog work returns a bounded fallback and can finish in background', async () => {
  let finish, background;
  const late = new Promise(resolve => { finish = resolve; });
  const fallback = { results: [] };
  assert.equal(await withinCatalogBudget(late, 10, fallback, task => { background = task; }), fallback);
  const result = { results: [{ id: 'one' }] };
  finish(result);
  assert.equal(await background, result);
  assert.equal(await withinCatalogBudget(Promise.reject(new Error('offline')), 10, fallback), fallback);
});
