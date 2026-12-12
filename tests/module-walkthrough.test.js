import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {adaptPedagogicalDraft} from '../js/core/pedagogical-draft.js';
import {planAttempt} from '../js/core/attempt-plan.js';
import {levelBoundaries,newWalkthrough,createWalkthroughStorage} from '../js/core/module-walkthrough.js';
import {createMicrointeractionCatalog} from '../js/core/microinteraction-catalog.js';
import {localBankRequired,readLocalPedagogicalBank} from './helpers/pedagogical-bank.js';
const read=async path=>JSON.parse(await readFile(new URL(path,import.meta.url),'utf8'));
const source=await readLocalPedagogicalBank();
const pilot=source&&adaptPedagogicalDraft(source);
const catalog=createMicrointeractionCatalog(await read('../data/microinteractions.json'));
test('Los cinco módulos usan hitos reales y conservan todas las versiones',{skip:pilot?false:localBankRequired},()=>{
 for(const publication of pilot.challenges){
  assert.deepEqual(levelBoundaries(publication),[{levelId:1,end:2},{levelId:2,end:4},{levelId:3,end:6}]);
  const steps=catalog.forModule('pilot',publication.moduleId);
  assert.equal(steps.length,4);
  for(const step of steps){assert.equal(step.version,2);assert.equal(catalog.get('pilot',step.id,1).version,1);}
  assert.equal(newWalkthrough(publication,catalog,[]),true);
  assert.equal(newWalkthrough(publication,catalog,[{mode:'pilot',moduleId:publication.moduleId,responses:[{}]}]),false);
  assert.equal(newWalkthrough(publication,catalog,[{mode:'demo',moduleId:publication.moduleId,responses:[{}]}]),true);
  assert.equal(planAttempt(publication).challenge.questions.length,6);
 }
});
test('DEMO no inventa niveles ni activa nuevas pausas', async()=>{
 const demo=(await read('../data/challenges.json'))[1];
 assert.equal(levelBoundaries(demo),null);
 assert.equal(newWalkthrough(demo,catalog,[]),false);
 if(pilot)assert.equal(levelBoundaries({...pilot.challenges[0],blueprint:[]}),null);
});
test('El respaldo recupera las mismas preguntas y respuestas de la transición',{skip:pilot?false:localBankRequired},async()=>{
 const map=new Map();
 const storage={list:async()=>[...map.values()],change:async(id,fn)=>{map.set(id,fn(map.get(id)));},close(){}};
 const publication=pilot.challenges[0],service=createWalkthroughStorage({id:'synthetic',mode:'pilot'},storage);
 const {challenge,kind}=planAttempt(publication);
 const run={id:'attempt',challenge,kind,index:2,responses:[{value:1},{value:2}],saved:false};
 await service.save(run,{kind:'after',levelId:1});
 run.responses.push({value:3});
 const cached=await service.load(publication);
 assert.deepEqual(cached.responses,[{value:1},{value:2}]);
 assert.deepEqual(cached.challenge.questions,challenge.questions);
 assert.equal(cached.phase.levelId,1);
 assert.equal(await service.load({...publication,version:999}),null);
 await service.clear(publication.moduleId);
 assert.equal(await service.load(publication),null);
});
