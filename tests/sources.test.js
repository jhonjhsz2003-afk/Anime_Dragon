import test from 'node:test';
import assert from 'node:assert/strict';
import {createSourceLoader,isPlayerSource,sourceKey} from '../web/js/sources.js';

const stream=(token='abc')=>({kind:'direct',url:`https://akumast.net/i/${token}/h.jpg`,type:'application/vnd.apple.mpegurl',name:'serviço de catálogo · Dublado',providerId:'primary'});
const payload=(...streams)=>({ok:true,available:streams.length>0,streams,providers:[{id:'primary',name:'serviço de catálogo',available:streams.length>0,reason:''}]});

test('player consulta somente serviço de catálogo, preserva ID opaco do episódio e atualiza a interface',async()=>{
 const paths=[],updates=[];
 const load=createSourceLoader(async path=>{paths.push(path);return payload(stream('one'),stream('two'));});
 assert.deepEqual((await load.prepare()).map(p=>p.id),['primary']);
 const result=await load('8yRIZuitmcW',1,1,{episodeId:'d3mpCoY3O-H',onUpdate:r=>updates.push(r)});
 assert.equal(result.available,true);
 assert.equal(result.providers[0].name,'serviço de catálogo');
 assert.equal(paths.length,1);
 assert.match(paths[0],/id=8yRIZuitmcW/);
 assert.match(paths[0],/episodeId=d3mpCoY3O-H/);
 assert.match(paths[0],/provider=primary/);
 assert.equal(result.streams.length,2);
 assert.equal(result.streams[0].url,'https://akumast.net/i/one/h.jpg');
 assert.equal(updates.length,1);
});

test('requisições simultâneas compartilham cache e fresh força atualização',async()=>{
 let now=1,calls=0;
 const load=createSourceLoader(async()=>payload(stream(String(++calls))),()=>now);
 await Promise.all([load('anime',1,1),load('anime',1,1)]);
 assert.equal(calls,1);
 await load('anime',1,1);assert.equal(calls,1);
 await load('anime',1,1,{fresh:true});assert.equal(calls,2);
 now+=61000;await load('anime',1,1);assert.equal(calls,3);
});

test('rejeita URLs que não pertencem ao endpoint de mídia do serviço de catálogo',async()=>{
 const valid=stream('valid');
 const load=createSourceLoader(async()=>payload(
  valid,
  {...valid,url:'https://evil.example/i/token/h.jpg'},
  {...valid,url:'http://akumast.net/i/token/h.jpg'},
  {...valid,url:'https://akumast.net/t/token/h.jpg'},
  {...valid,url:'https://akumast.net/i/token/h.jpg?redirect=evil'},
  {...valid,kind:'embed'},
  {...valid,providerId:'outro'}
 ));
 const result=await load('anime',1,1);
 assert.equal(result.streams.length,1);
 assert.equal(isPlayerSource(valid),true);
 assert.equal(sourceKey(valid),valid.url);
 assert.equal(isPlayerSource({...valid,url:'https://evil.example/i/token/h.jpg'}),false);
});

test('uma resposta sem fontes retorna o motivo do serviço de catálogo e não cria fonte externa',async()=>{
 const load=createSourceLoader(async()=>({ok:true,available:false,streams:[],reason:'Não há fonte online compatível.',providers:[{id:'primary',name:'serviço de catálogo',available:false,reason:'Não há fonte online compatível.'}]}));
 const result=await load('anime',1,1);
 assert.equal(result.available,false);
 assert.equal(result.streams.length,0);
 assert.match(result.reason,/fonte online/);
 assert.deepEqual(result.providers.map(p=>p.id),['primary']);
});