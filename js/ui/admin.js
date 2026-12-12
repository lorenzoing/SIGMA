import { $, button, el } from './dom.js';
import { navItem, sectionHeading, badge, metric, actionCard, disclosure, disclosureForm, pagination } from './admin-components.js';
import { loadAdminCatalog, renderBank, renderModules } from './admin-catalog.js';
import { renderAdminResults } from './admin-results.js';
import { preferences } from '../core/preferences.js';

const sections = [
    ['Inicio',null,'home','Resumen y accesos de tu cuenta.'],
    ['Usuarios','users.read','users','Crea cuentas, filtra participantes y gestiona sus accesos.'],
    ['Roles y permisos','roles.read','roles','Administra los perfiles de acceso y sus capacidades.'],
    ['Banco de preguntas','roles.read','bank','Consulta versiones y revisa borradores locales.'],
    ['Módulos y retos','roles.read','modules','Consulta la estructura y los estados de los módulos.'],
    ['Resultados','progress.read','results','Consulta resultados académicos y aprendizaje autónomo.'],
    ['Auditoría','audit.read','audit','Historial de operaciones administrativas.'],
    ['Configuración',null,'settings','Identidad y preferencias de tu cuenta.'],
];

export function mountAdmin({ auth, beforeOpen, openStudent }) {
    const home = $('account-home');
    const navigation = $('admin-navigation');
    const content = $('admin-content');
    const notice = $('admin-notice');
    let identity, hasStudent, selected = 'Inicio', generation = 0;
    let closeResults = () => {};
    const allowed = code => auth.hasPermission(identity, code);
    const status = text => { notice.textContent = text; };
    const canOpen = name => sections.some(([label,permission])=>label===name && (!permission || allowed(permission)));
    const current = revision => generation===revision && Boolean(identity);
    function groupForms(details){
        const forms=[...details.children].filter(node=>node.matches('form'));
        for(const node of forms){
            const title=node.querySelector('h3')?.textContent??'Operación';
            const wrap=disclosureForm(title,node);
            details.append(wrap);
        }
    }
    function addMetrics(items){
        const grid=el('div',undefined,'admin-metrics');grid.append(...items);content.append(grid);
    }
    function infoLine(parent,label,value){
        const row=el('div',undefined,'admin-info-row');
        row.append(el('span',label),el('strong',String(value??'—')));parent.append(row);
    }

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
                if(field.min) input.minLength=field.min;
                if (field.type === 'password') input.autocomplete = 'new-password';
            }
            if(field.value !== undefined) input.value = field.value;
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
    const reason = field('reason','Motivo', { min:3,max: 500 });
    const statusOptions = [['active','Activo'],['inactive','Inactivo'],['archived','Archivado']];
    const select = (name, label, options) => field(name,label,{ options });
    const mutate = (action, transform = values => values) => async (values, revision) => {
        await auth.adminAction(action, transform(values));
        if (generation === revision) await render('Operación confirmada.');
    };

    function authForm(operation, fields, fixed = {}) {
        let requestId = crypto.randomUUID();
        return form(operation === 'create' ? 'Crear cuenta' : 'Restablecer contraseña',
            [...fields, field('password','Contraseña temporal', { type: 'password', min:12,max: 72 }),reason],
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
        const filterForm=form('Buscar usuarios', [field('search','Código, correo o nombre', { value:userFilter.search, required:false }),
            select('status','Estado',[['','Todos'],...statusOptions.slice(0,2),['pending','Pendiente']]),
            select('mode','Tipo',[['','Todos'],['staff','Equipo'],['demo','Demostración'],['pilot','Participante']])],
        'Buscar', async values=>{ userFilter={ ...values,offset:0 }; await render(); });
        filterForm.classList.add('admin-search-form');
        content.append(filterForm);
        const search = filterForm;
        search.elements.status.value = userFilter.status;
        search.elements.mode.value = userFilter.mode;
        const listHeader=el('div',undefined,'admin-list-header');
        listHeader.append(el('h3','Usuarios · '+data.length+' en esta página'));
        content.append(listHeader);
        if (allowed('users.create')) content.append(disclosureForm('Crear usuario',authForm('create', [field('code','Código individual'),
            field('email','Correo', { type:'email',max:254 }),select('mode','Tipo',[['staff','Equipo'],['demo','Demostración'],['pilot','Participante']])])));
        if (!data.length) content.append(el('p','Sin usuarios para los filtros seleccionados.'));
        for (const user of data) {
            const details = disclosure(user.access_code,user.display_name??user.email??'', [badge(user.status),badge(user.mode)]);
            const meta=el('div',undefined,'admin-info');
            infoLine(meta,'Correo',user.email);
            infoLine(meta,'Roles',user.assignments.map(item=>item.role+' ('+item.scope+')').join(', ')||'Sin asignaciones vigentes.');
            details.append(meta);
            if (allowed('users.update')) details.append(form('Editar nombre visible',
                [field('display_name','Nombre visible',{value:user.display_name ?? '',required:false,max:100}),reason], 'Guardar',
                mutate('users.update', values=>({ ...values,target:user.id }))));
            const next = user.status==='active' ? 'inactive' : 'active';
            if (user.id!==identity.id && allowed(next==='active' ? 'users.activate' : 'users.deactivate')) details.append(form('Estado de cuenta',[reason],
                next==='active' ? 'Activar cuenta' : 'Desactivar cuenta', mutate('users.status', values=>({ ...values,target:user.id,status:next }))));
            if (allowed('users.reset_password') && user.id!==identity.id) details.append(authForm('reset', [], { target:user.id }));
            if (roles.length && user.id!==identity.id) details.append(form('Asignar rol',[select('role_id','Rol',roles.map(item=>[item.id,item.label])),
                select('scope','Ámbito',[['own','Propio'],['global','Global']]),reason],'Asignar',mutate('roles.assign', values=>({ ...values,target:user.id }))));
            if (allowed('roles.revoke') && user.assignments.length) details.append(form('Revocar asignación',
                [select('target','Asignación',user.assignments.map(item=>[item.id,`${item.role} (${item.scope})`])),reason],'Revocar',mutate('roles.revoke')));
            groupForms(details);
            content.append(details);
        }
        content.append(pagination(userFilter.offset,data.length===40,()=>{userFilter.offset=Math.max(0,userFilter.offset-40);void render();},()=>{userFilter.offset+=40;void render();}));
    }

    async function roles(revision) {
        const data = await auth.adminAction('roles.read');
        if (generation !== revision) return;
        const roleFields = [field('code','Código del rol',{max:40}),field('label','Nombre',{max:80}),
            field('description','Descripción',{max:500,required:false}),reason];
        addMetrics([metric('Roles',data.roles.length,'Catálogo vigente y archivado','roles'),
            metric('Activos',data.roles.filter(r=>r.status==='active').length,'Roles activos','users'),
            metric('Permisos operativos',data.permissions.filter(p=>p.implemented).length,'Implementados en servidor','settings')]);
        if (allowed('roles.create')) content.append(disclosureForm('Crear rol',form('Crear rol',roleFields,'Crear',mutate('roles.create'))));
        for (const role of data.roles) {
            const details=disclosure(role.label,role.code,[badge(role.status),...(role.protected?[badge('Protegido')]:[]),badge(role.permissions.length+' permisos')]);
            if(role.description)details.append(el('p',role.description));
            details.append(el('p',role.users.length ? 'Usuarios asociados: '+role.users.join(', ') : 'Sin usuarios asociados.','admin-muted'));
            if (!role.protected && allowed('roles.update')) details.append(form('Editar rol',[
                field('label','Nombre',{value:role.label,max:80}),field('description','Descripción',{value:role.description,required:false,max:500}),reason],
            'Guardar', mutate('roles.update',values=>({ ...values,target:role.id }))));
            if (!role.protected && allowed('roles.clone')) details.append(form('Clonar rol',roleFields,'Clonar',
                mutate('roles.clone',values=>({ ...values,role_id:role.id }))));
            const states = statusOptions.filter(([value])=>value!==role.status && allowed({active:'roles.update',inactive:'roles.deactivate',archived:'roles.archive'}[value]));
            if (!role.protected && states.length) details.append(form('Cambiar estado del rol',[select('status','Estado',states),reason],
                'Aplicar',mutate('roles.status',values=>({ ...values,target:role.id }))));
            groupForms(details);
            const permissions=el('details',undefined,'admin-permissions-panel');
            permissions.append(el('summary','Permisos asignados y disponibles ('+role.permissions.length+')'));
            const grouped=new Map();
            for (const permission of data.permissions) {
                const category=permission.code.split('.')[0];
                if(!grouped.has(category))grouped.set(category,[]);
                grouped.get(category).push(permission);
            }
            for(const [category,items] of grouped){
                const panel=el('section',undefined,'admin-permission-group');
                panel.append(el('h4',category));
                for (const permission of items) {
                const label = el('label',undefined,'admin-permission');
                const input = el('input');
                input.type = 'checkbox';
                input.checked = role.permissions.includes(permission.id);
                input.disabled = role.protected || !permission.implemented || !permission.delegable || !allowed('permissions.manage');
                const text=el('span',undefined,'admin-permission-text');
                text.append(el('strong',permission.description||permission.code),el('small',permission.code+(permission.implemented?'':' · Pendiente de implementación')));
                label.append(input,text);
                input.addEventListener('change',()=>{
                    const desired = input.checked;
                    input.checked = !desired;
                    if (label.nextElementSibling?.matches('form')) label.nextElementSibling.remove();
                    const confirmation = form(desired ? 'Conceder permiso' : 'Retirar permiso',[reason],'Confirmar',
                        mutate(desired ? 'permissions.add' : 'permissions.remove', values=>({ ...values,target:role.id,permission_id:permission.id })));
                    label.after(confirmation);
                    confirmation.querySelector('input').focus();
                });
                panel.append(label);
                }
                permissions.append(panel);
            }
            details.append(permissions);content.append(details);
        }
    }

    let auditOffset=0;
    async function homePage(revision){
        const sessionOK=auth.hasAdministrativeSession(identity);
        const cards=el('div',undefined,'admin-metrics');
        cards.append(metric('Cuenta',identity.code,'Sesión '+(sessionOK?'administrativa':'personal'),'users'),
            metric('Roles',identity.roles.length,'Asignaciones vigentes','roles'),
            metric('Permisos globales',identity.permissions.filter(p=>p.scope==='global').length,'Según tu perfil','settings'));
        content.append(cards);
        const shortcuts=el('section',undefined,'admin-section-panel');
        shortcuts.append(el('h3','Accesos rápidos'));
        const grid=el('div',undefined,'admin-shortcuts');
        for(const [name,permission,icon,description] of sections.slice(1)){
            if(!permission||allowed(permission))grid.append(actionCard(name,description,icon,()=>show(name)));
        }
        shortcuts.append(grid);content.append(shortcuts);
        if(!sessionOK||!allowed('users.read'))return;
        const quick=el('section',undefined,'admin-section-panel');
        quick.append(el('h3','Participantes del piloto'),el('p','Consultando cuentas activas…','admin-muted'));
        content.append(quick);
        try{
            const list=await auth.adminAction('users.read',{mode:'pilot',status:'active',search:'',offset:0});
            if(!current(revision))return;
            quick.replaceChildren(el('h3','Participantes del piloto'));
            const row=el('div',undefined,'admin-metrics');
            row.append(metric('Cuentas activas',list.length===40?'40+':list.length,list.length===40?'Primera página de 40':'Cuentas activas registradas','users'));
            quick.append(row,button('Gestionar participantes','secondary',()=>{userFilter={search:'',status:'active',mode:'pilot',offset:0};show('Usuarios');}));
        }catch(error){if(current(revision))quick.replaceChildren(el('h3','Participantes del piloto'),el('p',error.message,'admin-muted'));}
    }
    function configuration(revision){
        const info=el('section',undefined,'admin-section-panel');
        info.append(el('h3','Mi cuenta'));
        infoLine(info,'Código',identity.code);
        infoLine(info,'Roles',identity.roles.join(' · ')||'Sin roles');
        infoLine(info,'Acceso',auth.hasAdministrativeSession(identity)?'Sesión administrativa autorizada':'Sesión personal');
        content.append(info);
        const appearance=el('section',undefined,'admin-section-panel');
        appearance.append(el('h3','Apariencia'),el('p','Preferencia personal sincronizada según disponibilidad.','admin-muted'));
        const formNode=form('Modo de color',[field('color_mode','Apariencia',{value:preferences.getSnapshot().values?.color_mode??'light',
            options:[['light','Claro'],['dark','Oscuro'],['system','Sistema']]})],'Guardar',async values=>{
                if(!current(revision)||preferences.getSnapshot().userId!==identity.id)throw new Error('La cuenta ha cambiado.');
                await preferences.update({color_mode:values.color_mode});
                if(current(revision))status('Preferencia guardada localmente.');
            });
        appearance.append(formNode);content.append(appearance);
        const note=el('section',undefined,'admin-section-panel');
        note.append(el('h3','Versión de trabajo'),el('p','Configuración de esta cuenta. Las políticas de acceso y los parámetros generales se administran en Supabase.','admin-muted'));
        content.append(note);
    }
    async function audit(revision){
        const events=await auth.adminAction('audit.read',{offset:auditOffset});
        if(!current(revision))return;
        content.append(el('p',events.length+' eventos en esta página · del más reciente al más antiguo','admin-muted'));
        if(!events.length)content.append(el('p','Sin eventos en esta página.'));
        for(const event of events){
            const date=new Date(event.occurred_at);
            const row=disclosure(event.resulting_state?.action??event.resource,date.toLocaleString('es-CO'),[badge(event.operation)]);
            const info=el('div',undefined,'admin-info');infoLine(info,'Actor',event.actor_id??'Base de datos');infoLine(info,'Recurso',event.resource);
            row.append(info,el('pre',JSON.stringify({anterior:event.previous_state,resultado:event.resulting_state},null,2)));
            content.append(row);
        }
        content.append(pagination(auditOffset,events.length===40,()=>{auditOffset=Math.max(0,auditOffset-40);void render();},()=>{auditOffset+=40;void render();}));
    }
    async function render(message = '') {
        closeResults();
        const revision=++generation;
        status(message);
        const entry=sections.find(([name])=>name===selected);
        content.replaceChildren(sectionHeading(selected,entry?.[3]));
        if(!identity||!canOpen(selected)){content.append(el('p','Esta sección requiere autorización vigente.'));return;}
        if(selected==='Configuración'){configuration(revision);return;}
        if(selected==='Inicio'){await homePage(revision);return;}
        if(!auth.hasAdministrativeSession(identity)){content.append(el('p','Vuelve a ingresar para recuperar la sesión administrativa.'));return;}
        const loading=el('p','Cargando…','admin-loading');loading.setAttribute('role','status');content.append(loading);
        try{
            if(selected==='Usuarios')await users(revision);
            else if(selected==='Roles y permisos')await roles(revision);
            else if(selected==='Auditoría')await audit(revision);
            else if(selected==='Resultados'){
                const accountId = identity.id;
                closeResults = renderAdminResults(content,{
                    request: (payload, signal) => auth.adminReportPage(accountId, payload, signal),
                    canExport: allowed('reports.export'), isCurrent:()=>current(revision),
                });
            }
            else if(['Banco de preguntas','Módulos y retos'].includes(selected)){
                const catalog=await loadAdminCatalog();
                if(!current(revision))return;
                if(selected==='Banco de preguntas')renderBank(content,catalog,{isCurrent:()=>current(revision)});
                else renderModules(content,catalog,()=>show('Banco de preguntas'));
            }
        }catch(error){if(current(revision))status(error.message);}
        finally{loading.remove();}
    }

    function show(section) {
        selected=canOpen(section)?section:'Inicio';
        section=selected;
        home.querySelector('.admin-workspace').scrollTop=0;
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
    $('return-to-learning').addEventListener('click',()=>{ closeResults(); generation++; content.replaceChildren(); status(''); openStudent(); });

    return {
        open,
        setIdentity(value, studentAvailable) {
            const previous = identity;
            const sameAccess = previous?.id === value.id && previous.admin_access === value.admin_access &&
                JSON.stringify(previous.permissions) === JSON.stringify(value.permissions) &&
                JSON.stringify(previous.roles) === JSON.stringify(value.roles) && hasStudent === studentAvailable;
            if(previous?.id!==value.id){closeResults();generation++;selected='Inicio';userFilter={search:'',status:'',mode:'',offset:0};auditOffset=0;content.replaceChildren();}
            identity=value;
            hasStudent=studentAvailable;
            if (sameAccess) return;
            const adminVisible=sections.some(([,permission])=>allowed(permission));
            $('open-administration').hidden=!adminVisible;
            $('return-to-learning').hidden=!hasStudent;
            $('account-roles').textContent=value.roles.join(' · ');
            $('admin-account-code').textContent=value.code;
            navigation.replaceChildren();
            for (const [name,permission,icon] of sections) {
                if (permission && !allowed(permission)) continue;
                const item=navItem(name,icon,()=>show(name));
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
            closeResults();
            generation++;
            identity=null;
            selected='Inicio';
            userFilter={search:'',status:'',mode:'',offset:0};
            auditOffset=0;
            content.replaceChildren();
            navigation.replaceChildren();
            $('account-roles').textContent='';
            $('admin-account-code').textContent='';
            status('');
        },
    };
}
