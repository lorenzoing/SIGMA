import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { attachAutonomyActivity } from '../js/core/autonomy-activity.js';
import { availablePlanModules } from '../js/ui/autonomy.js';

test('Solo permite planificar módulos con retos publicados en el catálogo de la cuenta', () => {
    assert.deepEqual(availablePlanModules([{id:'m1'},{id:'m2'}],[{moduleId:'m1'}]), [{id:'m1'}]);
    assert.deepEqual(availablePlanModules([{id:'m1'}],[]), []);
});
const run={id:'attempt',kind:'retry',challenge:{moduleId:'m1'}};
test('Sin plan no se inicia sesión ni se generan eventos de reto', async () => {
    const activity=attachAutonomyActivity({recover:async id=>{assert.equal(id,'m1');return null;}},run,()=>assert.fail());
    await activity.guideOpened(); await activity.completed();
});
test('Con plan, conserva el orden de inicio, guía y finalización y el UUID del intento', async () => {
    const calls=[];
    const service={
        recover:async()=>({id:'session'}),
        recordAttemptStarted:async(id,attempt)=>calls.push(['start',id,attempt]),
        recordGuideOpen:async id=>calls.push(['guide',id]),
        recordAttemptCompleted:async(id,attempt)=>calls.push(['finish',id,attempt]),
    };
    const activity=attachAutonomyActivity(service,run,()=>assert.fail());
    const guide=activity.guideOpened(), done=activity.completed();
    await Promise.all([guide,done]);
    assert.deepEqual(calls,[['start','session',{attemptId:'attempt',attemptKind:'retry'}],['guide','session'],['finish','session',{attemptId:'attempt',attemptKind:'retry'}]]);
});
test('Un fallo del registro autónomo no rechaza el intento matemático', async () => {
    let warnings=0;
    const activity=attachAutonomyActivity({recover:async()=>{throw Error('local');}},run,()=>warnings++);
    await activity.completed(); assert.equal(warnings,1);
});
test('Mi aprendizaje utiliza el espacio declarado, sin insertar formularios en el reto', async()=>{
    const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
    assert.match(html,/id="autonomy-view"[^>]*data-shell-view="autonomy"[^>]*data-shell-scroll/);
    assert.equal((html.match(/data-view="autonomy"/g)||[]).length,2);
    const challenge=html.split('id="challenge-view"')[1].split('id="progress-view"')[0];
    assert.doesNotMatch(challenge,/autonomy-plan-form|autonomy-reflection-form/);
});
