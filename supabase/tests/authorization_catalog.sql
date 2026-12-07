\set ON_ERROR_STOP on

begin;

do $$
begin
    if (select array_agg(code order by code) from sigma_authz.roles) is distinct from
        array['docente', 'estudiante', 'investigador', 'superadministrador', 'tutor'] then
        raise exception 'Expected the five initial roles';
    end if;

    if exists (select from sigma_authz.permissions)
        or exists (select from sigma_authz.role_permissions)
        or exists (select from sigma_authz.account_roles) then
        raise exception 'The migration must not seed permissions or assignments';
    end if;

    if (select count(*) from pg_class
        where relnamespace = 'sigma_authz'::regnamespace and relkind = 'r' and relrowsecurity) <> 4 then
        raise exception 'Expected RLS on all four authorization tables';
    end if;
end;
$$;

insert into auth.users (id) values
    ('00000000-0000-4000-8000-000000000001'),
    ('00000000-0000-4000-8000-000000000002');

insert into sigma_authz.roles (code, label) values ('fixture_role', 'Fixture role');
insert into sigma_authz.permissions (code, description) values ('fixture.read', 'Synthetic permission');
insert into sigma_authz.role_permissions (role_id, permission_id)
select roles.id, permissions.id from sigma_authz.roles cross join sigma_authz.permissions
where roles.code = 'fixture_role' and permissions.code = 'fixture.read';

insert into sigma_authz.account_roles (account_id, role_id)
select '00000000-0000-4000-8000-000000000001', id from sigma_authz.roles
where code in ('docente', 'fixture_role');

insert into sigma_authz.account_roles (account_id, role_id)
select '00000000-0000-4000-8000-000000000002', id from sigma_authz.roles where code = 'estudiante';

do $$
begin
    if (select count(*) from sigma_authz.account_roles
        where account_id = '00000000-0000-4000-8000-000000000001') <> 2 then
        raise exception 'An account must support more than one role';
    end if;

    begin
        insert into sigma_authz.account_roles select * from sigma_authz.account_roles limit 1;
        raise exception 'Duplicate membership was accepted';
    exception when unique_violation then
        null;
    end;

    begin
        insert into sigma_authz.account_roles (account_id, role_id)
        select '00000000-0000-4000-8000-000000000003', id from sigma_authz.roles where code = 'tutor';
        raise exception 'Membership without a corresponding Auth account was accepted';
    exception when foreign_key_violation then
        null;
    end;
end;
$$;

set local role anon;
do $$
begin
    begin
        perform id from sigma_authz.roles;
        raise exception 'Anonymous access to the catalog was accepted';
    exception when insufficient_privilege then
        null;
    end;
end;
$$;
reset role;

set local role authenticated;
do $$
begin
    perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
    begin
        perform role_id from sigma_authz.account_roles
        where account_id = '00000000-0000-4000-8000-000000000002';
        raise exception 'An authenticated account could read another account''s memberships';
    exception when insufficient_privilege then
        null;
    end;

    begin
        insert into sigma_authz.account_roles (account_id, role_id)
        select auth.uid(), id from sigma_authz.roles where code = 'superadministrador';
        raise exception 'An authenticated client could assign a privileged role';
    exception when insufficient_privilege then
        null;
    end;
end;
$$;
reset role;

do $$
begin
    if (select count(*) from sigma_authz.account_roles) <> 3 then
        raise exception 'Denied operations changed role memberships';
    end if;
end;
$$;

rollback;
