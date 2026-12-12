import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {loadChallengeCatalog} from '../js/core/challenge-catalog.js';
import {createMicrointeractionCatalog} from '../js/core/microinteraction-catalog.js';
import {createMicrointeractions} from '../js/core/microinteractions.js';
import {newWalkthrough,levelBoundaries} from '../js/core/module-walkthrough.js';
import {planAttempt} from '../js/core/attempt-plan.js';
import {evaluate, summarize} from '../js/core/engine.js';
import {questionEvidence} from '../js/core/question-bank.js';
import {offerData} from '../js/ui/challenge-visuals.js';
const read=async name=>JSON.parse(await readFile(new URL('../data/'+name+'.json',import.meta.url),'utf8'));
const [modules,challenges,microinteractions,pilotModules]=await Promise.all(['modules','challenges','microinteractions','modules-pilot'].map(read));
const catalog=createMicrointeractionCatalog(microinteractions);
const publication=challenges.find(c=>c.id===modules[0].challenge);
const student={id:'00000000-0000-4000-8000-000000000014',mode:'demo'};
test('DEMO completo es una publicación independiente y no habilita piloto', async()=>{
 assert.equal(publication.mode,'demo');
 assert.equal(publication.moduleId,modules[0].id);
 assert.deepEqual(levelBoundaries(publication).map(x=>x.end),[2,4,6]);
 assert.equal(publication.bank.questions.length,6);
 assert.equal(publication.bank.questions.flatMap(f=>f.variants).length,12);
 assert.equal(pilotModules.every(m=>m.status==='draft'),true);
 const pilot=await loadChallengeCatalog('pilot',async()=>({modules:pilotModules,challenges,microinteractions}));
 assert.deepEqual(pilot.challenges,[]);
 const old={mode:'demo',moduleId:'m1',challengeId:'ch-demo-01',responses:[{correct:true}]};
 assert.equal(newWalkthrough(publication,catalog,[old]),true);
 assert.equal(summarize([old]).xp,10);
});
test('El primer recorrido emite cuatro pausas ordenadas; omitir y completar no cambian XP',async()=>{
 const records=new Map();
 const storage={list:async()=>structuredClone([...records.values()]),change:async(id,fn)=>{const row=fn(structuredClone(records.get(id)));records.set(id,structuredClone(row));return row;},close(){}};
 const service=createMicrointeractions({student,catalog,storage,online:()=>false});
 let responses=[];
 const {challenge}=planAttempt(publication,{random:()=>0});
 const trigger=async(levelId,moment)=>service.trigger({moduleId:publication.moduleId,levelId,moment,walkthroughKind:'first'});
 const goal=await trigger(1,'before');
 assert.equal(goal.record.dimension,'goal_setting');
 assert.deepEqual(await service.recover({moduleId:publication.moduleId,walkthroughKind:'first'}),goal);
 await service.answer(goal.record.id,[goal.definition.options[0].id]);
 for (const boundary of levelBoundaries(publication)){
   for (const q of challenge.questions.slice(responses.length,boundary.end)){
     const result=evaluate(q,String(q.answer));assert.equal(result.correct,true);
     responses.push({...questionEvidence(q,challenge.version),...result});
   }
   const stage=await trigger(boundary.levelId,'after');
   if(boundary.levelId===1)assert.equal((await service.skip(stage.record.id)).declared,null);
   else await service.answer(stage.record.id,[stage.definition.options[0].id]);
 }
 assert.equal((await service.journal()).length,4);
 assert.equal(await trigger(1,'before'),null);
 assert.equal(newWalkthrough(publication,catalog,[{mode:'demo',moduleId:publication.moduleId,responses}]),false);
 assert.equal(summarize([{responses}]).xp,60);
 service.close();
});
test('Todas las claves de cálculo y tarjetas corresponden a la variante',()=>{
 for(const f of publication.bank.questions)for(const v of f.variants){
  const p=v.parameters;
  if(f.content==='importe-descuento')assert.equal(v.answer,p.precio*p.porcentaje/100);
  if(f.content==='precio-final')assert.equal(v.answer,p.precio*(100-p.porcentaje)/100);
  if(f.content==='comparar-ofertas'){
   const a=p.precio_a*(100-p.descuento_a),b=p.precio_b*(100-p.descuento_b);
   assert.equal(v.answer,a<b?'a':'b');
   assert.deepEqual(offerData(v),[['Tienda A',p.precio_a,p.descuento_a],['Tienda B',p.precio_b,p.descuento_b]]);
  }
  if(f.content==='descuentos-sucesivos'){
   const result=p.precio*(100-p.primero)*(100-p.segundo)/10000;
   assert.match(v.options.find(o=>o.id===v.answer).text,new RegExp(new Intl.NumberFormat('es-CO').format(result).replace('.','\\.')));
  }
 }
 const first=planAttempt(publication,{random:()=>0}).challenge.questions;
 const second=planAttempt(publication,{presented:first.map(q=>({questionId:q.id,bankId:q.bankId,variantId:q.variantId,questionVersion:q.version})),random:()=>0}).challenge.questions;
 assert.ok(second.every((q,i)=>q.variantId!==first[i].variantId));
});
test('El respaldo de catálogo conserva las microinteracciones DEMO',async()=>{
 const map=new Map();
 const cacheStorage={open:async()=>({put:async(url,response)=>map.set(url.href,response.clone()),match:async url=>map.get(url.href)?.clone()})};
 const options={cacheStorage,baseUrl:'https://example.test/sigma/index.html'};
 const online=await loadChallengeCatalog('demo',async()=>({modules,challenges,microinteractions}),options);
 const offline=await loadChallengeCatalog('demo',async()=>{throw Error('offline');},options);
 assert.deepEqual(offline,online);
 assert.equal(createMicrointeractionCatalog(offline.microinteractions).forModule('demo',publication.moduleId).length,4);
});
