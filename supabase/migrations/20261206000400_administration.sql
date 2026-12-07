begin;
set local search_path = pg_catalog;
set local lock_timeout = '5s';

alter table sigma_authz.roles add column description text not null default '';
alter table public.profiles add column display_name text check (char_length(display_name) between 1 and 100);
alter table sigma_authz.roles add column global_assignable boolean not null default false;
update sigma_authz.roles set global_assignable = true where protected;
alter table sigma_authz.account_roles drop constraint account_roles_grant_source_check,
    add constraint account_roles_grant_source_check check (
        (assignment_source = 'administrative' and assigned_by is not null and assigned_by <> account_id)
        or (assignment_source = 'verified_student_backfill' and assigned_by is null and scope = 'own')
        or (assignment_source = 'bootstrap_owner' and assigned_by is null and valid_until is null)
    );

insert into sigma_authz.permissions(code, description) values
    ('users.read','Consultar usuarios'), ('users.activate','Activar cuentas'),
    ('users.reset_password','Restablecer contraseñas'), ('roles.read','Consultar roles y permisos');

update sigma_authz.permissions set implemented = true, delegable = code <> 'permissions.manage'
where code in ('users.read','users.create','users.update','users.activate','users.deactivate','users.reset_password',
    'roles.read','roles.create','roles.update','roles.clone','roles.assign','roles.revoke',
    'roles.deactivate','roles.archive','permissions.manage','audit.read','progress.read','attempts.create');
update sigma_authz.permissions set delegable = true where code = 'profiles.read';

insert into sigma_authz.permission_scopes(permission_id, scope)
select id, case when code in ('progress.read','attempts.create') then 'own' else 'global' end
from sigma_authz.permissions where implemented and code <> 'profiles.read';

insert into sigma_authz.role_permissions(role_id, permission_id)
select r.id, p.id from sigma_authz.roles r cross join sigma_authz.permissions p
where r.protected and p.implemented;
insert into sigma_authz.role_permissions(role_id, permission_id)
select r.id,p.id from sigma_authz.roles r cross join sigma_authz.permissions p
where r.code='student' and p.code in ('progress.read','attempts.create');

create table sigma_authz.admin_lock (
    singleton boolean primary key check (singleton), revision bigint not null default 0
);
insert into sigma_authz.admin_lock(singleton) values (true);
alter table sigma_authz.admin_lock enable row level security;
revoke all on sigma_authz.admin_lock from public, anon, authenticated, service_role;

create function sigma_authz.credential_usable(p_id uuid) returns boolean
language sql stable set search_path = pg_catalog as $$
    select exists (
        select from auth.users u where u.id = p_id
        and u.raw_app_meta_data->>'sigma_password_pending' is null
        and (u.raw_app_meta_data->>'sigma_password_rotated_at' is null or exists (
            select from auth.sessions s where s.user_id = u.id
                and s.id = (auth.jwt()->>'session_id')::uuid
                and s.created_at > (u.raw_app_meta_data->>'sigma_password_rotated_at')::timestamptz
                and auth.jwt()->'app_metadata'->>'sigma_password_rotated' = u.raw_app_meta_data->>'sigma_password_rotated'
        ))
    );
$$;

create function sigma_authz.effective_permissions(p_actor uuid)
returns table(code text, scope text) language sql stable set search_path = pg_catalog as $$
    select distinct p.code, a.scope
    from sigma_authz.account_roles a
    join public.profiles u on u.id = a.account_id and u.status = 'active'
    join sigma_authz.roles r on r.id = a.role_id and r.status = 'active'
    join sigma_authz.role_permissions rp on rp.role_id = r.id
    join sigma_authz.permissions p on p.id = rp.permission_id and p.implemented
    join sigma_authz.permission_scopes ps on ps.permission_id = p.id and ps.scope = a.scope
    where a.account_id = p_actor and a.revoked_at is null and a.valid_from <= statement_timestamp()
        and (a.valid_until is null or a.valid_until > statement_timestamp());
$$;

create function sigma_authz.profile_active(p_id uuid) returns boolean
language sql stable security definer set search_path = pg_catalog as $$
    select exists(select from public.profiles where id = auth.uid() and id = p_id and status = 'active')
        and sigma_authz.credential_usable(p_id);
$$;
create policy students_active_general_profile on public.students as restrictive for select to authenticated
using (sigma_authz.profile_active(id));
create policy profiles_operational_credentials on public.profiles as restrictive for select to authenticated
using (sigma_authz.profile_active(id));
create policy sessions_operational_credentials_select on public.learning_sessions as restrictive for select to authenticated
using (sigma_authz.profile_active(student_id));
create policy sessions_operational_credentials_insert on public.learning_sessions as restrictive for insert to authenticated
with check (sigma_authz.profile_active(student_id));
create policy sessions_operational_credentials_update on public.learning_sessions as restrictive for update to authenticated
using (sigma_authz.profile_active(student_id)) with check (sigma_authz.profile_active(student_id));

create function sigma_authz.academic_access(p_permission text,p_student uuid) returns boolean
language sql stable security definer set search_path = pg_catalog as $$
    select p_permission in ('progress.read','attempts.create')
        and sigma_authz.credential_usable(p_student)
        and sigma_authz.is_allowed(p_permission,'own',p_student);
$$;
create policy attempts_active_progress_permission on public.attempts as restrictive for select to authenticated
using (sigma_authz.academic_access('progress.read',student_id));
create policy attempts_active_write_permission on public.attempts as restrictive for insert to authenticated
with check (sigma_authz.academic_access('attempts.create',student_id));

create function public.sigma_session() returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
    select case when a.raw_app_meta_data->>'sigma_password_pending' is not null then
        jsonb_build_object('id',u.id,'code',u.access_code,'password_change_required',true,
            'roles','[]'::jsonb,'permissions','[]'::jsonb)
    when sigma_authz.credential_usable(u.id) then jsonb_build_object('id', u.id, 'code', u.access_code,
        'academic', (select jsonb_build_object('id', s.id, 'code', s.code, 'mode', s.mode, 'active', s.active)
                     from public.students s where s.id = u.id and s.active),
        'roles', coalesce((select jsonb_agg(distinct r.label) from sigma_authz.account_roles a
            join sigma_authz.roles r on r.id = a.role_id and r.status = 'active'
            where a.account_id = u.id and a.revoked_at is null and a.valid_from <= statement_timestamp()
                and (a.valid_until is null or a.valid_until > statement_timestamp())), '[]'::jsonb),
        'permissions', coalesce((select jsonb_agg(to_jsonb(p) order by p.scope, p.code)
            from sigma_authz.effective_permissions(u.id) p), '[]'::jsonb),
        'aal', coalesce(auth.jwt()->>'aal','aal1')) end
    from public.profiles u join auth.users a on a.id=u.id
    where u.id = auth.uid() and u.status = 'active';
$$;

create function sigma_authz.has_admin_session(p_actor uuid,p_session uuid) returns boolean
language sql stable set search_path = pg_catalog as $$
    select exists(select from auth.sessions s join auth.mfa_factors f on f.id=s.factor_id and f.user_id=s.user_id
        where s.user_id=p_actor and s.id=p_session and s.aal='aal2'
            and f.factor_type='totp' and f.status='verified');
$$;

create function sigma_authz.require_admin(p_permission text) returns uuid
language plpgsql stable set search_path = pg_catalog as $$
declare actor uuid := auth.uid();
begin
    if actor is null or (auth.jwt()->>'aal') is distinct from 'aal2'
        or not sigma_authz.credential_usable(actor)
        or not sigma_authz.has_admin_session(actor,(auth.jwt()->>'session_id')::uuid)
        or not exists (select from sigma_authz.effective_permissions(actor) p where p.code=p_permission and p.scope='global') then
        raise exception 'Operación administrativa no autorizada' using errcode='42501';
    end if;
    return actor;
end $$;

create function sigma_authz.is_protected_admin(p_actor uuid) returns boolean
language sql stable set search_path = pg_catalog as $$
    select exists(select from sigma_authz.account_roles a join sigma_authz.roles r on r.id=a.role_id and r.protected
        where a.account_id=p_actor and a.scope='global' and a.revoked_at is null and a.valid_from<=statement_timestamp()
            and (a.valid_until is null or a.valid_until>statement_timestamp()) and r.status='active');
$$;

create function sigma_authz.assert_admin_remains() returns void
language plpgsql set search_path = pg_catalog as $$
begin
    if not exists (
        select from public.profiles p join auth.users u on u.id=p.id
        where p.status='active' and sigma_authz.is_protected_admin(p.id)
        and u.raw_app_meta_data->>'sigma_password_pending' is null
        and exists (select from auth.mfa_factors f where f.user_id=p.id and f.factor_type='totp' and f.status='verified')
        and coalesce(nullif(to_jsonb(u)->>'banned_until','')::timestamptz, '-infinity') <= statement_timestamp()
        and not exists (select from (values ('users.activate'),('users.deactivate'),('roles.assign'),
            ('roles.revoke'),('permissions.manage'),('users.reset_password')) required(code)
            where not exists (select from sigma_authz.effective_permissions(p.id) ep
                where ep.scope='global' and ep.code=required.code))
    ) then raise exception 'Debe quedar un superadministrador efectivo' using errcode='23514'; end if;
end $$;

create function sigma_authz.guard_admin_factor() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
begin
    update sigma_authz.admin_lock set revision=revision+1 where singleton;
    if sigma_authz.is_protected_admin(old.user_id) then
        perform sigma_authz.assert_admin_remains();
    end if;
    return null;
end $$;

create trigger guard_admin_factor_delete after delete on auth.mfa_factors
for each row when (old.factor_type='totp' and old.status='verified')
execute function sigma_authz.guard_admin_factor();
create trigger guard_admin_factor_update after update on auth.mfa_factors
for each row when (old.factor_type='totp' and old.status='verified' and
    (new.factor_type<>'totp' or new.status<>'verified' or new.user_id<>old.user_id))
execute function sigma_authz.guard_admin_factor();

create function sigma_authz.can_delegate(p_actor uuid,p_permission uuid,p_scope text) returns boolean
language sql stable set search_path = pg_catalog as $$
    select exists(select from sigma_authz.permissions p join sigma_authz.permission_scopes ps on ps.permission_id=p.id
        join sigma_authz.effective_permissions(p_actor) ep on ep.code=p.code and ep.scope=ps.scope
        where p.id=p_permission and p.delegable and p.implemented and ps.scope=p_scope);
$$;

create function sigma_authz.check_role(p_actor uuid,p_role uuid) returns void
language plpgsql stable set search_path = pg_catalog as $$
begin
    if not exists(select from sigma_authz.roles where id=p_role and not protected) or exists(
        select from sigma_authz.role_permissions rp join sigma_authz.permission_scopes ps on ps.permission_id=rp.permission_id
        where rp.role_id=p_role and not sigma_authz.can_delegate(p_actor,rp.permission_id,ps.scope)
    ) then raise exception 'El rol excede la delegación autorizada' using errcode='42501'; end if;
end $$;

create function sigma_authz.check_account(p_actor uuid,p_target uuid) returns void
language plpgsql stable set search_path = pg_catalog as $$
declare target_role uuid;
begin
    if not exists(select from public.profiles where id=p_target) then
        raise exception 'Cuenta desconocida' using errcode='22023';
    end if;
    if sigma_authz.is_protected_admin(p_actor) then return; end if;
    for target_role in select distinct role_id from sigma_authz.account_roles
        where account_id=p_target and revoked_at is null
    loop perform sigma_authz.check_role(p_actor,target_role); end loop;
end $$;

create function sigma_authz.record_action(p_actor uuid,p_action text,p_target uuid,p_reason text) returns void
language sql set search_path = pg_catalog as $$
    insert into sigma_authz.admin_audit_events(actor_id,database_principal,resource,operation,resulting_state)
    values(p_actor,session_user,'administration','INSERT',jsonb_build_object('action',p_action,'target',p_target,'reason',p_reason));
$$;

create function public.sigma_admin(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
<<admin_args>>
declare
    actor uuid;
    target uuid := nullif(p_data->>'target','')::uuid;
    role_id uuid := nullif(p_data->>'role_id','')::uuid;
    permission_id uuid := nullif(p_data->>'permission_id','')::uuid;
    requested_scope text := p_data->>'scope';
    next_status text := p_data->>'status';
    note text := btrim(coalesce(p_data->>'reason',''));
    label text := btrim(coalesce(p_data->>'label',''));
    description text := btrim(coalesce(p_data->>'description',''));
    role_code text := btrim(coalesce(p_data->>'code',''));
    requested_permission text;
    page_offset integer := greatest(0,coalesce((p_data->>'offset')::integer,0));
    result jsonb;
begin
    requested_permission := case p_action
        when 'roles.status' then case next_status when 'inactive' then 'roles.deactivate'
            when 'archived' then 'roles.archive' else 'roles.update' end
        when 'users.status' then case next_status when 'active' then 'users.activate' else 'users.deactivate' end
        when 'permissions.add' then 'permissions.manage' when 'permissions.remove' then 'permissions.manage'
        when 'users.read' then p_action when 'users.update' then p_action
        when 'roles.read' then p_action when 'roles.create' then p_action when 'roles.update' then p_action
        when 'roles.clone' then p_action when 'roles.assign' then p_action when 'roles.revoke' then p_action
        when 'audit.read' then p_action end;
    actor := sigma_authz.require_admin(requested_permission);

    case p_action
    when 'users.read' then
        select coalesce(jsonb_agg(to_jsonb(x) order by x.access_code),'[]'::jsonb) into result
        from (select p.id,p.access_code,p.status,p.display_name,u.email,coalesce(s.mode,'staff') as mode,
            coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'role',r.label,'scope',a.scope,'status',r.status))
                from sigma_authz.account_roles a join sigma_authz.roles r on r.id=a.role_id
                where a.account_id=p.id and a.revoked_at is null and a.valid_from<=statement_timestamp()
                    and (a.valid_until is null or a.valid_until>statement_timestamp())), '[]'::jsonb) as assignments
            from public.profiles p join auth.users u on u.id=p.id left join public.students s on s.id=p.id
            where position(lower(left(coalesce(p_data->>'search',''),120)) in lower(p.access_code || ' ' || coalesce(u.email,'') || ' ' || coalesce(p.display_name,'')))>0
                and (coalesce(p_data->>'status','')='' or p.status=p_data->>'status')
                and (coalesce(p_data->>'mode','')='' or coalesce(s.mode,'staff')=p_data->>'mode')
            order by p.access_code limit 40 offset page_offset) x;
        return result;
    when 'roles.read' then
        return jsonb_build_object('roles', (select coalesce(jsonb_agg(to_jsonb(x) order by x.code),'[]'::jsonb)
            from (select r.*, array(select rp.permission_id from sigma_authz.role_permissions rp where rp.role_id=r.id) as permissions,
                array(select p.access_code from sigma_authz.account_roles a join public.profiles p on p.id=a.account_id
                    where a.role_id=r.id and a.revoked_at is null and a.valid_from<=statement_timestamp()
                        and (a.valid_until is null or a.valid_until>statement_timestamp()) order by p.access_code) as users
                from sigma_authz.roles r) x),
            'permissions', (select coalesce(jsonb_agg(to_jsonb(p) order by p.code),'[]'::jsonb) from sigma_authz.permissions p));
    when 'audit.read' then
        return (select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc),'[]'::jsonb)
            from (select id,occurred_at,actor_id,resource,operation,previous_state,resulting_state
                from sigma_authz.admin_audit_events order by id desc limit 40 offset page_offset) x);
    else null;
    end case;

    update sigma_authz.admin_lock set revision=revision+1 where singleton;
    perform sigma_authz.require_admin(requested_permission);
    if length(note) not between 3 and 500 then raise exception 'Indica un motivo de 3 a 500 caracteres' using errcode='22023'; end if;

    case p_action
    when 'roles.create', 'roles.clone' then
        if role_code !~ '^[a-z][a-z0-9_]{1,39}$' or length(label) not between 1 and 80 or length(description)>500 then
            raise exception 'Datos del rol inválidos' using errcode='22023';
        end if;
        if p_action='roles.clone' then perform sigma_authz.check_role(actor,role_id); end if;
        insert into sigma_authz.roles(code,label,description,global_assignable)
            values(role_code,label,description,true) returning id into target;
        if p_action='roles.clone' then
            insert into sigma_authz.role_permissions(role_id,permission_id)
                select target,rp.permission_id from sigma_authz.role_permissions rp where rp.role_id=admin_args.role_id;
        end if;
    when 'roles.update' then
        perform sigma_authz.check_role(actor,target);
        if length(label) not between 1 and 80 or length(description)>500 then
            raise exception 'Datos del rol inválidos' using errcode='22023';
        end if;
        update sigma_authz.roles set label=admin_args.label,description=admin_args.description where id=target;
    when 'roles.status' then
        perform sigma_authz.check_role(actor,target);
        if next_status not in ('active','inactive','archived') or next_status is null then
            raise exception 'Estado inválido' using errcode='22023';
        end if;
        update sigma_authz.roles set status=next_status where id=target;
    when 'permissions.add', 'permissions.remove' then
        perform sigma_authz.check_role(actor,target);
        if not exists(select from sigma_authz.permission_scopes ps where ps.permission_id=admin_args.permission_id)
            or exists(select from sigma_authz.permission_scopes ps where ps.permission_id=admin_args.permission_id
                and (not sigma_authz.can_delegate(actor,ps.permission_id,ps.scope) or (ps.scope='global' and
                    not exists(select from sigma_authz.roles r where r.id=target and r.global_assignable)))) then
            raise exception 'Permiso fuera de la delegación autorizada' using errcode='42501';
        end if;
        if p_action='permissions.add' then
            insert into sigma_authz.role_permissions(role_id,permission_id) values(target,permission_id) on conflict do nothing;
        else
            delete from sigma_authz.role_permissions rp where rp.role_id=target and rp.permission_id=admin_args.permission_id;
        end if;
    when 'roles.assign' then
        perform sigma_authz.check_account(actor,target);
        perform sigma_authz.check_role(actor,role_id);
        if actor=target or requested_scope not in ('own','global') or requested_scope is null
            or not exists(select from sigma_authz.roles r where r.id=role_id and r.status='active'
                and (requested_scope='own' or r.global_assignable))
            or not exists(select from sigma_authz.role_permissions rp join sigma_authz.permission_scopes ps using(permission_id)
                where rp.role_id=admin_args.role_id and ps.scope=requested_scope) then
            raise exception 'Asignación no autorizada en ese ámbito' using errcode='42501';
        end if;
        insert into sigma_authz.account_roles(account_id,role_id,scope,assigned_by) values(target,role_id,requested_scope,actor);
    when 'roles.revoke' then
        select a.account_id,a.role_id into strict target,role_id from sigma_authz.account_roles a
            where a.id=(p_data->>'target')::uuid and a.revoked_at is null;
        perform sigma_authz.check_account(actor,target);
        if not sigma_authz.is_protected_admin(actor) then perform sigma_authz.check_role(actor,role_id); end if;
        update sigma_authz.account_roles set revoked_at=clock_timestamp(),revoked_by=actor where id=(p_data->>'target')::uuid;
    when 'users.status' then
        perform sigma_authz.check_account(actor,target);
        if next_status not in ('active','inactive') or next_status is null then raise exception 'Estado inválido' using errcode='22023'; end if;
        update public.profiles set status=next_status where id=target;
        update public.students set active=(next_status='active') where id=target;
    when 'users.update' then
        perform sigma_authz.check_account(actor,target);
        if length(coalesce(p_data->>'display_name',''))>100 then
            raise exception 'Nombre visible demasiado largo' using errcode='22023';
        end if;
        update public.profiles set display_name=nullif(btrim(coalesce(p_data->>'display_name','')),'') where id=target;
    else raise exception 'Operación desconocida' using errcode='22023';
    end case;

    perform sigma_authz.assert_admin_remains();
    perform sigma_authz.record_action(actor,p_action,target,note);
    return jsonb_build_object('id',target);
end $$;

revoke all on function sigma_authz.credential_usable(uuid), sigma_authz.guard_admin_factor(),
    sigma_authz.has_admin_session(uuid,uuid),
    sigma_authz.effective_permissions(uuid), sigma_authz.profile_active(uuid), sigma_authz.academic_access(text,uuid),
    sigma_authz.require_admin(text), sigma_authz.is_protected_admin(uuid), sigma_authz.assert_admin_remains(),
    sigma_authz.can_delegate(uuid,uuid,text), sigma_authz.check_role(uuid,uuid), sigma_authz.check_account(uuid,uuid),
    sigma_authz.record_action(uuid,text,uuid,text), public.sigma_session(), public.sigma_admin(text,jsonb)
    from public, anon, authenticated, service_role;
grant execute on function sigma_authz.profile_active(uuid), sigma_authz.academic_access(text,uuid),
    public.sigma_session(), public.sigma_admin(text,jsonb) to authenticated;

commit;
