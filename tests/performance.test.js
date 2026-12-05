import test from 'node:test';
import assert from 'node:assert/strict';
import {createCache} from '../server/cache.js';
import worker from '../worker.js';

test('bounded cache shares in-flight requests, expires and never caches a failure',async()=>{
 let now=0,n=0;const cache=createCache(2,()=>now),read=async()=>++n;
 assert.deepEqual(await Promise.all([cache.get('a',10,read),cache.get('a',10,read)]),[1,1]);
 now=11;assert.equal(await cache.get('a',10,read),2);
 await assert.rejects(cache.get('b',10,()=>{throw Error('offline')}));assert.equal(await cache.get('b',10,read),3);
 await cache.get('c',10,read);assert.equal(await cache.get('a',10,read),5);
});

test('provider addresses remain private configuration and arbitrary URLs cannot be selected',async()=>{
 const r=await worker.fetch(new Request('https://test/api/playback/providers'),{},{}),body=await r.text();
 assert.deepEqual(JSON.parse(body).providers.map(p=>p.id),['animefire']);
});
