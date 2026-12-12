import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {moduleAvailable,moduleCompleted} from '../js/core/route-access.js';
import {levelBoundaries,newWalkthrough} from '../js/core/module-walkthrough.js';
import {createMicrointeractionCatalog} from '../js/core/microinteraction-catalog.js';
import {createMicrointeractions} from '../js/core/microinteractions.js';
import {planAttempt} from '../js/core/attempt-plan.js';
import {evaluate} from '../js/core/engine.js';
const read=async name=>JSON.parse(await readFile(new URL('../data/'+name+'.json',import.meta.url),'utf8'));
const [modules,challenges,source,pilot]=await Promise.all(['modules','challenges','microinteractions','modules-pilot'].map(read));
const [m1,m2]=modules;
const publication=challenges.find(c=>c.id===m2.challenge);
const catalog=createMicrointeractionCatalog(source);
test('Módulo 2 requiere completar el módulo 1, no una nota mínima ni el reto antiguo',()=>{
 const check=attempts=>moduleAvailable(m2,modules,attempts,'demo',challenges);
 const completed={mode:'demo',moduleId:m1.id,challengeId:m1.challenge,challengeVersion:1,completedAt:'2026-12-10T00:00:00Z',responses:Array.from({length:6},()=>({correct:false}))};
 assert.equal(check([]),false);
 assert.equal(check([{...completed,moduleId:'m1',challengeId:'ch-demo-01'}]),false);
 assert.equal(check([{...completed,mode:'pilot'}]),false);
 assert.equal(check([{...completed,responses:completed.responses.slice(0,2)}]),false);
 assert.equal(check([{...completed,responses:[{attemptKind:'transfer'},...completed.responses.slice(1)]}]),false);
 assert.equal(check([completed]),true);
 assert.equal(moduleCompleted(m1,[completed],'demo',challenges),true);
 assert.equal(moduleAvailable(modules[2],modules,[completed],'demo',challenges),false);
 assert.ok(pilot.every(m=>!moduleAvailable(m,pilot,[],'pilot',challenges)));
});
test('Ecuaciones: 6 familias, 12 variantes, cálculos comprobados y selección progresiva',()=>{
 assert.deepEqual(levelBoundaries(publication).map(b=>b.end),[2,4,6]);
 assert.equal(publication.bank.questions.length,6);
 assert.equal(publication.bank.questions.flatMap(f=>f.variants).length,12);
 for(const family of publication.bank.questions)for(const variant of family.variants){
  const p=variant.parameters;
  if(variant.type==='numeric')assert.equal(variant.answer,(p.c-p.b)/p.a);
  if(family.content==='comprobar-solucion')assert.equal(p.a*p.x+p.b,p.c);
  if(family.content==='ecuacion-dos-miembros'){
   const x=(p.d-p.b)/(p.a-p.c);
   assert.ok(Math.abs(p.a*x+p.b-(p.c*x+p.d))<1e-8);
   assert.match(variant.options.find(o=>o.id===variant.answer).text,new RegExp('x = '+x+'\\.'));
  }
 }
 const first=planAttempt(publication,{random:()=>0}).challenge.questions;
 assert.deepEqual(first.map(q=>q.difficulty),['basica','basica','intermedia','intermedia','avanzada','avanzada']);
 for(const q of first)assert.equal(evaluate(q,String(q.answer)).correct,true);
 const second=planAttempt(publication,{random:()=>0,presented:first.map(q=>({questionId:q.id,bankId:q.bankId,variantId:q.variantId,questionVersion:q.version}))}).challenge.questions;
 assert.ok(second.every((q,i)=>q.variantId!==first[i].variantId));
});
test('Las cuatro pausas del módulo 2 tienen identidad independiente y se resuelven una vez',async()=>{
 const map=new Map();
 const storage={list:async()=>structuredClone([...map.values()]),change:async(id,fn)=>{const row=fn(structuredClone(map.get(id)));map.set(id,structuredClone(row));return row;},close(){}};
 const service=createMicrointeractions({student:{id:'00000000-0000-4000-8000-000000000015',mode:'demo'},catalog,storage,online:()=>false});
 assert.equal(newWalkthrough(publication,catalog,[{mode:'demo',moduleId:m1.id,responses:[{}]}]),true);
 const stages=catalog.forModule('demo',m2.id);
 assert.equal(stages.length,4);
 assert.ok(stages.every(s=>s.id.startsWith('demo-m2-full-')));
 for(const [i,stage] of stages.entries()){
  const params={moduleId:m2.id,levelId:stage.levelId,moment:stage.moment,walkthroughKind:'first'};
  const presentation=await service.trigger(params);
  assert.equal(presentation.record.dimension,stage.dimension);
  if(i===1)assert.equal((await service.skip(presentation.record.id)).declared,null);
  else await service.answer(presentation.record.id,[stage.options[0].id]);
  assert.equal(await service.trigger(params),null);
 }
 assert.equal((await service.journal()).length,4);
 service.close();
});
