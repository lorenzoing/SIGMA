import { $, el } from './dom.js';
const paths={
target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
gauge:'<path d="M4 17a9 9 0 1 1 16 0M12 13l4-5"/><circle cx="12" cy="13" r="1"/>',
brain:'<path d="M12 5a3 3 0 0 0-5-2 4 4 0 0 0-3 6 4 4 0 0 0 1 7 4 4 0 0 0 7 3V5Zm0 0a3 3 0 0 1 5-2 4 4 0 0 1 3 6 4 4 0 0 1-1 7 4 4 0 0 1-7 3"/><path d="M7 9c2 0 3 1 3 3M17 9c-2 0-3 1-3 3"/>',
book:'<path d="M12 6v15M12 6C8 3 5 3 3 4v15c4-1 7 0 9 2 2-2 5-3 9-2V4c-2-1-5-1-9 2Z"/>',
calc:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M9 12h1m4 0h1m-6 4h1m4 0h1"/>',
talk:'<path d="M21 11a8 8 0 0 1-8 8H5l-3 2 2-5a8 8 0 1 1 17-5Z"/><path d="M8 10h8m-8 4h5"/>',
low:'<rect x="3" y="7" width="17" height="10" rx="2"/><path d="M22 10v4M6 10v4"/>',
mid:'<rect x="3" y="7" width="17" height="10" rx="2"/><path d="M22 10v4M6 10v4m4-4v4"/>',
high:'<rect x="3" y="7" width="17" height="10" rx="2"/><path d="M22 10v4M6 10v4m4-4v4m4-4v4"/>',
list:'<path d="m3 6 2 2 3-4m3 3h10M3 13l2 2 3-4m3 3h10M3 20l2 2 3-4m3 3h10"/>',
refresh:'<path d="M20 7v5h-5M4 17v-5h5M5 10a8 8 0 0 1 14-4l1 2M4 16l1 2a8 8 0 0 0 14-4"/>',
check:'<path d="m5 12 4 4L19 6"/>',arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
moon:'<path d="M20 15A9 9 0 0 1 9 4 9 9 0 1 0 20 15Z"/>'
};
function icon(id){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[id]??paths.target)+'</svg>';}
const headings={
    goal_setting:['Antes del nivel 1','target','Comenzar nivel 1'],
    time_management:['Transición al nivel 2','clock','Continuar al nivel 2'],
    learning_evaluation:['Transición al nivel 3','gauge','Continuar al nivel 3'],
    self_reflection:['Cierre del módulo','brain','Finalizar módulo'],
};
let revision=0;
export function clearMicrointeraction() {
    revision++;
    $('micro-options').replaceChildren();
    $('micro-question').textContent='';
    $('micro-context').textContent='';
    $('micro-error').textContent='';
    $('micro-next').onclick=null;
    $('micro-skip').onclick=null;
}
export function showMicrointeraction(presentation, resolve) {
    const current=++revision;
    const {record,definition}=presentation;
    const [moment,symbol,next]=headings[record.dimension];
    const choices=new Set();
    const multiple=definition?.format==='strategy_selection' && definition.visual.multiple!==false;
    const options=$('micro-options'), submit=$('micro-next'), skip=$('micro-skip');
    const steps=$('micro-steps');
    steps.replaceChildren(...Array.from({length:4},(_,i)=>el('span',undefined,i+1===record.order?'current':i+1<record.order?'past':'')));
    steps.setAttribute('aria-label',`Etapa ${record.order} de 4`);
    $('micro-moment').textContent=moment;
    $('micro-symbol').innerHTML=icon(symbol);
    $('micro-question').textContent=definition?.prompt??'Esta pregunta ya no está disponible.';
    $('micro-context').textContent=definition?.visual.context??'Puedes omitir y continuar.';
    $('micro-error').textContent='';
    $('micro-scroll').scrollTop=0;
    options.dataset.layout=definition?.visual.layout??'list';
    options.replaceChildren();
    submit.textContent=next;
    submit.disabled=true;skip.disabled=false;
    for(const [index,option] of (definition?.options??[]).entries()){
        const b=el('button',undefined,'micro-option');b.type='button';b.dataset.optionId=option.id;
        b.setAttribute('aria-pressed','false');
        if(options.dataset.layout!=='minutes'){
            const glyph=el('span',undefined,'micro-glyph');
            glyph.innerHTML=icon(option.icon??(definition.format==='perceived_autonomy'?['low','mid','high'][index]:'target'));b.append(glyph);
        }
        const mark=el('span',undefined,'micro-check');mark.innerHTML=icon('check');
        b.append(el('span',option.label,'micro-label'),mark);
        b.onclick=()=>{
            if(multiple){if(choices.has(option.id))choices.delete(option.id);else choices.add(option.id);}
            else {choices.clear();choices.add(option.id);}
            for(const child of options.children)child.setAttribute('aria-pressed',String(choices.has(child.dataset.optionId)));
            submit.disabled=!choices.size;
        };
        options.append(b);
    }
    async function finish(ids){
        submit.disabled=true;skip.disabled=true;
        for(const child of options.children)child.disabled=true;
        try {await resolve(ids);}
        catch {
            if(revision!==current)return;
            $('micro-error').textContent='No se pudo guardar. Puedes volver a intentar.';
            submit.disabled=!choices.size;skip.disabled=false;
            for(const child of options.children)child.disabled=false;
        }
    }
    submit.onclick=()=>{if(choices.size)void finish([...choices]);};
    skip.onclick=()=>void finish(null);
    $('micro-question').focus({preventScroll:true});
}
