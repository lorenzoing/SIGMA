import {$,el,button} from './ui/dom.js';
import {evaluate,summarize,competencies} from './core/engine.js';
import {questionEvidence} from './core/question-bank.js';
import {ATTEMPT_KIND_LABELS,createPresentationHistory,planAttempt} from './core/attempt-plan.js';
import {loadChallengeCatalog} from './core/challenge-catalog.js';
import {openDB,saveAttempt,getAttempts} from './core/storage.js';
import {downloadCSV} from './core/csv.js';
import {createAttemptSync} from './core/sync.js';
import {showLearningRoute,showLearningProgress} from './ui/learning.js';
import {moduleAvailable} from './core/route-access.js';
import {showShellMode,showShellView} from './ui/shell.js';
import {preferences} from './core/preferences.js';
import {renderChallengeVisual} from './ui/challenge-visuals.js';
import {showChallengeGuide} from './ui/challenge-guide.js';
import {mountThemes} from './ui/themes.js';
import {createLearningSessions} from './core/learning-sessions.js';
import {createMicrointeractionCatalog} from './core/microinteraction-catalog.js';
import {createMicrointeractions} from './core/microinteractions.js';
import {levelBoundaries,newWalkthrough,createWalkthroughStorage} from './core/module-walkthrough.js';
import {showMicrointeraction,clearMicrointeraction} from './ui/microinteraction.js';
import {mountLearningJournal} from './ui/learning-journal.js';
import {attachAutonomyActivity} from './core/autonomy-activity.js';
mountThemes(preferences);
let student=null,db=null,modules=[],challenges=[],attempts=[],run=null,busy=false;
const presentationHistory=createPresentationHistory();
const loginForm=$('login-form');
const loginInput=$('code');
const passwordInput=$('password');
const passwordToggle=$('toggle-password');
const loginButton=loginForm.querySelector('button[type="submit"]');

function showPassword(visible) {
    passwordInput.type=visible ? 'text' : 'password';
    passwordToggle.setAttribute('aria-pressed',String(visible));
    passwordToggle.textContent=visible ? 'Ocultar contraseña' : 'Mostrar contraseña';
}
passwordToggle.addEventListener('click',()=>showPassword(passwordInput.type==='password'));
let auth, supabase, sessionUserId, attemptSync;
let identity=null, adminPanel=null;
let learningSessions=null, autonomyView=null, autonomyActivity=Promise.resolve();
let microinteractions=null, microCatalog=null, walkthroughStorage=null;
function keepActivity(promise) { if(promise) autonomyActivity=Promise.all([autonomyActivity,promise]); }
let sessionRevision=0;
async function loadJSON(path){const r=await fetch(path);if(!r.ok)throw new Error(`No se pudo cargar ${path}`);return r.json();}
function error(message){$('global-error').textContent=message;}
function view(name){
    showShellView(name);
    error('');
}
function renderRoute() {
    showLearningRoute({ modules, attempts, summary:summarize(attempts), mode:student.mode, start, challenges });
    view('route');
}
function renderProgress() {
    showLearningProgress(summarize(attempts));
    view('progress');
}
function abandon(){
    if(busy)return false;
    if(run&&!run.saved&&!window.confirm(run.walkthrough
        ? '¿Volver a la ruta? Se conserva el último punto de transición guardado; las respuestas posteriores pueden perderse.'
        : '¿Salir del reto? Las respuestas de este intento incompleto no se guardarán.'))return false;
    clearMicrointeraction();run=null;return true;
}
function noticeMicro(){ $('app-message-status').textContent='No se pudo registrar una pausa de aprendizaje. Puedes continuar con el reto.'; }
async function checkpoint(activeRun,levelId,moment,continuation){
    if(run!==activeRun)return;
    if(!activeRun.walkthrough||!microinteractions){continuation();return;}
    const service=microinteractions;
    let presentation;
    try {
        const params={moduleId:activeRun.challenge.moduleId,levelId,moment,walkthroughKind:'first'};
        presentation=await service.recover(params);
        if(presentation && (presentation.record.levelId!==levelId||presentation.record.moment!==moment)) presentation=null;
        if(!presentation) presentation=await service.trigger(params);
        if(!presentation){
            const recovered=await service.recover(params);
            if(recovered?.record.levelId===levelId&&recovered.record.moment===moment)presentation=recovered;
        }
    }catch{if(run===activeRun)noticeMicro();}
    if(run!==activeRun||service!==microinteractions)return;
    if(!presentation){continuation();return;}
    view('microinteraction');
    showMicrointeraction(presentation,async ids=>{
        if(run!==activeRun||service!==microinteractions)return;
        busy=true;
        try{
            if(ids===null)await service.skip(presentation.record.id);
            else await service.answer(presentation.record.id,ids);
            if(run===activeRun&&service===microinteractions)continuation();
        }finally{busy=false;}
    });
}
async function saveBoundary(activeRun,phase){
    if(!activeRun.walkthrough)return;
    try{await walkthroughStorage.save(activeRun,phase);}
    catch{if(run===activeRun)noticeMicro();}
}
function showMath(activeRun){
    if(run!==activeRun)return;
    view('challenge');
    showChallengeGuide(activeRun.challenge.id,activeRun.challenge.guide);
    renderQuestion();
    $('challenge-title').setAttribute('tabindex','-1');
    $('challenge-title').focus();
}
function showResult(activeRun,saved){
    if(run!==activeRun)return;
    view('challenge');
    const correct=saved.responses.filter(response=>response.correct).length;
    const result=el('div',undefined,'challenge-result');
    result.append(el('span',ATTEMPT_KIND_LABELS[activeRun.kind],'eyebrow'),
        el('h2','¡Buen trabajo!'),el('p',`${correct} de ${saved.responses.length} aciertos · +${correct*10} XP`,'score'),
        el('p','Tu intento quedó guardado. Puedes volver a la ruta con la flecha superior.'));
    $('challenge-body').replaceChildren(result);$('challenge-footer').hidden=true;$('back').focus();
}
function attachLegacy(activeRun){
    const service=learningSessions;
    activeRun.autonomy=attachAutonomyActivity(service,activeRun,()=>{
        if(service===learningSessions) $('app-message-status').textContent='No se pudo registrar una interacción del plan.';
    });
    keepActivity(activeRun.autonomy?.settled());
}
async function finalCheckpoint(activeRun,saved){
    await checkpoint(activeRun,3,'after',()=>{
        if(run!==activeRun)return;
        showResult(activeRun,saved);
        void walkthroughStorage?.clear(activeRun.challenge.moduleId).catch(noticeMicro);
    });
}
async function start(id){
    if(busy||!student)return;
    if(!auth.hasPermission(identity,'attempts.create','own')){error('Tu cuenta no tiene permiso para iniciar intentos.');return;}
    const publication=challenges.find(c=>c.id===id&&c.mode===student.mode);
    if(!publication || !moduleAvailable(modules.find(m=>m.id===publication.moduleId),modules,attempts,student.mode,challenges)){error('Reto no disponible.');return;}
    const owner=student,storage=walkthroughStorage;
    busy=true;
    try{
        const boundaries=levelBoundaries(publication);
        if(boundaries && (!microCatalog?.forModule(student.mode,publication.moduleId).length || !microinteractions)) {
            error('No se pudo cargar el contenido de aprendizaje. Recarga e intenta nuevamente.');return;
        }
        let recovered=null;
        if(boundaries&&storage)try{recovered=await storage.load(publication);}catch{noticeMicro();}
        if(student!==owner)return;
        const completed=attempts.find(a=>a.id===recovered?.id);
        if(completed){
            run={...recovered,saved:true,walkthrough:true,boundaries};
            await finalCheckpoint(run,completed);return;
        }
        const allowed=newWalkthrough(publication,microCatalog,attempts);
        if(recovered&&allowed){
            run={...recovered,walkthrough:true,boundaries,saved:false};
            attachLegacy(run);
            const phase=recovered.phase, activeRun=run;
            if(phase.kind==='before')await checkpoint(activeRun,1,'before',()=>showMath(activeRun));
            else if(phase.kind==='after')await checkpoint(activeRun,phase.levelId,'after',()=>showMath(activeRun));
            else showMath(activeRun);
            return;
        }
        const {challenge:c,kind}=planAttempt(publication,{attempts,presented:presentationHistory.read(student,id)});
        run={challenge:c,kind,index:0,responses:[],startedAt:new Date().toISOString(),id:crypto.randomUUID(),saved:false,walkthrough:allowed,boundaries};
        const activeRun=run;
        attachLegacy(activeRun);
        if(allowed){
            await saveBoundary(activeRun,{kind:'before',levelId:1});
            await checkpoint(activeRun,1,'before',()=>showMath(activeRun));
        }else showMath(activeRun);
    }catch{if(student===owner)error('No se pudo abrir el reto. Intenta nuevamente.');}
    finally{busy=false;}
}
async function advanceQuestion(next){
    if(busy||!run||run.saved)return;
    const activeRun=run;
    const boundary=activeRun.walkthrough&&activeRun.boundaries.find(item=>item.end===activeRun.index+1);
    activeRun.index++;
    if(!boundary){renderQuestion();$('challenge-scroll').scrollTop=0;$('challenge-title').focus();return;}
    busy=true;next.disabled=true;
    try{
        await saveBoundary(activeRun,{kind:'after',levelId:boundary.levelId});
        await checkpoint(activeRun,boundary.levelId,'after',()=>showMath(activeRun));
    }finally{busy=false;}
}
$('toggle-challenge-guide').addEventListener('click',()=> {
    if(run && !run.saved && $('toggle-challenge-guide').getAttribute('aria-expanded')==='true') {
        keepActivity(run.autonomy?.guideOpened());
    }
});
function renderQuestion(){
    const c=run.challenge,q=c.questions[run.index], total=c.questions.length, current=run.index+1;
    const level=run.boundaries?.find(boundary=>run.index<boundary.end);
    $('challenge-tag').textContent=(level?'Nivel '+level.levelId+' de 3 · ':'')+competencies[q.competency];
    $('challenge-title').textContent=c.title;
    $('challenge-counter').textContent=`${String(current).padStart(2,'0')} / ${String(total).padStart(2,'0')}`;
    $('challenge-track').setAttribute('aria-valuemax',String(total));
    $('challenge-track').setAttribute('aria-valuenow',String(current-1));
    $('challenge-fill').style.width=`${(current-1)/total*100}%`;
    $('challenge-footer').hidden=false;
    $('challenge-footer-content').replaceChildren();
    const root=$('challenge-body');
    root.replaceChildren();
    const form=el('form');
    form.id='question-form';
    const prompt=el('p',q.prompt,'question');
    prompt.id='question-text';
    form.append(prompt);
    const visual=renderChallengeVisual(c,q);
    if(visual)form.append(visual);
    if(q.type==='choice'){
        const opts=el('div',undefined,'options');
        opts.setAttribute('role','group');
        opts.setAttribute('aria-labelledby','question-text');
        for(const [index,o] of q.options.entries()){
            const label=el('label',undefined,'option');
            const input=el('input');
            input.type='radio';input.name='answer';input.value=o.id;
            label.append(input,el('span',String.fromCharCode(65+index),'option-letter'),el('span',o.text));opts.append(label);
        }
        form.append(opts);
    } else {
        const answer=el('input');
        answer.name='answer';answer.inputMode='decimal';answer.autocomplete='off';
        answer.placeholder='Escribe un número';answer.setAttribute('aria-labelledby','question-text');
        form.append(answer);
    }
    const validation=el('p',undefined,'error');
    validation.setAttribute('role','alert');
    form.append(validation);
    root.append(form);
    const actions=el('div',undefined,'challenge-actions');
    const check=el('button','Comprobar','primary');
    check.type='submit';check.setAttribute('form','question-form');
    check.disabled=true;
    form.addEventListener('input',()=>{if(!answered)check.disabled=!evaluate(q,new FormData(form).get('answer')).valid;});
    const instruction=el('p','Selecciona o escribe tu respuesta.','challenge-instruction');
    actions.append(instruction,check);
    $('challenge-footer-content').replaceChildren(actions);
    presentationHistory.remember(student,c,q);
    const shown=performance.now();
    let answered=false;
    form.addEventListener('submit',event=>{
        event.preventDefault();
        if(answered)return;
        const result=evaluate(q,new FormData(form).get('answer'));
        if(!result.valid){validation.textContent='Selecciona una opción o escribe un número válido.';validation.scrollIntoView({block:'nearest'});return;}
        answered=true;validation.textContent='';
        for(const input of form.querySelectorAll('input,button'))input.disabled=true;
        check.disabled=true;
        run.responses.push({...questionEvidence(q,c.version),attemptKind:run.kind,value:result.value,correct:result.correct,responseMs:Math.round(performance.now()-shown)});
        const feedback=el('div',undefined,'feedback'+(result.correct?'':' incorrect'));
        feedback.setAttribute('role','status');
        feedback.append(el('strong',result.correct?'¡Respuesta correcta!':'Revisa este razonamiento'),el('p',q.feedback));
        $('challenge-track').setAttribute('aria-valuenow',String(current));
        $('challenge-fill').style.width=`${current/total*100}%`;
        for(const input of form.querySelectorAll('input[type=radio]')){
            if(input.value===q.answer)input.parentElement.classList.add('answer-correct');
            else if(input.checked)input.parentElement.classList.add('answer-incorrect');
        }
        const next=button(run.index===total-1?'Finalizar y guardar':'Continuar','primary',()=>{
            if(run.index<total-1) void advanceQuestion(next);
            else finish(next);
        });
        $('challenge-footer-content').replaceChildren(feedback,next);
        next.focus();

    });
    $('challenge-scroll').scrollTop=0;
}
async function finish(next) {
    if (busy || !run || run.saved || !auth.hasPermission(identity,'attempts.create','own')) return;
    const activeRun=run;
    busy=true;
    next.disabled=true;
    error('');
    activeRun.completedAt ??= new Date().toISOString();
    const attempt={
        id:activeRun.id, studentId:student.id, studentCode:student.code, mode:student.mode,
        moduleId:activeRun.challenge.moduleId, challengeId:activeRun.challenge.id,
        challengeVersion:activeRun.challenge.version, startedAt:activeRun.startedAt,
        completedAt:activeRun.completedAt, responses:activeRun.responses,
    };
    try {
        const saved=await saveAttempt(db, attempt);
        if (run!==activeRun) return;
        activeRun.saved=true;
        if (!attempts.some(existing=>existing.id===saved.id)) attempts.push(saved);
        keepActivity(activeRun.autonomy?.completed());
        void attemptSync.refresh();
        if(activeRun.walkthrough){
            await saveBoundary(activeRun,{kind:'final',levelId:3});
            await finalCheckpoint(activeRun,saved);
        }else showResult(activeRun,saved);
    } catch {
        if (run!==activeRun) return;
        error('No se pudo guardar. Conserva esta pantalla y vuelve a intentar.');
        next.disabled=false;
    } finally {
        busy=false;
    }
}

const syncMessages={
    syncing:'Sincronizando resultados…',
    offline:'Sin conexión · respaldo local',
    pending:'Resultados pendientes de sincronizar',
    synced:'Resultados sincronizados',
    error:'No se pudo sincronizar · respaldo local',
};

function updateSync({ status, attempts: snapshot }) {
    if(status==='synced') void learningSessions?.sync();
    const state=navigator.onLine===false ? 'offline' : status;
    const indicator=$('sync-status');
    indicator.dataset.state=state;
    indicator.title=syncMessages[state] ?? syncMessages.pending;
    indicator.setAttribute('aria-label',indicator.title);
    $('sync-status-label').textContent=indicator.title;
    const messageStatus=$('app-message-status');
    if (messageStatus) messageStatus.textContent=syncMessages[state] ?? syncMessages.pending;
    if (!snapshot) return;
    const byId=new Map(attempts.map(attempt=>[attempt.id,attempt]));
    let progressChanged=false;
    for (const attempt of snapshot) {
        const current=byId.get(attempt.id);
        if (!current || current.challengeId!==attempt.challengeId ||
            JSON.stringify(current.responses)!==JSON.stringify(attempt.responses)) progressChanged=true;
        byId.set(attempt.id, attempt);
    }
    attempts=[...byId.values()].sort((a,b)=>a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id));
    if (!progressChanged) return;
    if (!$('progress-view').hidden) showLearningProgress(summarize(attempts));
    if (!$('route-view').hidden || !$('progress-view').hidden)
        showLearningRoute({ modules, attempts, summary:summarize(attempts), mode:student.mode, start, challenges });
}

function setAccessLoading(message) {
    busy=Boolean(message);
    loginInput.disabled=busy || !auth;
    passwordInput.disabled=busy || !auth;
    passwordToggle.disabled=busy || !auth;
    loginButton.disabled=busy || !auth;
    $('login-status').textContent=message;
}

function clearStudent() {
    clearMicrointeraction();
    microinteractions?.close();microinteractions=null;microCatalog=null;
    walkthroughStorage?.close();walkthroughStorage=null;
    autonomyView?.close();
    autonomyView=null;
    learningSessions?.close();
    learningSessions=null;
    autonomyActivity=Promise.resolve();
    presentationHistory.clearMemory();
    attemptSync?.stop();
    attemptSync=null;
    db?.close();
    db=null;
    student=null;
    attempts=[];
    run=null;
    for (const id of ['stats','module-list','challenge-body','progress-body','user-label']) $(id).replaceChildren();
    $('sync-status').hidden=true;
    showShellMode('login');
    $('header-actions').hidden=true;
    loginForm.reset();
    showPassword(false);
}

function clearAccount() {
    identity=null;
    preferences.clear();
    $('password-change').hidden=true;
    $('new-password').required=false;
    adminPanel?.clear();
    $('account-home').hidden=true;
    $('account-tools').hidden=true;
    $('open-administration').hidden=true;
    $('account-menu').open=false;
    clearStudent();
}

async function openAccount(profile) {
    const revision=sessionRevision;
    if (identity?.id !== profile.id || profile.password_change_required) preferences.clear();
    identity=profile;
    const valid=()=>revision===sessionRevision && identity===profile;
    if (profile.password_change_required) {
        $('password-change').hidden=false;
        $('new-password').required=true;
        $('user-label').textContent=profile.code;
        $('header-actions').hidden=false;
        $('account-tools').hidden=false;
        $('open-account-security').hidden=true;
        loginInput.value=profile.code;
        return;
    }
    if (profile.academic?.active && auth.hasPermission(profile,'progress.read','own')) await openStudent(profile.academic);
    if (!valid()) return;
    void preferences.activate(supabase, profile.id);
    $('user-label').textContent=profile.code;
    $('login').hidden=true;
    $('header-actions').hidden=false;
    $('account-tools').hidden=false;
    $('open-account-security').hidden=false;
    const { mountAdmin }=await import('./ui/admin.js');
    if (!valid()) return;
    adminPanel ??= mountAdmin({ auth, beforeOpen:()=>{
        if (!$('app').hidden && !abandon()) return false;
        showShellMode('admin');
        return true;
    }, openStudent:()=>{
        if (!student) return;
        renderRoute();
        $('route-view').querySelector('.route-node')?.focus();
    } });
    adminPanel.setIdentity(profile, Boolean(student));
    if (!student) adminPanel.open();
}

async function refreshAccount() {
    const current=identity;
    let updated;
    try { updated=await auth.restoreSession(); }
    catch (failure) {
        if (identity===current && failure.inactiveProfile) {
            clearAccount();
            $('login-error').textContent=failure.message;
            await auth.signOut().catch(()=>{});
            return;
        }
        throw failure;
    }
    if (identity!==current) return;
    if (!updated || updated.id!==current?.id) {
        clearAccount();
        return;
    }
    if (Boolean(current.password_change_required) !== Boolean(updated.password_change_required) ||
        (student && (!updated.academic?.active || !auth.hasPermission(updated,'progress.read','own')))) {
        clearAccount();
        await openAccount(updated);
        return;
    }
    identity=updated;
    void preferences.sync();
    adminPanel?.setIdentity(updated,Boolean(student));
}

async function openStudent(profile) {
    const revision=sessionRevision;
    const sessionChanged=()=>revision!==sessionRevision ||
        (sessionUserId!==undefined && sessionUserId!==profile.id);
    if (sessionChanged()) throw new auth.AccessError('La sesión cambió. Vuelve a ingresar.');

    const catalog=await loadChallengeCatalog(profile.mode,async mode=>{
        const [modules,challenges,microinteractions]=await Promise.all([
            loadJSON(mode==='pilot'?'data/modules-pilot.json':'data/modules.json'),loadJSON('data/challenges.json'),
            loadJSON('data/microinteractions.json'),
        ]);
        return {modules,challenges,microinteractions};
    });
    const microSource=catalog.microinteractions;
    if(sessionChanged())throw new auth.AccessError('La sesión cambió. Vuelve a ingresar.');
    const nextDB=await openDB(profile.mode, profile.id);
    try {
        const nextAttempts=await getAttempts(nextDB, profile);
        if (sessionChanged()) throw new auth.AccessError('La sesión cambió. Vuelve a ingresar.');
        db=nextDB;
        modules=catalog.modules;
        challenges=catalog.challenges;
        attempts=nextAttempts;
        student=profile;
        learningSessions=createLearningSessions({ client:supabase, student:profile });
        try{
            if(microSource) microCatalog=createMicrointeractionCatalog(microSource);
            if(!microCatalog) throw new Error('Catálogo no disponible.');
            if(sessionChanged())throw new auth.AccessError('La sesión cambió. Vuelve a ingresar.');
            microinteractions=createMicrointeractions({client:supabase,student:profile,catalog:microCatalog});
            walkthroughStorage=createWalkthroughStorage(profile);
            void microinteractions.sync();
        }catch{if(sessionChanged())throw new auth.AccessError('La sesión cambió. Vuelve a ingresar.');}
        autonomyView=mountLearningJournal({service:microinteractions,legacy:learningSessions,modules});
        updateSync({status:'pending'});
        $('sync-status').hidden=false;
        $('user-label').textContent=profile.code;
        renderRoute();
        $('login').hidden=true;
        $('app').hidden=false;
        $('header-actions').hidden=false;
        $('main').focus();
        attemptSync=createAttemptSync({ client:supabase, db, student:profile, onUpdate:updateSync });
        void attemptSync.refresh();
    } catch (err) {
        if (db===nextDB) clearStudent();
        else nextDB.close();
        throw err;
    }
}

function showAccessError(err) {
    $('login-error').textContent=auth && err instanceof auth.AccessError
        ? err.message
        : 'No se pudo abrir SIGMA. Verifica tu conexión y que el navegador permita el almacenamiento local.';
}

async function initializeAccess() {
    setAccessLoading('Comprobando la sesión…');
    try {
        ({ supabase }=await import('./core/supabase-client.js'));
        auth=await import('./core/identity.js');
        auth.onSessionChange(userId=>{
            if (sessionUserId!==userId) sessionRevision++;
            sessionUserId=userId;
            if (identity && identity.id!==userId) {
                clearAccount();
                $('login-error').textContent='La sesión cambió o terminó. Vuelve a ingresar.';
                loginInput.focus();
            }
        });
        const profile=await auth.restoreSession();
        if (profile) await openAccount(profile);
    } catch (err) {
        if (auth) {
            if (err.inactiveProfile) await auth.signOut().catch(()=>{});
            showAccessError(err);
        }
        else $('login-error').textContent='No se pudo cargar el servicio de acceso. Verifica tu conexión y recarga la página.';
    } finally {
        setAccessLoading('');
    }
}

loginForm.addEventListener('submit',async event=>{
    event.preventDefault();
    if (busy || !auth) return;
    $('login-error').textContent='';
    const code=loginInput.value;
    const password=passwordInput.value;
    const newPassword=$('new-password').value;
    showPassword(false);
    setAccessLoading('Verificando el acceso…');
    let statusAfter='';
    try {
        if (identity?.password_change_required) {
            await auth.changeTemporaryPassword(code,password,newPassword,identity.code);
            clearAccount();
            await auth.signOut().catch(()=>{});
            loginInput.value=code;
            statusAfter='Contraseña cambiada. Ingresa con la nueva contraseña.';
        } else {
            await openAccount(await auth.signIn(code,password));
        }
    } catch (err) {
        showAccessError(err);
    } finally {
        passwordInput.value='';
        $('new-password').value='';
        setAccessLoading('');
        if (statusAfter) $('login-status').textContent=statusAfter;
        if (!identity || identity.password_change_required) (loginInput.value ? passwordInput : loginInput).focus();
    }
});

document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{
    if (!abandon()) return;
    const name=b.dataset.view;
    if (name==='route') renderRoute();
    else if (name==='autonomy') { if (!student) return; view('autonomy'); autonomyView?.open(); }
    else if (name==='themes') { if (!student) return; view('themes'); }
    else renderProgress();
    const focusTarget=name==='route' ? $('route-view').querySelector('.route-node') : $(`${name}-view`).querySelector('h1');
    focusTarget?.focus();
}));
$('back').addEventListener('click',()=>{if(abandon()){renderRoute();$('route-view').querySelector('.route-node')?.focus();}});
$('logout').addEventListener('click',async ()=>{
    if (!abandon()) return;
    clearAccount();
    $('login-error').textContent='';
    setAccessLoading('Cerrando sesión…');
    try {
        await auth.signOut();
    } catch (err) {
        showAccessError(err);
    } finally {
        setAccessLoading('');
        loginInput.focus();
    }
});
$('export').addEventListener('click',()=>{if(student&&attempts.length)downloadCSV(attempts,student);});
window.addEventListener('online',()=>{
    if (identity) void refreshAccount().then(()=>attemptSync?.refresh()).catch(()=>attemptSync?.refresh());
});
window.addEventListener('offline',()=>{if(attemptSync) updateSync({status:'offline'});});
document.addEventListener('visibilitychange',()=>{
    if (document.visibilityState==='visible' && identity && navigator.onLine!==false) {
        void refreshAccount().then(()=>attemptSync?.refresh()).catch(()=>attemptSync?.refresh());
        void learningSessions?.sync();
        void microinteractions?.sync();
    }
});
window.addEventListener('beforeunload',e=>{if(run&&!run.saved){e.preventDefault();e.returnValue='';}});
initializeAccess();
