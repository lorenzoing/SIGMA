-- Paso 44. Requiere el catálogo 00100 y las políticas instaladas por 00200.
begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog;

lock table public.students, sigma_authz.roles, sigma_authz.permissions,
    sigma_authz.role_permissions, sigma_authz.account_roles in share row exclusive mode;

do $preflight$
begin
    if (select array_agg(polname::text order by polname) from pg_policy
        where polrelid in ('public.attempts'::regclass, 'public.learning_sessions'::regclass)) is distinct from
        array['attempts_insert_own_active', 'attempts_select_own_active', 'sessions_insert_own_active',
              'sessions_select_own_active', 'sessions_update_own_active'] then
        raise exception 'Paso 44: verificar las políticas del Paso 39 antes de continuar';
    end if;

    if exists (select from sigma_authz.account_roles) then
        raise exception 'Paso 44: revisar el ámbito de las asignaciones preexistentes antes de migrarlas';
    end if;

    if exists (select from public.students s left join auth.users a on a.id = s.id
               where a.id is null or s.code is null or s.code = '' or btrim(s.code) <> s.code)
        or exists (select from public.students group by lower(code) having count(*) > 1) then
        raise exception 'Paso 44: hay identificadores de Auth sin verificar o códigos estudiantes inválidos o duplicados';
    end if;
end
$preflight$;

create table public.profiles (
    id uuid primary key references auth.users (id) on delete restrict,
    access_code text not null check (access_code <> '' and access_code = btrim(access_code)),
    status text not null default 'pending' check (status in ('pending', 'active', 'inactive')),
    created_at timestamptz not null default transaction_timestamp(),
    updated_at timestamptz not null default transaction_timestamp()
);
create unique index profiles_access_code_lower_idx on public.profiles (lower(access_code));

insert into public.profiles (id, access_code, status)
select s.id, s.code, case when s.active is true then 'active' else 'inactive' end
from public.students s join auth.users a on a.id = s.id;

alter table public.students add constraint students_general_profile_fkey
    foreign key (id) references public.profiles (id) on delete restrict;

update sigma_authz.roles r
set code = canonical.new_code
from (values ('superadministrador', 'superadmin'), ('docente', 'teacher'),
             ('estudiante', 'student'), ('investigador', 'researcher')) canonical(old_code, new_code)
where r.code = canonical.old_code;

alter table sigma_authz.roles add column protected boolean not null default false;
update sigma_authz.roles set protected = true where code = 'superadmin';

alter table sigma_authz.permissions add column implemented boolean not null default false;
alter table sigma_authz.permissions add column delegable boolean not null default false;

create table sigma_authz.permission_scopes (
    permission_id uuid not null references sigma_authz.permissions (id) on delete restrict,
    scope text not null check (scope in ('own', 'global')),
    primary key (permission_id, scope)
);

-- Both supported scopes need no polymorphic resource ID. Future contextual
-- scopes require their own typed references and policy checks.
alter table sigma_authz.account_roles
    drop constraint account_roles_pkey,
    drop constraint account_roles_account_id_fkey,
    add column id uuid primary key default gen_random_uuid(),
    add constraint account_roles_profile_fkey foreign key (account_id) references public.profiles (id) on delete restrict,
    add column scope text not null check (scope in ('own', 'global')),
    add column assigned_at timestamptz not null default transaction_timestamp(),
    add column valid_from timestamptz not null default transaction_timestamp(),
    add column valid_until timestamptz,
    add column assignment_source text not null default 'administrative',
    add column assigned_by uuid references public.profiles (id) on delete restrict,
    add column revoked_at timestamptz,
    add column revoked_by uuid references public.profiles (id) on delete restrict,
    add constraint account_roles_validity_check check (valid_until is null or valid_until > valid_from),
    add constraint account_roles_grant_source_check check (
        (assignment_source = 'administrative' and assigned_by is not null and assigned_by <> account_id)
        or (assignment_source = 'verified_student_backfill' and assigned_by is null and scope = 'own')
    ),
    add constraint account_roles_revocation_check check (
        (revoked_at is null and revoked_by is null)
        or (revoked_at is not null and revoked_by is not null and revoked_at >= assigned_at)
    );

create unique index account_roles_unrevoked_idx on sigma_authz.account_roles (account_id, scope, role_id)
    where revoked_at is null;
create index account_roles_account_idx on sigma_authz.account_roles (account_id);

create table sigma_authz.admin_audit_events (
    id bigint generated always as identity primary key,
    occurred_at timestamptz not null default clock_timestamp(),
    actor_id uuid,
    database_principal name not null,
    resource text not null,
    operation text not null check (operation in ('INSERT', 'UPDATE', 'DELETE')),
    previous_state jsonb,
    resulting_state jsonb
);

create function sigma_authz.audit_catalog_change() returns trigger
language plpgsql set search_path = pg_catalog
as $$
declare
    fields constant text[] := array['id', 'code', 'status', 'protected', 'implemented', 'delegable',
        'permission_id', 'role_id', 'account_id', 'scope', 'assignment_source', 'assigned_by',
        'valid_from', 'valid_until', 'revoked_at', 'revoked_by'];
begin
    insert into sigma_authz.admin_audit_events
        (actor_id, database_principal, resource, operation, previous_state, resulting_state)
    values (auth.uid(), session_user, tg_table_schema || '.' || tg_table_name, tg_op,
        (select jsonb_object_agg(key, value) from jsonb_each(to_jsonb(old)) where key = any(fields)),
        (select jsonb_object_agg(key, value) from jsonb_each(to_jsonb(new)) where key = any(fields)));
    return null;
end;
$$;

create trigger audit_roles after insert or update or delete on sigma_authz.roles
    for each row execute function sigma_authz.audit_catalog_change();
create trigger audit_permissions after insert or update or delete on sigma_authz.permissions
    for each row execute function sigma_authz.audit_catalog_change();
create trigger audit_permission_scopes after insert or update or delete on sigma_authz.permission_scopes
    for each row execute function sigma_authz.audit_catalog_change();
create trigger audit_role_permissions after insert or update or delete on sigma_authz.role_permissions
    for each row execute function sigma_authz.audit_catalog_change();
create trigger audit_account_roles after insert or update or delete on sigma_authz.account_roles
    for each row execute function sigma_authz.audit_catalog_change();
create trigger audit_profile_creation after insert on public.profiles
    for each row execute function sigma_authz.audit_catalog_change();
create trigger audit_profile_status after update of status on public.profiles
    for each row when (old.status is distinct from new.status) execute function sigma_authz.audit_catalog_change();

create function sigma_authz.touch_profile() returns trigger
language plpgsql set search_path = pg_catalog
as $$
begin
    if new.id is distinct from old.id or new.access_code is distinct from old.access_code
        or new.created_at is distinct from old.created_at then
        raise exception 'El UUID, el código de acceso y la fecha de creación del perfil son estables'
            using errcode = '23514';
    end if;
    new.updated_at := clock_timestamp();
    return new;
end;
$$;

create trigger touch_profile before update on public.profiles
    for each row execute function sigma_authz.touch_profile();

insert into sigma_authz.permissions (code, description, implemented) values
    ('profiles.read', 'Leer el perfil general propio', true),
    ('users.create', 'Crear cuentas mediante operaciones administrativas', false),
    ('users.update', 'Editar atributos administrativos de una cuenta', false),
    ('users.deactivate', 'Desactivar una cuenta', false),
    ('roles.create', 'Crear un rol personalizado', false),
    ('roles.update', 'Editar atributos de un rol', false),
    ('roles.clone', 'Clonar un rol', false),
    ('roles.assign', 'Asignar un rol dentro de un ámbito autorizado', false),
    ('roles.revoke', 'Revocar una asignación', false),
    ('roles.deactivate', 'Desactivar un rol', false),
    ('roles.archive', 'Archivar un rol', false),
    ('permissions.manage', 'Gestionar los permisos de un rol', false),
    ('questions.create', 'Crear preguntas', false),
    ('questions.update', 'Editar borradores de preguntas', false),
    ('questions.publish', 'Publicar una versión de una pregunta', false),
    ('progress.read', 'Consultar el progreso académico', false),
    ('attempts.create', 'Registrar un intento propio', false),
    ('attempts.invalidate', 'Registrar la invalidación de un intento', false),
    ('tutor_links.create', 'Autorizar un vínculo de tutoría', false),
    ('tutor_links.revoke', 'Revocar un vínculo de tutoría', false),
    ('reports.export', 'Exportar resultados autorizados', false),
    ('audit.read', 'Consultar el historial de auditoría', false);

insert into sigma_authz.permission_scopes (permission_id, scope)
select id, 'own' from sigma_authz.permissions where code = 'profiles.read';

insert into sigma_authz.role_permissions (role_id, permission_id)
select r.id, p.id from sigma_authz.roles r cross join sigma_authz.permissions p
where r.code = 'student' and p.code = 'profiles.read';

insert into sigma_authz.account_roles (account_id, role_id, scope, assignment_source)
select s.id, r.id, 'own', 'verified_student_backfill'
from public.students s cross join sigma_authz.roles r where r.code = 'student';

comment on table sigma_authz.account_roles is
    'Each row authorizes only its own scope and validity window. A revoked assignment is retained for history.';

create function sigma_authz.is_allowed(permission_code text, requested_scope text, target_profile_id uuid)
returns boolean language sql stable set search_path = pg_catalog
as $$
    select exists (
        select from sigma_authz.account_roles a
        join public.profiles actor on actor.id = a.account_id and actor.status = 'active'
        join sigma_authz.roles r on r.id = a.role_id and r.status = 'active'
        join sigma_authz.role_permissions rp on rp.role_id = a.role_id
        join sigma_authz.permissions p on p.id = rp.permission_id and p.implemented
        join sigma_authz.permission_scopes ps on ps.permission_id = p.id and ps.scope = a.scope
        where a.account_id = auth.uid()
            and p.code = permission_code
            and a.scope = requested_scope
            and a.valid_from <= statement_timestamp()
            and (a.valid_until is null or a.valid_until > statement_timestamp())
            and a.revoked_at is null
            and ((a.scope = 'own' and target_profile_id = a.account_id)
                or (a.scope = 'global' and target_profile_id is null))
    );
$$;

-- The only callable check binds both the action and the scope at the database boundary.
create function sigma_authz.can_read_own_profile(target_profile_id uuid)
returns boolean language sql stable security definer set search_path = pg_catalog
as $$
    select target_profile_id is not null and target_profile_id = auth.uid()
        and sigma_authz.is_allowed('profiles.read', 'own', target_profile_id);
$$;

alter table public.profiles enable row level security;
alter table sigma_authz.permission_scopes enable row level security;
alter table sigma_authz.admin_audit_events enable row level security;
revoke all on public.profiles, sigma_authz.permission_scopes, sigma_authz.admin_audit_events
    from public, anon, authenticated, service_role;
revoke all on sequence sigma_authz.admin_audit_events_id_seq from public, anon, authenticated, service_role;
revoke all on function sigma_authz.audit_catalog_change(), sigma_authz.touch_profile(),
    sigma_authz.is_allowed(text, text, uuid), sigma_authz.can_read_own_profile(uuid)
    from public, anon, authenticated, service_role;

grant usage on schema sigma_authz to authenticated;
grant execute on function sigma_authz.can_read_own_profile(uuid) to authenticated;
grant select on public.profiles to authenticated;
create policy profiles_select_own on public.profiles for select to authenticated
using (id = (select auth.uid()) and sigma_authz.can_read_own_profile(id));

commit;
