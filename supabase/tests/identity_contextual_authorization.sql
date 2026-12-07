-- Run in the same disposable session, after the baseline fixtures and 00100, 00200 and 00300.
begin;

do $$
begin
    if (select array_agg(code order by code) from sigma_authz.roles) is distinct from
        array['researcher', 'student', 'superadmin', 'teacher', 'tutor'] then
        raise exception 'Unexpected built-in roles';
    end if;
    if (select array_agg(code) from sigma_authz.permissions where implemented) is distinct from array['profiles.read']
        or (select count(*) from sigma_authz.role_permissions) <> 1 then
        raise exception 'An unimplemented capability was enabled';
    end if;
    if exists (select * from students_before except select * from public.students)
        or exists (select * from public.students except select * from students_before)
        or exists (select * from attempts_before except select * from public.attempts)
        or exists (select * from sessions_before except select * from public.learning_sessions)
        or (select count(*) from public.attempts) <> (select count(*) from attempts_before)
        or (select count(*) from public.learning_sessions) <> (select count(*) from sessions_before) then
        raise exception 'Legacy data changed';
    end if;
    if (select count(*) from public.profiles) <> 2 or exists (
        select from students_before s left join public.profiles p on p.id = s.id
        where p.id is null or p.access_code is distinct from s.code or p.status <> 'active'
    ) then
        raise exception 'Backfill changed identity or created an unverified profile';
    end if;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);

do $$
declare
    denied text;
begin
    if (select array_agg(access_code) from public.profiles) is distinct from array['FIXTURE-A']
        or (select count(*) from public.students) <> 1
        or (select count(*) from public.attempts) <> 1
        or (select count(*) from public.learning_sessions) <> 1 then
        raise exception 'An authenticated student did not see exactly their own records';
    end if;

    foreach denied in array array[
        'update public.profiles set status = ''inactive''',
        'select * from sigma_authz.account_roles',
        'insert into sigma_authz.account_roles (account_id, role_id, scope) values (auth.uid(), gen_random_uuid(), ''global'')',
        'select * from sigma_authz.admin_audit_events',
        'select sigma_authz.is_allowed(''profiles.read'', ''own'', auth.uid())'
    ] loop
        begin
            execute denied;
            raise exception 'Unexpectedly permitted: %', denied;
        exception when insufficient_privilege then null;
        end;
    end loop;
end;
$$;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
do $$ begin
    if (select array_agg(access_code) from public.profiles) is distinct from array['FIXTURE-B'] then
        raise exception 'The two authenticated accounts are not isolated';
    end if;
end $$;

reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$ begin
    begin
        perform id from public.profiles;
        raise exception 'Anonymous profile access was permitted';
    exception when insufficient_privilege then null;
    end;
end $$;
reset role;

do $$
declare
    actor_a constant uuid := '00000000-0000-4000-8000-000000000001';
    actor_b constant uuid := '00000000-0000-4000-8000-000000000002';
    own_role uuid;
    global_role uuid;
    test_permission uuid;
    pending_permission uuid;
    global_assignment uuid;
begin
    perform set_config('request.jwt.claim.sub', actor_b::text, true);
    insert into sigma_authz.roles (code, label) values ('fixture_own', 'Synthetic role') returning id into own_role;
    insert into sigma_authz.roles (code, label)
    select 'fixture_global', label from sigma_authz.roles where id = own_role returning id into global_role;
    insert into sigma_authz.permissions (code, description, implemented)
    values ('fixture.read', 'Synthetic capability', true) returning id into test_permission;
    select id into pending_permission from sigma_authz.permissions where code = 'reports.export';
    insert into sigma_authz.permission_scopes values (test_permission, 'own'), (test_permission, 'global'),
        (pending_permission, 'own');
    insert into sigma_authz.role_permissions values (own_role, test_permission), (own_role, pending_permission);
    insert into sigma_authz.account_roles (account_id, role_id, scope, assigned_by)
    values (actor_a, own_role, 'own', actor_b);
    insert into sigma_authz.account_roles (account_id, role_id, scope, assigned_by)
    values (actor_a, global_role, 'global', actor_b) returning id into global_assignment;

    begin
        insert into sigma_authz.account_roles (account_id, role_id, scope, assigned_by)
        values (actor_a, own_role, 'own', actor_b);
        raise exception 'A duplicate unrevoked role assignment was accepted';
    exception when unique_violation then null;
    end;
    begin
        insert into sigma_authz.account_roles (account_id, role_id, scope, assigned_by)
        values (actor_a, own_role, 'global', actor_a);
        raise exception 'A self-attributed administrative assignment was accepted';
    exception when check_violation then null;
    end;
    begin
        update public.profiles set access_code = 'CHANGED' where id = actor_a;
        raise exception 'An existing access code changed';
    exception when check_violation then null;
    end;

    perform set_config('request.jwt.claim.sub', actor_a::text, true);
    if (select count(*) from sigma_authz.account_roles where account_id = actor_a) <> 3
        or not sigma_authz.is_allowed('fixture.read', 'own', actor_a)
        or sigma_authz.is_allowed('fixture.read', 'own', actor_b)
        or sigma_authz.is_allowed('fixture.read', 'global', null)
        or sigma_authz.is_allowed('fixture.read', 'institution', actor_a)
        or sigma_authz.is_allowed('fixture.missing', 'own', actor_a)
        or sigma_authz.is_allowed('reports.export', 'own', actor_a) then
        raise exception 'Unexpected permission or scope composition';
    end if;

    insert into sigma_authz.role_permissions (role_id, permission_id)
    select global_role, permission_id from sigma_authz.role_permissions
    where role_id = own_role and permission_id = test_permission;
    if not sigma_authz.is_allowed('fixture.read', 'global', null)
        or sigma_authz.is_allowed('fixture.read', 'global', actor_b) then
        raise exception 'The permitted global shape was not enforced';
    end if;

    perform set_config('request.jwt.claim.sub', actor_b::text, true);
    update sigma_authz.account_roles set valid_from = statement_timestamp() + interval '1 hour'
    where id = global_assignment;
    perform set_config('request.jwt.claim.sub', actor_a::text, true);
    if sigma_authz.is_allowed('fixture.read', 'global', null) then raise exception 'A future grant was accepted'; end if;

    perform set_config('request.jwt.claim.sub', actor_b::text, true);
    update sigma_authz.account_roles set valid_from = statement_timestamp() - interval '2 hours',
        valid_until = statement_timestamp() - interval '1 hour' where id = global_assignment;
    perform set_config('request.jwt.claim.sub', actor_a::text, true);
    if sigma_authz.is_allowed('fixture.read', 'global', null) then raise exception 'An expired grant was accepted'; end if;

    perform set_config('request.jwt.claim.sub', actor_b::text, true);
    update sigma_authz.account_roles set valid_until = null, revoked_at = clock_timestamp(), revoked_by = actor_b
    where id = global_assignment;
    perform set_config('request.jwt.claim.sub', actor_a::text, true);
    if sigma_authz.is_allowed('fixture.read', 'global', null) then raise exception 'A revoked grant was accepted'; end if;

    perform set_config('request.jwt.claim.sub', actor_b::text, true);
    update sigma_authz.roles set status = 'inactive', label = 'Deactivated fixture' where id = own_role;
    perform set_config('request.jwt.claim.sub', actor_a::text, true);
    if sigma_authz.is_allowed('fixture.read', 'own', actor_a) then raise exception 'An inactive role was accepted'; end if;
    if not sigma_authz.is_allowed('profiles.read', 'own', actor_a) then raise exception 'An independent assignment stopped working'; end if;

    perform set_config('request.jwt.claim.sub', actor_b::text, true);
    update sigma_authz.roles set status = 'archived' where id = own_role;
    update public.profiles set status = 'inactive' where id = actor_a;
    if not exists (select from sigma_authz.admin_audit_events where actor_id = actor_b
        and resource = 'sigma_authz.account_roles' and resulting_state ->> 'id' = global_assignment::text
        and resulting_state ->> 'revoked_by' = actor_b::text)
        or not exists (select from sigma_authz.admin_audit_events where actor_id = actor_b
            and resource = 'public.profiles' and resulting_state = jsonb_build_object('id', actor_a, 'status', 'inactive')) then
        raise exception 'Administrative audit events are missing or contain unexpected fields';
    end if;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
do $$ begin
    if exists (select from public.profiles) then raise exception 'An inactive profile retained read access'; end if;
end $$;
reset role;

rollback;
