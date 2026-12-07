-- Run after fixtures/student_owned_rls_baseline.sql and the Step 39 migration
-- in the same session of a fresh disposable PostgreSQL 17 instance.
begin;

do $$
begin
    if exists (select * from public.students except select * from students_before)
        or exists (select * from students_before except select * from public.students)
        or exists (select * from public.attempts except select * from attempts_before)
        or exists (select * from attempts_before except select * from public.attempts)
        or exists (select * from public.learning_sessions except select * from sessions_before)
        or exists (select * from sessions_before except select * from public.learning_sessions) then
        raise exception 'Existing records changed during migration';
    end if;

    if (select array_agg(polname::text order by polname) from pg_policy
        where polrelid in ('public.attempts'::regclass, 'public.learning_sessions'::regclass)) is distinct from
        array['attempts_insert_own_active', 'attempts_select_own_active', 'sessions_insert_own_active',
              'sessions_select_own_active', 'sessions_update_own_active'] then
        raise exception 'The old policies were not fully replaced';
    end if;

    if exists (select from pg_policy where polrelid in ('public.attempts'::regclass, 'public.learning_sessions'::regclass)
        and polroles <> array['authenticated'::regrole::oid]) then
        raise exception 'A replacement policy is available to an unexpected role';
    end if;
end;
$$;

-- Simulated future widening of profile visibility. It includes inactive profiles
-- so the active-profile predicate is tested independently of students RLS.
create policy test_wider_students_read on public.students for select to authenticated using (true);

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);

do $$
declare
    student_a constant uuid := '00000000-0000-4000-8000-000000000001';
    student_b constant uuid := '00000000-0000-4000-8000-000000000002';
    new_attempt constant uuid := '00000000-0000-4000-8000-000000000013';
    new_session constant uuid := '00000000-0000-4000-8000-000000000023';
    session_b constant uuid := '00000000-0000-4000-8000-000000000022';
    original_responses constant jsonb := '[{"questionId":"q2","competency":"argumentacion","value":"a","correct":true,"responseMs":900}]';
    read_back uuid;
    denied_command text;
begin
    if (select count(*) from public.students) <> 2 then
        raise exception 'The wider profile policy was not exercised';
    end if;
    if (select count(*) from public.attempts) <> 1
        or exists (select from public.attempts where student_id = student_b)
        or (select count(*) from public.learning_sessions) <> 1
        or exists (select from public.learning_sessions where student_id = student_b) then
        raise exception 'Wider profiles affected resource visibility';
    end if;

    -- SQL contract of supabase-js ignoreDuplicates + select, followed by lookup on retries.
    insert into public.attempts (id, student_id, responses) values (new_attempt, student_a, original_responses)
        on conflict (id) do nothing returning id into read_back;
    if read_back is distinct from new_attempt then raise exception 'Own attempt insert failed'; end if;

    insert into public.attempts (id, student_id, responses) values (new_attempt, student_a, '[]')
        on conflict (id) do nothing returning id into read_back;
    if read_back is not null or (select responses from public.attempts
        where id = new_attempt and student_id = student_a) is distinct from original_responses then
        raise exception 'Retry changed or duplicated an attempt';
    end if;

    insert into public.attempts (id, student_id, responses)
        values ('00000000-0000-4000-8000-000000000012', student_a, original_responses)
        on conflict (id) do nothing returning id into read_back;
    if read_back is not null or exists (select from public.attempts where id = '00000000-0000-4000-8000-000000000012') then
        raise exception 'A conflicting UUID from the other student was returned or exposed';
    end if;

    insert into public.learning_sessions (id, student_id) values (new_session, student_a);
    update public.learning_sessions set marker = 'updated' where id = new_session returning id into read_back;
    if read_back is distinct from new_session then raise exception 'Own session update failed'; end if;

    update public.learning_sessions set marker = 'forbidden' where id = session_b;
    if found then raise exception 'A student updated another student''s session'; end if;

    foreach denied_command in array array[
        format('insert into public.attempts (id, student_id) values (gen_random_uuid(), %L)', student_b),
        format('insert into public.learning_sessions (id, student_id) values (gen_random_uuid(), %L)', student_b),
        format('update public.learning_sessions set student_id = %L where id = %L', student_b, new_session),
        format('update public.attempts set responses = %L where id = %L', '[]', new_attempt),
        format('delete from public.attempts where id = %L', new_attempt),
        'truncate public.attempts'
    ] loop
        begin
            execute denied_command;
            raise exception 'Unexpectedly permitted: %', denied_command;
        exception when insufficient_privilege then
            null;
        end;
    end loop;
end;
$$;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
do $$
begin
    if (select array_agg(id) from public.attempts) is distinct from array['00000000-0000-4000-8000-000000000012'::uuid]
        or (select array_agg(id) from public.learning_sessions) is distinct from array['00000000-0000-4000-8000-000000000022'::uuid] then
        raise exception 'The second student did not see exactly their own resources';
    end if;
end;
$$;

reset role;
update public.students set active = false where id = '00000000-0000-4000-8000-000000000002';
set local role authenticated;

do $$
declare
    denied_command text;
begin
    if (select count(*) from public.students) <> 2 then raise exception 'The inactive profile must be visible in this test'; end if;
    if exists (select from public.attempts) or exists (select from public.learning_sessions) then
        raise exception 'An inactive student retained read access';
    end if;

    update public.learning_sessions set marker = 'inactive';
    if found then raise exception 'An inactive student retained update access'; end if;

    foreach denied_command in array array[
        'insert into public.attempts (id, student_id) values (gen_random_uuid(), auth.uid())',
        'insert into public.learning_sessions (id, student_id) values (gen_random_uuid(), auth.uid())'
    ] loop
        begin
            execute denied_command;
            raise exception 'An inactive student retained insert access: %', denied_command;
        exception when insufficient_privilege then
            null;
        end;
    end loop;
end;
$$;

reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);

do $$
declare
    relation_name text;
begin
    foreach relation_name in array array['students', 'attempts', 'learning_sessions'] loop
        begin
            execute format('select count(*) from public.%I', relation_name);
            raise exception 'Anonymous access to % was accepted', relation_name;
        exception when insufficient_privilege then
            null;
        end;
    end loop;
end;
$$;

reset role;
do $$
begin
    if exists (select * from attempts_before except select * from public.attempts)
        or exists (select * from sessions_before except select * from public.learning_sessions)
        or (select count(*) from public.attempts) <> 3 or (select count(*) from public.learning_sessions) <> 3 then
        raise exception 'A rejected operation affected existing records or accepted row counts';
    end if;
end;
$$;

rollback;
