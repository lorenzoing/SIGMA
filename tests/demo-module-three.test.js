import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {moduleAvailable} from '../js/core/route-access.js';
import {levelBoundaries,newWalkthrough} from '../js/core/module-walkthrough.js';
import {createMicrointeractionCatalog} from '../js/core/microinteraction-catalog.js';
import {createMicrointeractions} from '../js/core/microinteractions.js';
import {planAttempt} from '../js/core/attempt-plan.js';
import {evaluate} from '../js/core/engine.js';
import {functionTableData} from '../js/ui/challenge-visuals.js';
const read=async name=>JSON.parse(await readFile(new URL('../data/'+name+'.json',import.meta.url),'utf8'));
const [modules,challenges,source,pilot]=await Promise.all(['modules','challenges','microinteractions','modules-pilot'].map(read));
const [m1,m2,m3]=modules;
const publication=challenges.find(c=>c.id===m3.challenge);
const catalog=createMicrointeractionCatalog(source);
test('Módulo 3 se desbloquea al completar el módulo 2, sin activar piloto',()=>{
 const attempt=m=>({mode:'demo',moduleId:m.id,challengeId:m.challenge,challengeVersion:1,completedAt:'2026-12-10T00:00:00Z',responses:Array.from({length:6},()=>({correct:false}))});
 const check=attempts=>moduleAvailable(m3,modules,attempts,'demo',challenges);
 assert.equal(check([]),false);
 assert.equal(check([attempt(m1)]),false);
 assert.equal(check([attempt(m1),attempt(m2)]),true);
 assert.equal(check([{...attempt(m2),mode:'pilot'}]),false);
 assert.ok(pilot.every(m=>!moduleAvailable(m,pilot,[],'pilot',challenges)));
});
test('Funciones: seis familias, doce variantes, tablas y resultados coherentes',()=>{
 assert.deepEqual(levelBoundaries(publication).map(b=>b.end),[2,4,6]);
 assert.equal(publication.bank.questions.length,6);
 assert.equal(publication.bank.questions.flatMap(f=>f.variants).length,12);
 for(const f of publication.bank.questions)for(const v of f.variants){
  const p=v.parameters;
  if(v.type==='numeric')assert.equal(v.answer,p.a*p.x+p.b);
  if(f.content==='lectura-tabla'){
   const rate=p.y[1]-p.y[0];assert.ok(p.y.slice(1).every((y,i)=>y-p.y[i]===rate));
   assert.match(v.options.find(o=>o.id===v.answer).text,new RegExp('^'+rate+' '));
   assert.deepEqual(functionTableData(v),[p.x,p.y]);
  }
  if(f.content==='regla-desde-tabla'){
   assert.deepEqual(p.y,p.x.map(x=>p.a*x+p.b));
   assert.deepEqual(functionTableData(v),[p.x,p.y]);
   assert.equal(v.answer,p.a<0?'a':'c');
  }
  if(f.content==='comparar-funciones'){
   const a=p.a*p.x+p.b,b=p.c*p.x+p.d;
   assert.equal(v.answer,a<b?'a':'d');
  }
 }
 const first=planAttempt(publication,{random:()=>0}).challenge.questions;
 assert.deepEqual(first.map(q=>q.difficulty),['basica','basica','intermedia','intermedia','avanzada','avanzada']);
 for(const q of first)assert.equal(evaluate(q,String(q.answer)).correct,true);
 const second=planAttempt(publication,{random:()=>0,presented:first.map(q=>({questionId:q.id,bankId:q.bankId,variantId:q.variantId,questionVersion:q.version}))}).challenge.questions;
 assert.ok(second.every((q,i)=>q.variantId!==first[i].variantId));
});
test('Cuatro microinteracciones nuevas se resuelven una vez, separadas de otros módulos',async()=>{
 const map=new Map();
 const storage={list:async()=>structuredClone([...map.values()]),change:async(id,fn)=>{const row=fn(structuredClone(map.get(id)));map.set(id,structuredClone(row));return row;},close(){}};
 const service=createMicrointeractions({student:{id:'00000000-0000-4000-8000-000000000016',mode:'demo'},catalog,storage,online:()=>false});
 assert.equal(newWalkthrough(publication,catalog,[]),true);
 const stages=catalog.forModule('demo',m3.id);assert.equal(stages.length,4);
 for(const [i,stage] of stages.entries()){
  const params={moduleId:m3.id,levelId:stage.levelId,moment:stage.moment,walkthroughKind:'first'};
  const presentation=await service.trigger(params);
  assert.equal(presentation.record.dimension,stage.dimension);
  if(i===1)assert.equal((await service.skip(presentation.record.id)).declared,null);
  else await service.answer(presentation.record.id,[stage.options[0].id]);
  assert.equal(await service.trigger(params),null);
 }
 assert.equal((await service.journal()).length,4);service.close();
});
