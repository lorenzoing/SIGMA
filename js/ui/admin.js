import { $, button, el } from './dom.js';

const sections = [
    ['Inicio'], ['Usuarios', 'users.read'], ['Roles y permisos', 'roles.read'], ['Auditoría', 'audit.read'],
    ['Banco de preguntas', 'pending'], ['Módulos y retos', 'pending'], ['Resultados', 'pending'], ['Configuración'],
];

export function mountAdmin({ auth, supabase, refresh, beforeOpen, openStudent }) {
    const home = $('account-home');
    const navigation = $('admin-navigation');
    const content = $('admin-content');
    const notice = $('admin-notice');
    let identity, hasStudent, selected = 'Inicio', generation = 0;
    let pendingFactor;
    const allowed = code => auth.hasPermission(identity, code);
    const status = text => { notice.textContent = text; };

    function form(title, fields, submitText, submit) {
        const root = el('form', undefined, 'admin-form');
        root.append(el('h3', title));
        for (const field of fields) {
            const label = el('label', field.label);
            const input = el(field.options ? 'select' : 'input');
            input.name = field.name;
            input.required = field.required ?? true;
            if (field.options) {
                for (const [value, text] of field.options) {
                    const option = el('option', text);
                    option.value = value;
                    input.append(option);
                }
            } else {
                input.type = field.type ?? 'text';
                input.maxLength = field.max ?? 120;
                if (field.type === 'password') input.autocomplete = 'new-password';
                if (field.autocomplete) input.autocomplete = field.autocomplete;
                if (field.inputMode) input.inputMode = field.inputMode;
            }
            input.value = field.value ?? '';
            label.append(input);
            root.append(label);
        }
        const send = el('button', submitText, 'primary');
        root.append(send);
        root.addEventListener('submit', async event => {
            event.preventDefault();
            if (send.disabled) return;
            send.disabled = true;
            const revision = generation;
            const values = Object.fromEntries(new FormData(root));
            for (const input of root.querySelectorAll('input[type=password]')) input.value = '';
            status('Procesando…');
            try { await submit(values, revision); }
            catch (error) { if (generation === revision) status(error.message); }
            finally { send.disabled = false; }
        });
        return root;
    }

    const field = (name, label, options = {}) => ({ name, label, ...options });
    const reason = field('reason','Motivo', { max: 500 });
    const statusOptions = [['active','Activo'],['inactive','Inactivo'],['archived','Archivado']];
    const select = (name, label, options) => field(name,label,{ options });
    const mutate = (action, transform = values => values) => async (values, revision) => {
        await auth.adminAction(action, transform(values));
        if (generation === revision) await render('Operación confirmada.');
    };

    function authForm(operation, fields, fixed = {}) {
        let requestId = crypto.randomUUID();
        return form(operation === 'create' ? 'Crear cuenta' : 'Restablecer contraseña',
            [...fields, field('password','Contraseña temporal', { type: 'password', max: 72 }),reason],
            operation === 'create' ? 'Crear cuenta' : 'Restablecer', async (values, revision) => {
                try {
                    const response = await auth.adminAuth({ ...values, ...fixed, operation, request_id: requestId });
                    requestId = crypto.randomUUID();
                    if (generation !== revision) return;
                    await render(response.email_confirmation === 'unknown'
                        ? 'La cuenta ya existe. Verifica el estado del correo de confirmación en Auth.'
                        : response.email_confirmation === 'pending_delivery'
                        ? 'Cuenta creada. El correo de confirmación queda pendiente de envío desde Auth.'
                        : response.email_confirmation === 'sent' ? 'Cuenta creada y correo de confirmación enviado.' : 'Operación confirmada.');
                } catch (error) {
                    if (error.requestId) requestId = error.requestId;
                    throw error;
                }
            });
    }

    let userFilter = { search: '', status: '', mode: '', offset: 0 };
    async function users(revision) {
        const data = await auth.adminAction('users.read', userFilter);
        const canAssign = allowed('roles.assign') && allowed('roles.read');
        const roles = canAssign ? (await auth.adminAction('roles.read')).roles.filter(role => !role.protected && role.status === 'active') : [];
        if (generation !== revision) return;
        content.append(form('Buscar usuarios', [field('search','Código, correo o nombre', { value:userFilter.search, required:false }),
            select('status','Estado',[['','Todos'],...statusOptions.slice(0,2),['pending','Pendiente']]),
            select('mode','Tipo',[['','Todos'],['staff','Equipo'],['demo','Demostración'],['pilot','Participante']])],
        'Buscar', async values=>{ userFilter={ ...values,offset:0 }; await render(); }));
        const search = content.querySelector('form');
        search.elements.status.value = userFilter.status;
        search.elements.mode.value = userFilter.mode;
        if (allowed('users.create')) content.append(authForm('create', [field('code','Código individual'),
            field('email','Correo', { type:'email',max:254 }),select('mode','Tipo',[['staff','Equipo'],['demo','Demostración'],['pilot','Participante']])]));
        if (!data.length) content.append(el('p','Sin usuarios para los filtros seleccionados.'));
        for (const user of data) {
            const details = el('details', undefined, 'admin-item');
            details.append(el('summary',`${user.access_code} · ${user.display_name ?? user.email ?? ''} · ${user.status} · ${user.mode}`));
            details.append(el('p',user.assignments.map(item=>`${item.role} (${item.scope})`).join(', ') || 'Sin asignaciones vigentes.'));
            if (allowed('users.update')) details.append(form('Editar nombre visible',
                [field('display_name','Nombre visible',{value:user.display_name ?? '',required:false,max:100}),reason], 'Guardar',
                mutate('users.update', values=>({ ...values,target:user.id }))));
            const next = user.status==='active' ? 'inactive' : 'active';
            if (allowed(next==='active' ? 'users.activate' : 'users.deactivate')) details.append(form('Estado de cuenta',[reason],
                next==='active' ? 'Activar cuenta' : 'Desactivar cuenta', mutate('users.status', values=>({ ...values,target:user.id,status:next }))));
            if (allowed('users.reset_password') && user.id!==identity.id) details.append(authForm('reset', [], { target:user.id }));
            if (roles.length) details.append(form('Asignar rol',[select('role_id','Rol',roles.map(item=>[item.id,item.label])),
                select('scope','Ámbito',[['own','Propio'],['global','Global']]),reason],'Asignar',mutate('roles.assign', values=>({ ...values,target:user.id }))));
            if (allowed('roles.revoke') && user.assignments.length) details.append(form('Revocar asignación',
                [select('target','Asignación',user.assignments.map(item=>[item.id,`${item.role} (${item.scope})`])),reason],'Revocar',mutate('roles.revoke')));
            content.append(details);
        }
        if (userFilter.offset) content.append(button('Anterior','ghost',()=>{ userFilter.offset-=40; void render(); }));
        if (data.length===40) content.append(button('Siguiente','ghost',()=>{ userFilter.offset+=40; void render(); }));
    }

    async function roles(revision) {
        const data = await auth.adminAction('roles.read');
        if (generation !== revision) return;
        const roleFields = [field('code','Código del rol',{max:40}),field('label','Nombre',{max:80}),
            field('description','Descripción',{max:500,required:false}),reason];
        if (allowed('roles.create')) content.append(form('Crear rol',roleFields,'Crear',mutate('roles.create')));
        for (const role of data.roles) {
            const details = el('details',undefined,'admin-item');
            details.append(el('summary',`${role.label} · ${role.status}`),el('p',role.description || ''),
                el('p',role.users.length ? `Usuarios asociados: ${role.users.join(', ')}` : 'Sin usuarios asociados.'));
            if (!role.protected && allowed('roles.update')) details.append(form('Editar rol',[
                field('label','Nombre',{value:role.label,max:80}),field('description','Descripción',{value:role.description,required:false,max:500}),reason],
            'Guardar', mutate('roles.update',values=>({ ...values,target:role.id }))));
            if (!role.protected && allowed('roles.clone')) details.append(form('Clonar rol',roleFields,'Clonar',
                mutate('roles.clone',values=>({ ...values,role_id:role.id }))));
            const states = statusOptions.filter(([value])=>value!==role.status && allowed({active:'roles.update',inactive:'roles.deactivate',archived:'roles.archive'}[value]));
            if (!role.protected && states.length) details.append(form('Cambiar estado del rol',[select('status','Estado',states),reason],
                'Aplicar',mutate('roles.status',values=>({ ...values,target:role.id }))));
            details.append(el('h3','Permisos'));
            for (const permission of data.permissions) {
                const label = el('label',undefined,'admin-permission');
                const input = el('input');
                input.type = 'checkbox';
                input.checked = role.permissions.includes(permission.id);
                input.disabled = role.protected || !permission.implemented || !permission.delegable || !allowed('permissions.manage');
                label.append(input,el('span',`${permission.code}${permission.implemented ? '' : ' · pendiente'}`));
                input.addEventListener('change',()=>{
                    const desired = input.checked;
                    input.checked = !desired;
                    if (label.nextElementSibling?.matches('form')) label.nextElementSibling.remove();
                    const confirmation = form(desired ? 'Conceder permiso' : 'Retirar permiso',[reason],'Confirmar',
                        mutate(desired ? 'permissions.add' : 'permissions.remove', values=>({ ...values,target:role.id,permission_id:permission.id })));
                    label.after(confirmation);
                    confirmation.querySelector('input').focus();
                });
                details.append(label);
            }
            content.append(details);
        }
    }

    function mfaPrompt() {
        content.append(button('Preparar verificación TOTP','primary',async event=>{
            const trigger = event.currentTarget;
            trigger.disabled = true;
            const revision = generation;
            try {
                const factors = await supabase.auth.mfa.listFactors();
                if (factors.error) throw new Error('No se pudieron consultar tus factores.');
                if (generation!==revision) return;
                let factor = factors.data.totp.find(item=>item.status==='verified');
                if (!factor) {
                    if (!pendingFactor) {
                        const enrolled = await supabase.auth.mfa.enroll({ factorType:'totp' });
                        if (enrolled.error) throw new Error('No se pudo configurar el autenticador. Intenta de nuevo.');
                        if (generation!==revision) return;
                        pendingFactor = enrolled.data;
                    }
                    factor = pendingFactor;
                    const qr = await import('./totp-qr.js').then(module=>module.renderTotpQr(factor.totp.uri)).catch(()=>null);
                    if (generation!==revision) return;
                    if (qr) content.append(el('p','Escanea el código con tu aplicación de autenticación.'),qr);
                    const manual = el('details');
                    manual.append(el('summary','Configurar con clave manual'),el('p','Introduce esta clave en tu autenticador. Mantenla en privado.'),el('code',factor.totp.secret));
                    content.append(manual);
                }
                if (generation!==revision) return;
                content.append(form('Verificar el código del autenticador',[field('code','Código de 6 dígitos',{max:6,autocomplete:'one-time-code',inputMode:'numeric'})],'Verificar',async values=>{
                    if (!/^\d{6}$/.test(values.code)) throw new Error('Ingresa los seis dígitos del autenticador.');
                    const verified = await supabase.auth.mfa.challengeAndVerify({factorId:factor.id,code:values.code});
                    if (verified.error) throw new Error('Código no válido o vencido.');
                    pendingFactor=undefined;
                    await refresh();
                    if (identity?.aal==='aal2') status('Segundo factor verificado.');
                }));
                content.querySelector('input[autocomplete="one-time-code"]').focus();
            } catch (error) {
                if (generation===revision) { status(error.message); trigger.disabled=false; }
            }
        }));
    }

    let auditOffset=0;
    async function render(message = '') {
        const revision = ++generation;
        status(message);
        content.replaceChildren(el('h2',selected));
        if (selected==='Configuración') {
            if (identity.aal==='aal2') content.append(el('p','Tu sesión ya tiene el segundo factor verificado.'));
            else mfaPrompt();
            return;
        }
        if (selected==='Inicio') { content.append(el('p','Consulta tu espacio de aprendizaje o administra SIGMA según tus permisos vigentes.')); return; }
        const permission = sections.find(([label])=>label===selected)?.[1];
        if (permission==='pending') { content.append(el('p','Disponible en una etapa posterior.')); return; }
        if (!allowed(permission)) { content.append(el('p','Esta sección requiere autorización vigente.')); return; }
        if (identity.aal!=='aal2') {
            content.append(el('p','Verifica el segundo factor para acceder a esta sección.'));
            mfaPrompt();
            return;
        }
        try {
            if (selected==='Usuarios') await users(revision);
            if (selected==='Roles y permisos') await roles(revision);
            if (selected==='Auditoría') {
                const events = await auth.adminAction('audit.read',{offset:auditOffset});
                if (generation!==revision) return;
                if (!events.length) content.append(el('p','Sin eventos en esta página.'));
                for (const event of events) {
                    const row=el('details',undefined,'admin-item');
                    row.append(el('summary',`${new Date(event.occurred_at).toLocaleString()} · ${event.resulting_state?.action ?? event.resource}`),
                        el('p',`Actor: ${event.actor_id ?? 'Base de datos'}`),
                        el('pre',JSON.stringify({ anterior:event.previous_state, resultado:event.resulting_state },null,2)));
                    content.append(row);
                }
                if (auditOffset) content.append(button('Anterior','ghost',()=>{auditOffset-=40;void render();}));
                if (events.length===40) content.append(button('Siguiente','ghost',()=>{auditOffset+=40;void render();}));
            }
        } catch (error) { if (generation===revision) status(error.message); }
    }

    function show(section) {
        selected=section;
        for (const item of navigation.querySelectorAll('button')) {
            if (item.dataset.section===section) item.setAttribute('aria-current','page');
            else item.removeAttribute('aria-current');
        }
        void render();
        content.focus();
    }

    function open(section='Inicio') {
        if (!identity || !beforeOpen()) return;
        $('app').hidden=true;
        home.hidden=false;
        show(section);
    }
    $('open-administration').addEventListener('click',()=>open());
    $('open-account-security').addEventListener('click',()=>open('Configuración'));
    $('return-to-learning').addEventListener('click',()=>{ generation++; content.replaceChildren(); status(''); openStudent(); });

    return {
        open,
        setIdentity(value, studentAvailable) {
            const previous = identity;
            const sameAccess = previous?.id === value.id && previous.aal === value.aal &&
                JSON.stringify(previous.permissions) === JSON.stringify(value.permissions) &&
                JSON.stringify(previous.roles) === JSON.stringify(value.roles) && hasStudent === studentAvailable;
            identity=value;
            hasStudent=studentAvailable;
            if (sameAccess) return;
            const adminVisible=sections.some(([,permission])=>allowed(permission));
            $('open-administration').hidden=!adminVisible;
            $('return-to-learning').hidden=!hasStudent;
            $('account-roles').textContent=value.roles.join(' · ');
            navigation.replaceChildren();
            for (const [name,permission] of sections) {
                if (permission==='pending' ? !adminVisible : permission && !allowed(permission)) continue;
                const item=button(name,'nav',()=>show(name));
                item.dataset.section=name;
                if (name===selected) item.setAttribute('aria-current','page');
                navigation.append(item);
            }
            if (!home.hidden) {
                if (![...navigation.children].some(item=>item.dataset.section===selected)) show('Inicio');
                else void render();
            }
        },
        clear() {
            generation++;
            pendingFactor=undefined;
            identity=null;
            selected='Inicio';
            userFilter={search:'',status:'',mode:'',offset:0};
            auditOffset=0;
            content.replaceChildren();
            navigation.replaceChildren();
            $('account-roles').textContent='';
            status('');
        },
    };
}
