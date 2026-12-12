import { el, button } from './dom.js';
import { competencies } from '../core/engine.js';
import { validatePublishedChallenge } from '../core/question-bank.js';
import { adaptPedagogicalDraft } from '../core/pedagogical-draft.js';
import { badge, disclosure, metric } from './admin-components.js';
import { editDraftVariant } from '../core/admin-draft-editor.js';

const difficulty={basica:'Básica',intermedia:'Intermedia',avanzada:'Avanzada'};
const levelNames={reconocer:'Reconocer',aplicar:'Aplicar',justificar_transferir:'Justificar y transferir'};
const read=async path=>{
    const r=await fetch(path,{cache:'no-cache'});
    if(!r.ok)throw new Error('No se pudo cargar '+path);
    return r.json();
};
export async function loadAdminCatalog() {
    const [modules,raw,pilotModules]=await Promise.all([read('data/modules.json'),read('data/challenges.json'),read('data/modules-pilot.json')]);
    return {modules,pilotModules,challenges:raw.filter(item=>item.mode==='demo'&&item.status!=='draft').map(validatePublishedChallenge)};
}
export function catalogFamilies(challenge){
    return challenge.bank?.questions??challenge.questions.map(q=>({...q,variants:[q]}));
}
function option(value,label){const node=el('option',label);node.value=value;return node;}
function filterControl(title,values){
    const label=el('label',title,'admin-filter-label');
    const select=el('select');select.append(...values.map(([value,name])=>option(value,name)));label.append(select);
    return {label,select};
}
function renderVariant(v){
    const block=el('div',undefined,'admin-variant');
    block.append(el('span','Variante '+v.id,'admin-kicker'),el('p',v.prompt,'admin-question-prompt'));
    if(v.type==='choice'){
        const list=el('ul',undefined,'admin-options-list');
        for(const o of v.options){
            const item=el('li',o.text);
            if(o.id===v.answer){item.classList.add('is-correct');item.append(el('small','Respuesta correcta'));}
            list.append(item);
        }
        block.append(list);
    }else block.append(el('p','Respuesta: '+v.answer+(v.tolerance?' ± '+v.tolerance:''),'admin-answer'));
    block.append(el('p',v.feedback,'admin-explanation'));
    return block;
}
function draftVariantForm(v,save){
    const form=el('form',undefined,'admin-form');
    form.append(el('h3','Editar variante del borrador'));
    function input(label,value,textarea=false){
        const wrap=el('label',label);const control=el(textarea?'textarea':'input');
        control.required=true;control.value=String(value??'');
        if(textarea)control.rows=3;
        wrap.append(control);form.append(wrap);return control;
    }
    const prompt=input('Enunciado',v.prompt,true);
    const feedback=input('Retroalimentación',v.feedback,true);
    const parameters=input('Parámetros (JSON)',JSON.stringify(v.parameters??{}),true);
    let options=[],answer,tolerance;
    if(v.type==='choice'){
        options=v.options.map(o=>({id:o.id,input:input('Opción '+o.id,o.text)}));
        const label=el('label','Respuesta correcta');answer=el('select');
        answer.append(...v.options.map(o=>option(o.id,o.id)));answer.value=v.answer;label.append(answer);form.append(label);
    }else{
        answer=input('Respuesta numérica',v.answer);answer.inputMode='decimal';
        tolerance=input('Tolerancia',v.tolerance??0);tolerance.inputMode='decimal';
    }
    const status=el('p','La revisión estructural no verifica la corrección matemática.','admin-muted');
    status.setAttribute('role','status');
    const submit=el('button','Guardar borrador local','primary');submit.type='submit';
    form.append(submit,status);
    form.addEventListener('submit',event=>{
        event.preventDefault();
        try{
            const number=value=>{
                const text=value.trim().replace(',','.');
                if(!text||!Number.isFinite(Number(text)))throw new Error('Introduce un número válido.');
                return Number(text);
            };
            const patch={prompt:prompt.value.trim(),feedback:feedback.value.trim(),parameters:JSON.parse(parameters.value)};
            if(v.type==='choice'){patch.options=options.map(o=>({id:o.id,text:o.input.value.trim()}));patch.answer=answer.value;}
            else{patch.answer=number(answer.value);patch.tolerance=number(tolerance.value);}
            save(patch);
        }catch(error){status.textContent=error.message;}
    });
    return form;
}
export function renderBank(content,catalog,{isCurrent}) {
    const panel=el('div',undefined,'admin-section-panel');
    const notice=el('p','Consulta las versiones de demostración. Puedes revisar un borrador piloto local sin publicarlo ni enviarlo a Supabase.','admin-section-note');
    panel.append(notice);
    let draft=null, draftSource=null;
    const importRow=el('div',undefined,'admin-file-row');
    const input=el('input');input.type='file';input.accept='.json,application/json';input.setAttribute('aria-label','Seleccionar borrador pedagógico JSON');
    const fileStatus=el('span','Sin borrador importado','admin-muted');fileStatus.setAttribute('role','status');
    const download=button('Descargar borrador editado','secondary',()=>{
        if(!draftSource)return;
        const blob=new Blob([JSON.stringify(draftSource,null,2)+'\n'],{type:'application/json'});
        const url=URL.createObjectURL(blob);const link=el('a');link.href=url;link.download='SIGMA-BORRADOR-LOCAL-v'+draftSource.version+'.json';
        document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    });
    download.hidden=true;
    importRow.append(el('strong','Revisión de borrador'),input,download,fileStatus);panel.append(importRow);
    const controls=el('div',undefined,'admin-filter-bar');
    const library=filterControl('Origen',[['demo','Demostración · disponible']]);
    const challenge=filterControl('Reto y versión',[]);
    const skill=filterControl('Competencia',[['','Todas'],...Object.entries(competencies)]);
    const diff=filterControl('Dificultad',[['','Todas'],...Object.entries(difficulty)]);
    const search=el('input');search.type='search';search.placeholder='Buscar enunciado…'; search.setAttribute('aria-label','Buscar preguntas');
    controls.append(library.label,challenge.label,skill.label,diff.label,search);
    const list=el('div',undefined,'admin-list');panel.append(controls,list);
    const pick=()=>library.select.value==='pilot'?draft?.challenges??[]:catalog.challenges;
    function updateChallenges(){
        const all=pick();
        challenge.select.replaceChildren(...all.map((c,i)=>option(String(i),c.title+' · v'+c.version)));
        render();
    }
    function render(){
        const c=pick()[Number(challenge.select.value)];
        list.replaceChildren();
        if(!c){list.append(el('p','No hay retos cargados.'));return;}
        const query=search.value.toLocaleLowerCase('es').trim();
        const families=catalogFamilies(c).filter(f=>(!skill.select.value||f.competency===skill.select.value)&&
            (!diff.select.value||f.difficulty===diff.select.value)&&
            (!query||f.variants.some(v=>v.prompt.toLocaleLowerCase('es').includes(query))));
        list.append(el('p',families.length+' familias o preguntas coincidentes · '+(c.mode==='pilot'?'borrador local':'demostración'),'admin-muted'));
        for(const f of families){
            const row=disclosure(f.variants[0].prompt,competencies[f.competency]??f.competency,[badge(difficulty[f.difficulty]??'Sin nivel'),badge(f.variants.length+' variantes')]);
            row.append(el('p',f.id+' · versión '+(f.version??c.version),'admin-muted'));
            for(const variant of f.variants){
                row.append(renderVariant(variant));
                if(c.mode==='pilot'&&draftSource&&variant.sourceQuestionId){
                    const editor=disclosure('Editar variante '+variant.id,'Solo borrador local');
                    editor.append(draftVariantForm(variant,patch=>{
                        if(!isCurrent())return;
                        const edited=editDraftVariant(draftSource,variant.sourceQuestionId,patch);
                        draftSource=edited.source;draft=edited.catalog;
                        const index=challenge.select.value;
                        challenge.select.replaceChildren(...pick().map((item,i)=>option(String(i),item.title+' · v'+item.version)));
                        challenge.select.value=index;
                        fileStatus.textContent='Borrador local v'+draftSource.version+' · cambios sin publicar. Descarga para conservar.';
                        render();
                    }));
                    row.append(editor);
                }
            }
            list.append(row);
        }
        if(!families.length)list.append(el('p','No hay coincidencias.'));
    }
    input.addEventListener('change',async()=>{
        const file=input.files[0];if(!file)return;
        try{
            if(file.size>2*1024*1024)throw new Error('El JSON supera 2 MB.');
            const source=JSON.parse(await file.text());
            const next=adaptPedagogicalDraft(source);
            if(!isCurrent())return;
            draft=next;draftSource=source;download.hidden=false;library.select.replaceChildren(option('demo','Demostración · disponible'),option('pilot','Piloto · borrador local'));
            library.select.value='pilot';fileStatus.textContent=file.name+' · validado estructuralmente, sin publicar';updateChallenges();
        }catch(error){if(isCurrent())fileStatus.textContent=error.message;}
        finally{input.value='';}
    });
    library.select.addEventListener('change',updateChallenges);
    for(const control of [challenge.select,skill.select,diff.select])control.addEventListener('change',render);
    search.addEventListener('input',render);
    content.append(panel);updateChallenges();
}
export function renderModules(content,catalog,openBank){
    const summary=el('div',undefined,'admin-metrics');
    summary.append(metric('Módulos DEMO',catalog.modules.length,'Ruta de demostración','modules'),
        metric('Módulos piloto',catalog.pilotModules.length,'Metadatos · no publicados','bank'));
    content.append(summary);
    for(const [title,modules,mode] of [['Ruta de demostración',catalog.modules,'demo'],['Ruta piloto',catalog.pilotModules,'pilot']]){
        const section=el('section',undefined,'admin-section-panel');section.append(el('h3',title));
        for(const [index,m] of modules.entries()){
            const publication=catalog.challenges.find(c=>mode==='demo'&&c.id===m.challenge);
            const row=disclosure(String(index+1).padStart(2,'0')+' · '+m.title,m.description,[badge(m.status)]);
            if(publication){
                row.append(el('p','Versión '+publication.version+' · '+catalogFamilies(publication).length+' familias'));
                for(const level of publication.levels??[])row.append(el('p','Nivel '+level.id+' · '+(levelNames[level.label]??level.label)+' · '+level.blueprint.length+' preguntas'));
                row.append(button('Consultar banco','secondary',openBank));
            }else row.append(el('p','No hay publicación de demostración disponible para este módulo. El piloto permanece sin publicar.'));
            section.append(row);
        }
        content.append(section);
    }
}
