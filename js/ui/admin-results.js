import { el, button } from './dom.js';
import { competencies } from '../core/engine.js';
import { MAX_RESULT_FILE_BYTES,parseResultCSV,mergeResultRows,summarizeImportedRows } from '../core/admin-offline-results.js';
import { adminIcon, disclosure, metric, pagination } from './admin-components.js';
import { academicReportCSV, exportSources, loadAcademicReport, reportExports } from '../core/admin-reports.js';

const display = value => value ?? '—';
const pct = row => row?.percent == null ? '—' : `${row.percent.toFixed(1)} %`;
const accuracy = row => row?.percent == null ? 'Sin respuestas evaluadas'
    : `${row.correct}/${row.evaluated} correctas · ${pct(row)}`;
const duration = ms => ms == null ? '—' : ms < 60000 ? `${Math.round(ms / 1000)} s`
    : `${Math.floor(ms / 60000)} min ${Math.floor(ms % 60000 / 1000)} s`;
const dateLabel = value => value ? new Date(value).toLocaleString('es-CO') : '—';
const kindLabels = { first:'Primer intento', retry:'Reintento', transfer:'Transferencia' };
const dimensions = { goal_setting:'Establecimiento de objetivos', time_management:'Gestión del tiempo',
    learning_evaluation:'Evaluación del aprendizaje', self_reflection:'Autorreflexión' };

async function reportCatalog(signal) {
    const read = async name => {
        const result = await fetch(`data/${name}.json`, { signal });
        if (!result.ok) throw new Error('No se pudo cargar el catálogo de versiones.');
        return result.json();
    };
    const [challenges, demo, pilot] = await Promise.all([read('challenges'), read('modules'), read('modules-pilot')]);
    return { challenges: challenges.filter(item => item.status !== 'draft'), modules: [...demo, ...pilot],
        modulesByMode: { demo, pilot } };
}

function downloadReport(csv, mode, dataset, code) {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = el('a');
    link.href = url;
    link.download = `sigma-${mode}-${code ? code.replace(/[^a-zA-Z0-9_-]/g,'_') + '-' : ''}${dataset}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function pagedList(title, rows, describe) {
    const panel = disclosure(title, `${rows.length} registros`);
    const list = el('div', undefined, 'admin-section-panel');
    let offset = 0;
    function draw() {
        list.replaceChildren(...rows.slice(offset, offset + 40).map(describe));
        if (!rows.length) list.append(el('p', 'Sin registros.'));
        if (rows.length > 40) list.append(pagination(offset, offset + 40 < rows.length,
            () => { offset -= 40; draw(); }, () => { offset += 40; draw(); }));
    }
    draw();
    panel.append(list);
    return panel;
}

// The full mode has already been authorized and loaded. Selection is a projection
// of that snapshot, not a new request or a persistent cache.
function selectedReport(report, code) {
    const participant = report.participants.find(row => row.code === code);
    if (!participant) return { ...report, participant: null, groups: report.groups.filter(row => row.code === null) };
    const own = rows => rows.filter(row => row.student_id === participant.id);
    const events = own(report.events);
    const microinteractions = own(report.microinteractions);
    return { ...report, participant, participants:[participant], attempts:own(report.attempts),
        groups:report.groups.filter(row => row.code === code), sessions:own(report.sessions), events, microinteractions,
        totals:{ ...participant, registered:1, active:Number(participant.activity),
            guides:events.filter(row => row.kind === 'guide_opened').length,
            skipped:microinteractions.filter(row => row.state === 'skipped').length } };
}

function resultCard(label, value, detail) {
    const card = el('div', undefined, 'sigma-result-metric');
    card.append(el('span',label), el('strong',String(value)), el('small',detail));
    return card;
}
function panel(title) {
    const result = el('section', undefined, 'sigma-result-panel');
    result.append(el('h3',title));
    return result;
}
function scoreRow(label, row) {
    const box = el('div',undefined,'sigma-result-score');
    const line = el('div',undefined,'sigma-result-score-label');
    line.append(el('span', label),el('strong',pct(row)));
    const bar = el('progress'); bar.max = 100; bar.value = row?.percent ?? 0;
    bar.setAttribute('aria-label', `${label}: ${accuracy(row)}`);
    if (row?.percent == null) bar.classList.add('sigma-result-no-score');
    box.append(line,bar,el('small',row?.evaluated ? `${row.correct} de ${row.evaluated} respuestas` : 'Sin respuestas evaluadas'));
    return box;
}
function labelModule(catalog,id) {
    return catalog.modules.find(item => item.id === id)?.title ?? id ?? 'Módulo sin identificar';
}
function competenciesPanel(report) {
    const box = panel('Competencias matemáticas');
    for (const [id,label] of Object.entries(competencies)) {
        box.append(scoreRow(label,report.groups.find(row => row.group === 'competency' && row.competency === id)));
    }
    return box;
}
function modulesPanel(report,catalog) {
    const box = panel('Desempeño por módulo');
    const results = report.groups.filter(row => row.group === 'module');
    const ids = [...new Set([...catalog.modulesByMode[report.mode].map(item => item.id), ...results.map(row => row.module)])];
    for (const id of ids) box.append(scoreRow(labelModule(catalog,id),results.find(row => row.module === id)));
    if (!ids.length) box.append(el('p','No hay módulos disponibles.','admin-muted'));
    return box;
}
function drawDetails(target, report, tab, catalog) {
    target.replaceChildren();
    const t = report.totals;
    if (tab === 'summary') {
        const grid = el('div',undefined,'sigma-result-panels');
        grid.append(competenciesPanel(report),modulesPanel(report,catalog));
        target.append(grid);
        const info = panel('Actividad');
        const items = el('div',undefined,'sigma-result-activity');
        for (const [label,value] of [['Primeros intentos',t.first],['Reintentos',t.retry],['Transferencias',t.transfer],
            ['Sin tipo registrado',t.unknown],['Niveles completados',t.levels],['XP registrados',t.xp]]) {
            const item = el('div'); item.append(el('span',label),el('strong',String(display(value)))); items.append(item);
        }
        info.append(items); target.append(info);
    } else if (tab === 'competencies') {
        const grid = el('div',undefined,'sigma-result-panels');
        const difficulty = panel('Dificultad');
        for (const [id,label] of [['basica','Básica'],['intermedia','Intermedia'],['avanzada','Avanzada']]) {
            difficulty.append(scoreRow(label,report.groups.find(row => row.group === 'difficulty' && row.difficulty === id)));
        }
        grid.append(competenciesPanel(report),difficulty); target.append(grid);
        target.append(pagedList('Desglose por módulo, competencia y dificultad',report.groups.filter(row => row.group==='combined'),row =>
            el('p',`${labelModule(catalog,row.module)} · ${competencies[row.competency] ?? display(row.competency)} · ${display(row.difficulty)} · ${accuracy(row)}`)));
    } else if (tab === 'autonomy') {
        const box = panel('Aprendizaje autónomo');
        for (const [id,label] of Object.entries(dimensions)) {
            const rows = report.microinteractions.filter(row => row.dimension === id);
            const line = el('div',undefined,'sigma-result-autonomy-row');
            line.append(el('strong',label),el('span',rows.length ? `${rows.filter(row => row.state==='answered').length} respondidas · ${rows.filter(row => row.state==='skipped').length} omitidas` : 'Sin registros','admin-muted'));
            box.append(line);
        }
        box.append(el('p',`${t.guides} consultas de guía · ${t.skipped} microinteracciones omitidas`,'admin-muted'));
        target.append(box,pagedList('Sesiones y declaraciones',report.sessions,row => {
            const item = disclosure(`${row.code} · ${labelModule(catalog,row.module_id)}`,dateLabel(row.started_at));
            item.append(el('p',`Duración observada: ${duration(row.elapsedMs)} · Consultas de guía: ${row.guides}`),
                el('p',`Meta: ${display(row.declared.goal)}`),
                el('p',`Minutos declarados de práctica / revisión: ${display(row.declared.practiceMinutes)} / ${display(row.declared.reviewMinutes)}`),
                el('p',`Autoevaluación: ${display(row.declared.goalAssessment)}`),
                el('p',`Reflexión: ${display(row.declared.reflection)}`));
            return item;
        }),pagedList('Microinteracciones',report.microinteractions,row => {
            const answer = row.state === 'answered' ? (row.option_ids ?? []).join(', ')
                : row.state === 'skipped' ? 'Omitida' : 'Presentada';
            return el('p',`${row.code} · ${labelModule(catalog,row.module_id)} · ${dimensions[row.dimension] ?? row.dimension} · ${answer}`);
        }));
    } else {
        const list = pagedList('Historial de intentos',[...report.attempts].reverse(),attempt => {
            const item = disclosure(labelModule(catalog,attempt.module_id),`${attempt.code ?? ''} · ${dateLabel(attempt.completed_at)} · ${kindLabels[attempt.kind] ?? 'Sin tipo'} · ${accuracy(attempt.metrics)}`);
            item.append(el('p',`Tiempo de respuesta: ${duration(attempt.metrics.timeMs)} · XP: ${display(attempt.metrics.xp)}`));
            return item;
        });
        list.open = true; target.append(list);
    }
}

export function renderAdminResults(content, { request, canExport, isCurrent }) {
    const section = el('section',undefined,'sigma-results');
    const toolbar = el('header',undefined,'sigma-result-toolbar');
    toolbar.append(el('h2','Resultados'));
    const tools = el('div',undefined,'sigma-result-tools');
    const modes = el('div',undefined,'sigma-result-switch'); modes.setAttribute('aria-label','Modo de datos');
    let mode = 'pilot', code = '', tab = 'summary', report = null, catalog, controller, busy = false, exporting = false;
    const modeButtons = [['pilot','Piloto'],['demo','Demo']].map(([id,label]) => {
        const b = button(label,'sigma-result-toggle',() => { if(mode!==id){mode=id;code='';void load();} });
        b.dataset.mode=id; modes.append(b); return b;
    });
    const refresh = button('','sigma-result-refresh',() => void load());
    refresh.append(adminIcon('refresh')); refresh.title='Actualizar resultados';refresh.setAttribute('aria-label',refresh.title);
    tools.append(modes,refresh);
    const menu = el('details',undefined,'sigma-result-export');
    const menuTitle = el('summary','Exportar','primary'); menu.append(menuTitle);
    const choices = el('div',undefined,'sigma-result-export-menu');
    const exportScope = el('p','','admin-muted'); choices.append(exportScope);
    const exportButtons = Object.entries(reportExports).map(([id,label]) => {
        const b=button(label,'sigma-result-export-item',() => {menu.open=false;void download(id);});
        choices.append(b);return b;
    });
    menu.append(choices);
    if(canExport) tools.append(menu);
    toolbar.append(tools);
    const layout = el('div',undefined,'sigma-result-layout');
    const people = el('aside',undefined,'sigma-result-people');
    const peopleHeading=el('div',undefined,'sigma-result-people-heading');
    const count=el('span','—','admin-muted');
    peopleHeading.append(el('strong','Participantes'),count);
    const list=el('div',undefined,'sigma-result-people-list');people.append(peopleHeading,list);
    const select=el('select',undefined,'sigma-result-person-select');select.setAttribute('aria-label','Participante');
    select.addEventListener('change',()=>selectPerson(select.value));
    const pane=el('div',undefined,'sigma-result-pane');
    const heading=el('div',undefined,'sigma-result-heading');
    const headingText=el('h3','Resumen general');
    const scope=el('span','','admin-muted');heading.append(headingText,scope);
    const status=el('p','','sigma-result-status');status.setAttribute('role','status');
    const output=el('div',undefined,'sigma-result-output');
    const metrics=el('div',undefined,'sigma-result-metrics');
    const tabs=el('nav',undefined,'sigma-result-tabs');tabs.setAttribute('aria-label','Detalle de resultados');
    const detail=el('div',undefined,'sigma-result-detail');
    const tabButtons=[['summary','Resumen'],['competencies','Competencias'],['autonomy','Autonomía'],['attempts','Intentos']].map(([id,label])=>{
        const b=button(label,'sigma-result-tab',()=>{tab=id;draw();});b.dataset.tab=id;tabs.append(b);return b;
    });
    output.append(metrics,tabs,detail);
    const local=disclosure('Importar CSV local','Opcional');
    local.classList.add('sigma-result-local');renderLocalResults(local,{isCurrent});
    pane.append(heading,status,output,local);
    layout.append(people,select,pane);section.append(toolbar,layout);
    content.replaceChildren(section);

    const cancel=()=>controller?.abort();
    function controls() {
        for(const b of modeButtons) b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
        refresh.disabled=busy;
        menuTitle.setAttribute('aria-disabled',String(!report||busy));
        for(const b of exportButtons) b.disabled=!report||busy;
        exportScope.textContent=code||'Todos los participantes';
        select.disabled=!report;
        for(const b of tabButtons)b.setAttribute('aria-pressed',String(b.dataset.tab===tab));
        scope.textContent=mode==='pilot'?'Piloto':'Demostración';
    }
    menuTitle.addEventListener('click',event=>{if(!report||busy)event.preventDefault();});
    function drawPeople() {
        list.replaceChildren();select.replaceChildren();count.textContent=report?String(report.participants.length):'—';
        const entries=[{code:'',label:'Resumen general'},...(report?.participants??[]).slice().sort((a,b)=>a.code.localeCompare(b.code))
            .map(row=>({code:row.code,label:row.code,activity:row.activity}))];
        for(const row of entries){
            const b=button('','sigma-result-person',()=>selectPerson(row.code));
            b.setAttribute('aria-pressed',String(row.code===code));
            const icon=el('span',undefined,'sigma-result-avatar');icon.append(adminIcon(row.code?'roles':'users'));
            const name=el('span',undefined,'sigma-result-person-name');name.append(el('strong',row.label));
            if(row.code)name.append(el('small',row.activity?'Con actividad':'Sin actividad'));
            b.append(icon,name,adminIcon('arrow'));list.append(b);
            const option=el('option',row.label);option.value=row.code;select.append(option);
        }
        select.value=code;
    }
    function draw() {
        controls();headingText.textContent=code||'Resumen general';
        output.hidden=!report;
        if(!report){metrics.replaceChildren();detail.replaceChildren();return;}
        const view=selectedReport(report,code), t=view.totals;
        metrics.replaceChildren(
            resultCard(code?'Módulos completados':'Participantes',code?display(t.modules):t.registered,code?`${display(t.levels)} niveles completados`:`${t.active} con actividad`),
            resultCard('Aciertos',pct(t),t.evaluated?`${t.correct} de ${t.evaluated} respuestas`:'Sin respuestas evaluadas'),
            resultCard('Intentos',t.attempts,`${t.first} primeros · ${t.retry} reintentos`),
            resultCard('Tiempo de respuesta',duration(t.timeMs),`${t.timeObservations} registros`));
        if(!report.participants.length){
            detail.replaceChildren(el('p',`No hay participantes registrados en el modo ${mode==='pilot'?'piloto':'demostración'}.`,'sigma-result-empty'));
        } else drawDetails(detail,view,tab,catalog);
    }
    function selectPerson(value) {
        if(!report || value===code || (value && !report.participants.some(row=>row.code===value)))return;
        if(exporting){cancel();busy=exporting=false;status.textContent='';}
        code=value;menu.open=false;drawPeople();draw();
    }
    async function load() {
        cancel();const pending=new AbortController();controller=pending;
        const active=()=>isCurrent()&&!pending.signal.aborted;
        busy=true;exporting=false;report=null;menu.open=false;status.textContent='Cargando resultados…';
        drawPeople();draw();
        try{
            catalog??=await reportCatalog(pending.signal);
            if(!active())return;
            const next=await loadAcademicReport(request,{mode},catalog,{signal:pending.signal});
            if(!active())return;
            report=next;
            if(code&&!report.participants.some(row=>row.code===code))code='';
            status.textContent='';
        }catch(error){if(active())status.textContent=navigator.onLine===false?'Sin conexión. Actualiza al reconectar.':error.message;}
        finally{if(active()){busy=false;drawPeople();draw();}}
    }
    async function download(dataset) {
        if(!canExport||!report||busy)return;
        cancel();const pending=new AbortController();controller=pending;
        const active=()=>isCurrent()&&!pending.signal.aborted;
        const selection={mode,code};
        busy=exporting=true;controls();status.textContent='Preparando CSV…';
        try{
            const data=await loadAcademicReport(request,selection,catalog,{signal:pending.signal,exporting:true,sources:exportSources[dataset]});
            if(!active())return;
            downloadReport(academicReportCSV(data,dataset),selection.mode,dataset,selection.code);
            status.textContent='CSV descargado.';
        }catch(error){if(active()){report=null;status.textContent=navigator.onLine===false?'Sin conexión.':error.message;drawPeople();}}
        finally{if(active()){busy=exporting=false;draw();}}
    }
    void load();
    return ()=>{cancel();report=null;};
}
export function renderLocalResults(content,{isCurrent}){
    let rows=[];
    const section=el('section',undefined,'admin-section-panel');
    section.append(el('p','Vista de análisis de archivos CSV exportados individualmente desde SIGMA. No consulta resultados de otros usuarios en Supabase ni envía archivos. Los datos desaparecen al salir de esta vista.','admin-section-note'));
    const input=el('input');input.type='file';input.multiple=true;input.accept='.csv,text/csv';input.setAttribute('aria-label','Importar CSV individuales de SIGMA');
    const status=el('p','Sin archivos importados.','admin-muted');status.setAttribute('role','status');
    const actions=el('div',undefined,'admin-file-row');
    const reset=button('Limpiar archivos','secondary',()=>{rows=[];status.textContent='Sin archivos importados.';updateFilters();render();});
    actions.append(input,reset);section.append(actions,status);
    function select(label,values=[]){
        const wrap=el('label',label,'admin-filter-label');const control=el('select');
        setOptions(control,values);wrap.append(control);return {wrap,control};
    }
    function setOptions(control,values){
        const opts=values.map(([value,name])=>{const o=el('option',name);o.value=value;return o;});
        control.replaceChildren(...opts);
    }
    const mode=select('Modo',[['pilot','Piloto'],['demo','Demostración']]);
    const student=select('Participante');const module=select('Módulo');
    const filters=el('div',undefined,'admin-filter-bar');filters.append(mode.wrap,student.wrap,module.wrap);section.append(filters);
    const result=el('div');section.append(result);content.append(section);
    function updateFilters(){
        const scoped=rows.filter(r=>r.mode===mode.control.value);
        setOptions(student.control,[['','Todos'],...[...new Set(scoped.map(r=>r.student))].sort().map(v=>[v,v])]);
        setOptions(module.control,[['','Todos'],...[...new Set(scoped.map(r=>r.module))].sort().map(v=>[v,v])]);
    }
    function render(){
        result.replaceChildren();
        const data=summarizeImportedRows(rows,{mode:mode.control.value,student:student.control.value,module:module.control.value});
        if(!data.total){result.append(el('p','No hay respuestas importadas para este modo y filtro.'));return;}
        const grid=el('div',undefined,'admin-metrics');
        grid.append(metric('Participantes',data.participants,'En los archivos seleccionados','users'),
            metric('Intentos',data.attempts,'UUID distintos','modules'),
            metric('Respuestas',data.total,'Incluye repeticiones','bank'),
            metric('Aciertos',Math.round(data.correct/data.total*100)+'%',data.correct+' de '+data.total,'results'));
        result.append(grid,el('h3','Competencias'));
        for(const c of data.byCompetency){
            const item=el('div',undefined,'admin-competency-row');
            const label=el('span',competencies[c.id]);
            const progress=el('progress');progress.max=100;progress.value=c.total?100*c.correct/c.total:0;progress.setAttribute('aria-label',competencies[c.id]);
            item.append(label,progress,el('small',c.total?c.correct+' / '+c.total:'Sin respuestas'));result.append(item);
        }
        result.append(el('p','Resumen descriptivo de archivos importados; sin inferencias de impacto ni verificación de integridad remota.','admin-muted'));
    }
    input.addEventListener('change',async()=>{
        const files=[...input.files];if(!files.length)return;
        input.disabled=true;reset.disabled=true;
        try{
            if(files.length>20||files.some(file=>file.size>MAX_RESULT_FILE_BYTES))throw new Error('Selecciona hasta 20 archivos de máximo 2 MB cada uno.');
            const incoming=[];
            for(const file of files)incoming.push(...parseResultCSV(await file.text()));
            if(!isCurrent())return;
            rows=mergeResultRows(rows,incoming);
            status.textContent=rows.length+' respuestas únicas importadas. Las coincidencias exactas se cuentan una sola vez.';
            updateFilters();render();
        }catch(error){if(isCurrent())status.textContent=error.message;}
        finally{input.value='';input.disabled=false;reset.disabled=false;}
    });
    mode.control.addEventListener('change',()=>{updateFilters();render();});
    student.control.addEventListener('change',render);module.control.addEventListener('change',render);
    updateFilters();render();
}
