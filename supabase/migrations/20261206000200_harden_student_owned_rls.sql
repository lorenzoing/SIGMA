-- Paso 39. Aplicable por separado al esquema desplegado de SIGMA v0.2.0.
begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog;

lock table public.students, public.attempts, public.learning_sessions in share row exclusive mode;

do $preflight$
begin
    -- Abort on drift instead of silently retaining extra policies or changing grants.
    if exists (
        with expected(relid, policy_name, command) as (
            values ('public.attempts'::regclass, 'attempts_read_own', 'r'),
                   ('public.attempts'::regclass, 'attempts_insert_own', 'a'),
                   ('public.learning_sessions'::regclass, 'sessions_read_own', 'r'),
                   ('public.learning_sessions'::regclass, 'sessions_insert_own', 'a'),
                   ('public.learning_sessions'::regclass, 'sessions_update_own', 'w')
        ), actual as (
            select polrelid, polname::text, polcmd::text from pg_policy
            where polrelid in ('public.attempts'::regclass, 'public.learning_sessions'::regclass)
        )
        select from expected full join actual
            on (expected.relid, expected.policy_name, expected.command) = (actual.polrelid, actual.polname, actual.polcmd)
        where expected.relid is null or actual.polrelid is null
    ) then
        raise exception 'Paso 39: las políticas desplegadas difieren del inventario';
    end if;

    if exists (
        select from pg_class target
        cross join pg_roles client
        where target.oid in ('public.students'::regclass, 'public.attempts'::regclass,
                             'public.learning_sessions'::regclass)
            and client.rolname in ('anon', 'authenticated')
            and (not target.relrowsecurity
                or pg_has_role(client.oid, target.relowner, 'MEMBER')
                or exists (select from pg_roles privileged
                           where (privileged.rolsuper or privileged.rolbypassrls)
                               and pg_has_role(client.oid, privileged.oid, 'MEMBER')))
    ) then
        raise exception 'Paso 39: RLS no protege a uno de los roles cliente';
    end if;

    if exists (
        with expected(relid, allowed) as (
            values ('public.students'::regclass, array['SELECT']),
                   ('public.attempts'::regclass, array['SELECT', 'INSERT']),
                   ('public.learning_sessions'::regclass, array['SELECT', 'INSERT', 'UPDATE'])
        )
        select from expected
        cross join (values ('anon'), ('authenticated')) as client(role_name)
        cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'),
                           ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')) as access(privilege)
        where has_table_privilege(client.role_name, expected.relid, access.privilege)
            <> (client.role_name = 'authenticated' and access.privilege = any(expected.allowed))
            or case when access.privilege in ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES')
                    and (client.role_name = 'anon' or access.privilege <> all(expected.allowed))
                then has_any_column_privilege(client.role_name, expected.relid, access.privilege)
                else false end
    ) then
        raise exception 'Paso 39: los privilegios efectivos difieren del inventario';
    end if;
end
$preflight$;

drop policy attempts_read_own on public.attempts;
drop policy attempts_insert_own on public.attempts;
drop policy sessions_read_own on public.learning_sessions;
drop policy sessions_insert_own on public.learning_sessions;
drop policy sessions_update_own on public.learning_sessions;

-- Ownership is checked on the attempt/session row itself. The students
-- lookup only verifies the active state of the authenticated student's row.
create policy attempts_select_own_active on public.attempts
for select to authenticated
using (
    student_id = (select auth.uid())
    and (select exists (select 1 from public.students s where s.id = (select auth.uid()) and s.active is true))
);

create policy attempts_insert_own_active on public.attempts
for insert to authenticated
with check (
    student_id = (select auth.uid())
    and (select exists (select 1 from public.students s where s.id = (select auth.uid()) and s.active is true))
);

create policy sessions_select_own_active on public.learning_sessions
for select to authenticated
using (
    student_id = (select auth.uid())
    and (select exists (select 1 from public.students s where s.id = (select auth.uid()) and s.active is true))
);

create policy sessions_insert_own_active on public.learning_sessions
for insert to authenticated
with check (
    student_id = (select auth.uid())
    and (select exists (select 1 from public.students s where s.id = (select auth.uid()) and s.active is true))
);

create policy sessions_update_own_active on public.learning_sessions
for update to authenticated
using (
    student_id = (select auth.uid())
    and (select exists (select 1 from public.students s where s.id = (select auth.uid()) and s.active is true))
)
with check (
    student_id = (select auth.uid())
    and (select exists (select 1 from public.students s where s.id = (select auth.uid()) and s.active is true))
);

commit;
