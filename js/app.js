import {$,el,button} from './ui/dom.js';
import {evaluate,summarize,competencies,validateChallenge} from './core/engine.js';
import {openDB,saveAttempt,getAttempts} from './core/storage.js';
import {downloadCSV} from './core/csv.js';
import {createAttemptSync} from './core/sync.js';
let student=null,db=null,modules=[],challenges=[],attempts=[],run=null,busy=false;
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
let sessionRevision=0;
async function loadJSON(path){const r=await fetch(path);if(!r.ok)throw new Error(`No se pudo cargar ${path}`);return r.json();}
function error(message){$('global-error').textContent=message;}
function view(name){for(const n of ['route','challenge','progress'])$(`${n}-view`).hidden=n!==name;document.querySelectorAll('[data-view]').forEach(b=>{const active=b.dataset.view===name;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});error('');}
function renderRoute(){const summary=summarize(attempts);$('stats').replaceChildren(...[['XP',summary.xp],['Nivel',summary.level],['Retos finalizados',summary.attempts]].map(([label,value])=>{const node=el('div',undefined,'stat');node.append(el('small',label),el('strong',value));return node;}));$('module-list').replaceChildren(...modules.map((m,i)=>{const available=m.status==='demo'&&student.mode==='demo';const item=el('article',undefined,'module'+(available?' live':''));const info=el('div',undefined,'module-info');info.append(el('h3',m.title),el('p',m.description));item.append(el('div',available?String(i+1):'—','node'),info);if(available)item.append(button(attempts.some(a=>a.challengeId===m.challenge)?'Repetir':'Iniciar','primary',()=>start(m.challenge)));else item.append(el('span','Próximamente','pill'));return item;}));view('route');}
function renderProgress(){const summary=summarize(attempts);const target=$('progress-body');target.replaceChildren(el('h2','Competencias matemáticas'),el('p',`Intentos completos: ${summary.attempts}. Se incluyen todas las repeticiones de demostración.`));for(const c of summary.competencies){const row=el('div',undefined,'competency');row.append(el('strong',competencies[c.id]),el('p',c.total?`${c.correct} de ${c.total} aciertos (${Math.round(c.correct/c.total*100)} %)`:'Sin respuestas registradas'));target.append(row);}$('export').disabled=!attempts.length;view('progress');}
function abandon(){if(busy)return false;if(run&&!run.saved&&!window.confirm('¿Salir del reto? Las respuestas de este intento incompleto no se guardarán.'))return false;run=null;return true;}
function start(id){if(!auth.hasPermission(identity,'attempts.create','own')){error('Tu cuenta no tiene permiso para iniciar intentos.');return;}const c=challenges.find(c=>c.id===id&&c.mode===student.mode);if(!c){error('Reto no disponible.');return;}run={challenge:c,index:0,responses:[],startedAt:new Date().toISOString(),id:crypto.randomUUID(),saved:false};view('challenge');renderQuestion();}
function renderQuestion(){const c=run.challenge,q=c.questions[run.index];$('challenge-tag').textContent='RETO DE DEMOSTRACIÓN · '+competencies[q.competency];$('challenge-title').textContent=c.title;const root=$('challenge-body');root.replaceChildren();root.append(el('div',`Pregunta ${run.index+1} de ${c.questions.length}`,'counter'));const track=el('div',undefined,'track');const fill=el('span');fill.style.width=`${run.index/c.questions.length*100}%`;track.append(fill);root.append(track);const form=el('form');const prompt=el('p',q.prompt,'question');prompt.id='question-text';form.append(prompt);if(q.type==='choice'){const opts=el('div',undefined,'options');opts.setAttribute('role','group');opts.setAttribute('aria-labelledby','question-text');for(const o of q.options){const label=el('label',undefined,'option');const input=el('input');input.type='radio';input.name='answer';input.value=o.id;label.append(input,el('span',o.text));opts.append(label);}form.append(opts);}else{const input=el('input');input.name='answer';input.inputMode='decimal';input.autocomplete='off';input.placeholder='Escribe un número';input.setAttribute('aria-labelledby','question-text');form.append(input);}const validation=el('p',undefined,'error');validation.setAttribute('role','alert');const actions=el('div',undefined,'challenge-actions');const check=el('button','Comprobar','primary');check.type='submit';actions.append(check);form.append(validation,actions);root.append(form);const shown=performance.now();let answered=false;form.addEventListener('submit',event=>{event.preventDefault();if(answered)return;const result=evaluate(q,new FormData(form).get('answer'));if(!result.valid){validation.textContent='Selecciona una opción o escribe un número válido.';return;}answered=true;validation.textContent='';for(const input of form.querySelectorAll('input,button'))input.disabled=true;run.responses.push({questionId:q.id,competency:q.competency,value:result.value,correct:result.correct,responseMs:Math.round(performance.now()-shown)});const feedback=el('div',undefined,'feedback'+(result.correct?'':' incorrect'));feedback.setAttribute('role','status');feedback.append(el('strong',result.correct?'¡Respuesta correcta!':'Revisa este razonamiento'),el('p',q.feedback));root.append(feedback);const next=button(run.index===c.questions.length-1?'Finalizar y guardar':'Continuar','primary',()=>{if(run.index<c.questions.length-1){run.index++;renderQuestion();$('challenge-title').setAttribute('tabindex','-1');$('challenge-title').focus();}else finish(next);});root.append(next);next.focus();});}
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
        const correct=saved.responses.filter(response=>response.correct).length;
        $('challenge-body').replaceChildren(
            el('h2','¡Reto completado!'),
            el('p',`${correct} de ${saved.responses.length} aciertos · +${correct*10} XP`),
            el('p','Intento guardado en este navegador.'),
            button('Volver a mi ruta','primary',()=>{run=null;renderRoute();}),
        );
        void attemptSync.refresh();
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
    $('sync-status').textContent=syncMessages[navigator.onLine===false ? 'offline' : status];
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
    if (!$('progress-view').hidden) renderProgress();
    else if (!$('route-view').hidden) renderRoute();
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
    attemptSync?.stop();
    attemptSync=null;
    db?.close();
    db=null;
    student=null;
    attempts=[];
    run=null;
    for (const id of ['stats','module-list','challenge-body','progress-body','user-label','sync-status']) $(id).replaceChildren();
    $('app').hidden=true;
    $('header-actions').hidden=true;
    $('login').hidden=false;
    loginForm.reset();
    showPassword(false);
}

function clearAccount() {
    identity=null;
    $('password-change').hidden=true;
    $('new-password').required=false;
    adminPanel?.clear();
    $('account-home').hidden=true;
    $('account-tools').hidden=true;
    clearStudent();
}

async function openAccount(profile) {
    const revision=sessionRevision;
    identity=profile;
    const valid=()=>revision===sessionRevision && identity===profile;
    if (profile.password_change_required) {
        $('password-change').hidden=false;
        $('new-password').required=true;
        $('user-label').textContent=profile.code;
        $('header-actions').hidden=false;
        loginInput.value=profile.code;
        return;
    }
    if (profile.academic?.active && auth.hasPermission(profile,'progress.read','own')) await openStudent(profile.academic);
    if (!valid()) return;
    $('user-label').textContent=profile.code;
    $('login').hidden=true;
    $('header-actions').hidden=false;
    $('account-tools').hidden=false;
    const { mountAdmin }=await import('./ui/admin.js');
    if (!valid()) return;
    adminPanel ??= mountAdmin({ auth, supabase, refresh:refreshAccount, beforeOpen:()=>$('app').hidden || abandon(), openStudent:()=>{
        if (!student) return;
        $('account-home').hidden=true;
        $('app').hidden=false;
        renderRoute();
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
    adminPanel?.setIdentity(updated,Boolean(student));
}

async function openStudent(profile) {
    const revision=sessionRevision;
    const sessionChanged=()=>revision!==sessionRevision ||
        (sessionUserId!==undefined && sessionUserId!==profile.id);
    if (sessionChanged()) throw new auth.AccessError('La sesión cambió. Vuelve a ingresar.');

    const [nextModules, nextChallenges]=await Promise.all([
        loadJSON('data/modules.json'), loadJSON('data/challenges.json'),
    ]);
    const validatedChallenges=nextChallenges.map(validateChallenge);
    const nextDB=await openDB(profile.mode, profile.id);
    try {
        const nextAttempts=await getAttempts(nextDB, profile);
        if (sessionChanged()) throw new auth.AccessError('La sesión cambió. Vuelve a ingresar.');
        db=nextDB;
        modules=nextModules;
        challenges=validatedChallenges;
        attempts=nextAttempts;
        student=profile;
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

document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{if(!abandon())return;b.dataset.view==='route'?renderRoute():renderProgress();}));
$('back').addEventListener('click',()=>{if(abandon())renderRoute();});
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
    }
});
window.addEventListener('beforeunload',e=>{if(run&&!run.saved){e.preventDefault();e.returnValue='';}});
initializeAccess();
