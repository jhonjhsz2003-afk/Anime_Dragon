import test from 'node:test';
import assert from 'node:assert/strict';
import {clockTime,playbackError,playbackSourceLabel} from '../web/js/player.js';
import {isPlayerSource} from '../web/js/sources.js';

test('player aceita somente streams diretos HTTPS do serviço de catálogo',()=>{
 const source={kind:'direct',url:'https://akumast.net/i/token/h.jpg',type:'application/vnd.apple.mpegurl',providerId:'primary'};
 assert.equal(isPlayerSource(source),true);
 for(const invalid of [
  {...source,url:'https://stream.example/video.m3u8'},
  {...source,url:'http://akumast.net/i/token/h.jpg'},
  {...source,url:'https://akumast.net/t/token/h.jpg'},
  {...source,kind:'embed'},
  {...source,providerId:'outro'}
 ])assert.equal(isPlayerSource(invalid),false);
});

test('player time handles long episodes and error messages distinguish network from decoding',()=>{
 assert.equal(clockTime(3661),'1:01:01');assert.equal(clockTime(-5),'0:00');assert.equal(clockTime(83.5),'1:23');
 assert.match(playbackError(2),/conexão/);assert.match(playbackError(3),/decodificar/);assert.match(playbackError(4),/incompatível/);
 assert.equal(playbackSourceLabel({name:'serviço de catálogo · Dublado'},0),'serviço de catálogo · Dublado');
});
