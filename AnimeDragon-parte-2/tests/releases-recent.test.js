import test from 'node:test';
import assert from 'node:assert/strict';
import {releasesPage,mountReleases} from '../web/js/releases.js';
const {parseHTML}=await import(process.env.ANIMEDRAGON_DOM_MODULE||'linkedom');

test('release page displays recent AnimeFire episodes and opens the correct anime',async t=>{
 const {document}=parseHTML(`<html><body><main>${releasesPage()}</main></body></html>`),opened=[];
 const controller=mountReleases(document.querySelector('main'),{now:()=>new Date('2026-12-05T15:00:00Z'),api:async()=>({asOf:'2026-12-05',page:1,hasMore:false,items:[{key:'anime1:episode:1:3:2026-12-04',kind:'episode',air_date:'2026-12-04',season_number:1,episode_number:3,episode_name:'Capítulo 3',isRecent:true,anime:{id:'anime1',title:'Anime de teste',poster_path:'/poster.jpg'}}]}),onOpen:event=>opened.push(event)});
 t.after(()=>controller.destroy());
 await controller.ready;
 const card=document.querySelector('[data-release-key]');
 assert.ok(card);
 assert.match(card.textContent,/Anime de teste/);
 assert.match(card.textContent,/Ontem/);
 card.onclick();
 assert.equal(opened.length,1);
 assert.equal(opened[0].anime.id,'anime1');
});
