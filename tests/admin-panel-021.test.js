import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {toCSV} from '../js/core/csv.js';
import {parseResultCSV,mergeResultRows,summarizeImportedRows} from '../js/core/admin-offline-results.js';
import {editDraftVariant} from '../js/core/admin-draft-editor.js';
import {adaptPedagogicalDraft} from '../js/core/pedagogical-draft.js';
import {catalogFamilies} from '../js/ui/admin-catalog.js';
const row=(mode,id,correct,competency='interpretacion')=>({
    mode,studentCode:mode==='demo'?'DEMO-01':'PIL-01',id,moduleId:'m1',challengeId:'ch1',challengeVersion:1,
    responses:[{questionId:'q1',competency,value:'a,"hola"\ntexto',correct,attemptKind:'first'}],
});
test('Importación CSV: usa exportación real, conserva separación de modos y elimina duplicados',()=>{
    const first=parseResultCSV(toCSV([row('demo','uuid-1',true),row('pilot','uuid-2',false,'argumentacion')]));
    const both=mergeResultRows(first,first);
    assert.equal(both.length,2);
    assert.equal(summarizeImportedRows(both,{mode:'demo'}).correct,1);
    assert.equal(summarizeImportedRows(both,{mode:'pilot'}).correct,0);
    assert.equal(summarizeImportedRows(both,{mode:'pilot'}).total,1);
    assert.equal(summarizeImportedRows(both,{mode:'pilot',student:'otro'}).total,0);
    assert.equal(Object.hasOwn(first[0],'value'),false);
});
test('No acepta CSV ajeno, filas corruptas ni conflictos para el mismo intento y pregunta',()=>{
    assert.throws(()=>parseResultCSV('id,score\na,1'),/CSV de intentos/);
    assert.throws(()=>parseResultCSV('"sin cerrar'),/comillas/);
    const one=parseResultCSV(toCSV([row('pilot','id',true)]));
    assert.throws(()=>mergeResultRows(one,[{...one[0],correct:0}]),/contradictorios/);
    assert.throws(()=>mergeResultRows(one,[{...one[0],student:'otro'}]),/identidad/);
    assert.throws(()=>summarizeImportedRows(one,{mode:'all'}),/modo/);
});
function draft(){
    return {schema:'sigma-pedagogical-draft-1',mode:'pilot',status:'draft_for_researcher_review',version:1,
        modules:Array.from({length:5},(_,m)=>({id:'pil-m'+m,title:'Tema '+m,objective:'Objetivo',guide:['Concepto'],
            levels:['reconocer','aplicar','justificar_transferir'].map((label,l)=>({id:l+1,label,families:Array.from({length:2},(_,f)=>{
                const id='m'+m+'-l'+l+'-f'+f;
                return {id,variants:['a','b'].map(v=>({id:id+'-'+v,variant_id:v,family_id:id,version:1,difficulty:l+1,
                    competency:'interpretacion',content:'datos',type:'numeric',prompt:'Pregunta',parameters:{x:3},answer:3,tolerance:0,feedback:'Explicación'}))};
            })}))}))};
}
test('Editar un borrador importado crea una versión nueva sin publicar ni modificar el original',()=>{
    const original=draft();
    const id=original.modules[0].levels[0].families[0].variants[0].id;
    const edited=editDraftVariant(original,id,{prompt:'Enunciado revisado',answer:4,parameters:{x:4}});
    assert.equal(original.version,1);assert.equal(edited.source.version,2);
    assert.equal(edited.catalog.challenges[0].status,'draft');
    assert.equal(edited.catalog.challenges[0].bank.questions[0].variants[0].answer,4);
    assert.equal(edited.catalog.challenges[0].bank.questions[0].variants[0].version,2);
    assert.equal(adaptPedagogicalDraft(original).challenges[0].bank.questions[0].variants[0].answer,3);
    assert.throws(()=>editDraftVariant(original,id,{answer:'no-numérico'}));
    assert.throws(()=>editDraftVariant(original,id,{prompt:''}));
    assert.throws(()=>editDraftVariant(original,'desconocido',{}));
});
test('Consulta de banco admite versiones antiguas y familias nuevas',()=>{
    const published={bank:{questions:[{id:'family',variants:[{id:'a'},{id:'b'}]}]}};
    assert.equal(catalogFamilies(published)[0].variants.length,2);
    const legacy={questions:[{id:'q1',prompt:'x'}]};
    assert.deepEqual(catalogFamilies(legacy)[0].variants,[legacy.questions[0]]);
});
test('Shell administrativo: ancho independiente y control de navegación separado',async()=>{
    const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
    const [css,controller,html,admin]=await Promise.all(['css/shell.css','js/ui/shell.js','index.html','js/ui/admin.js'].map(read));
    assert.match(css,/body\.admin-active\s*\{\s*--admin-sidebar-width:\s*15\.5rem/);
    assert.match(css,/grid-template-columns:\s*var\(--admin-sidebar-width\) minmax\(0, 1fr\)/);
    assert.match(css,/body\.admin-active\.admin-sidebar-collapsed/);
    assert.match(controller,/mode==='admin' && !compact\.matches/);
    assert.match(html,/id="admin-account-code"/);
    assert.match(admin,/auth\.hasAdministrativeSession\(identity\)/);
    assert.doesNotMatch(admin,/mfaPrompt|challengeAndVerify|aal2/);
});
