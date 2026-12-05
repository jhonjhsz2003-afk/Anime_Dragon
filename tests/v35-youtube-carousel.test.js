import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validTrailerId,preloadYouTubeIframeAPI} from '../web/js/hero-trailers.js';
import {contentSecurityPolicy} from '../server/media-policy.js';
import worker from '../worker.js';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('v37: carrossel troca capas a cada 9 segundos e mantÃ©m indicadores compactos',()=>{
 const js=read('web/js/app.js');
 assert.match(js,/heroTimer=setInterval\([\s\S]*?9000\)/);
 assert.match(js,/function heroIndicatorIndices\(total,current,maxDots=6\)/);
 assert.match(js,/heroIndicatorIndices\(items.length,state.heroIndex,6\)/);
 assert.match(js,/class=\"hero-art\"/);
 const home=js.slice(js.indexOf('function bindHero(){'),js.indexOf('async function loadSimilar'));
 assert.doesNotMatch(home,/mountHeroYouTubePreview|trailerForAnime/);
 const player=read('web/js/hero-trailers.js');
 assert.match(player,/https:\/\/www\.youtube\.com\/iframe_api/); // mÃ³dulo legado, nÃ£o carregado na home
 assert.ok(validTrailerId('abcDEF123_4'));
 assert.equal(validTrailerId('https://youtube.com/watch?v=bad'),false);
 assert.equal(validTrailerId('abcDEF1234;'),false);
});

test('v35: os botÃµes ficam no canto do hero mesmo quando o tÃ­tulo muda',()=>{
 const v35=read('web/css/refinements-v35.css');
 const v34=read('web/css/refinements-v34.css');
 assert.match(v35,/\.home-view \.rotating-hero \.hero-switcher\s*\{\s*position:absolute!important/);
 assert.match(v35,/inset:auto var\(--page-gutter\) 46px auto!important/);
 assert.doesNotMatch(v34,/\.hero-content,\.home-view \.rotating-hero \.hero-switcher\s*\{position:relative/);
 assert.match(v35,/@media\(max-width:760px\)/);
});

test('v35: perfil pÃºblico e privado mostram apenas o nome grande, sem duplicaÃ§Ã£o',()=>{
 const js=read('web/js/app.js');
 assert.doesNotMatch(js,/<span class="badge identity-title" id="identity-title-preview">/);
 assert.doesNotMatch(js,/<p class="badge identity-title">/);
 assert.doesNotMatch(js,/\$\('#identity-title-preview'\)\.textContent=/);
 assert.match(js,/<h2 class="profile-display-name">\$\{styledName\(state\.user\.name,state\.user\.nameColor\)\}/);
 assert.match(js,/<h1 class="profile-display-name">\$\{styledName\(d\.profile\.name,d\.profile\.nameColor\)\}/);
});

test('v35: CSP permite API oficial de vÃ­deo, sem depender de chave YouTube Data API',()=>{
 const policy=contentSecurityPolicy();
 assert.match(policy,/script-src 'self'/);
 assert.match(policy,/frame-src 'self'/);
 assert.doesNotMatch(policy,/youtube/i);
 assert.doesNotMatch(read('web/_headers'),/youtube/i);
 assert.match(read('web/index.html'),/refinements-v35\.css\?v=35\.0\.0/);
});