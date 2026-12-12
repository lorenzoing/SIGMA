import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {moduleAvailable} from '../js/core/route-access.js';
import {levelBoundaries,newWalkthrough} from '../js/core/module-walkthrough.js';
import {createMicrointeractionCatalog} from '../js/core/microinteraction-catalog.js';
import {createMicrointeractions} from '../js/core/microinteractions.js';
import {planAttempt} from '../js/core/attempt-plan.js';
import {evaluate} from '../js/core/engine.js';
import {geometryData} from '../js/ui/challenge-visuals.js';
const read=async name=>JSON.parse(await readFile(new URL('../data/'+name+'.json',import.meta.url),'utf8'));
const [modules,challenges,source,pilot]=await Promise.all(['modules','challenges','microinteractions','modules-pilot'].map(read));
const [m1,m2,m3,m4]=modules;
const publication=challenges.find(c=>c.id===m4.challenge);
const catalog=createMicrointeractionCatalog(source);
test('Módulo 4 se desbloquea al completar el módulo 3, sin activar piloto',()=>{
 const attempt=m=>({mode:'demo',moduleId:m.id,challengeId:m.challenge,challengeVersion:1,completedAt:'2026-12-10T00:00:00Z',responses:Array.from({length:6},()=>({correct:false}))});
 const check=attempts=>moduleAvailable(m4,modules,attempts,'demo',challenges);
 assert.equal(check([]),false);
 assert.equal(check([attempt(m1)]),false);
 assert.equal(check([attempt(m1),attempt(m2)]),false);
 assert.equal(check([attempt(m1),attempt(m2),attempt(m3)]),true);
 assert.equal(check([{...attempt(m3),mode:'pilot'}]),false);
 assert.ok(pilot.every(m=>!moduleAvailable(m,pilot,[],'pilot',challenges)));
});
test('Geometría: seis familias, doce variantes y resultados coherentes',()=>{
 assert.deepEqual(levelBoundaries(publication).map(b=>b.end),[2,4,6]);
 assert.equal(publication.bank.questions.length,6);
 assert.equal(publication.bank.questions.flatMap(f=>f.variants).length,12);
 for(const f of publication.bank.questions)for(const v of f.variants){
  const p=v.parameters;
  if(f.content==='magnitudes')assert.equal(v.answer,v.id==='a'?'b':'d');
  if(f.content==='perimetro')assert.equal(v.answer,2*(p.largo+p.ancho));
  if(f.content==='area-triangulo'){
   assert.equal(v.answer,p.base*p.altura/2);
   assert.deepEqual(geometryData({...v,content:f.content}),{shape:'triangle',width:p.base,height:p.altura});
  }
  if(f.content==='area-compuesta'){
   const expected=p.largo+' × '+p.ancho+' − '+p.recorte_largo+' × '+p.recorte_ancho;
   assert.equal(v.options.find(o=>o.id===v.answer).text,expected);
  }
  if(f.content==='escalamiento')assert.match(v.options.find(o=>o.id===v.answer).text,new RegExp(String(p.factor**2)));
  if(f.content==='comparar-rectangulos'){
   const a=p.largo_a*p.ancho_a,b=p.largo_b*p.ancho_b;
   assert.equal(p.largo_a+p.ancho_a,p.largo_b+p.ancho_b);
   assert.equal(v.answer,a>b?'c':'b');
   assert.ok(v.options.find(o=>o.id===v.answer).text.includes(String(Math.max(a,b))));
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
 const service=createMicrointeractions({student:{id:'00000000-0000-4000-8000-000000000017',mode:'demo'},catalog,storage,online:()=>false});
 assert.equal(newWalkthrough(publication,catalog,[]),true);
 const stages=catalog.forModule('demo',m4.id);assert.equal(stages.length,4);
 for(const [i,stage] of stages.entries()){
  const params={moduleId:m4.id,levelId:stage.levelId,moment:stage.moment,walkthroughKind:'first'};
  const presentation=await service.trigger(params);
  assert.equal(presentation.record.dimension,stage.dimension);
  if(i===1)assert.equal((await service.skip(presentation.record.id)).declared,null);
  else await service.answer(presentation.record.id,[stage.options[0].id]);
  assert.equal(await service.trigger(params),null);
 }
 assert.equal((await service.journal()).length,4);service.close();
});
