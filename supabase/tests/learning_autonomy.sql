-- Use a disposable PostgreSQL 17 DB with the administration fixtures and 00700.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);

do $$
declare
    owner_id uuid := auth.uid();
    session_id constant uuid := '00000000-0000-4000-8000-000000000071';
    start_id constant uuid := '00000000-0000-4000-8000-000000000072';
    attempt_payload constant jsonb := '{"attemptId":"00000000-0000-4000-8000-000000000011","attemptKind":"retry"}';
    plan constant jsonb := '{"goal":"Meta sintética","practiceMinutes":20,"reviewMinutes":10}';
    started constant timestamptz := '2026-01-01T09:59:00Z';
begin
    perform public.sigma_record_learning_event(owner_id,session_id,'fixture-module','demo',start_id,'started',started,plan);
    perform public.sigma_record_learning_event(owner_id,session_id,'fixture-module','demo',start_id,'started',started,plan);
    perform public.sigma_record_learning_event(owner_id,session_id,'fixture-module','demo',
        '00000000-0000-4000-8000-000000000073','guide_opened',started,'{}');
    perform public.sigma_record_learning_event(owner_id,session_id,'fixture-module','demo',
        '00000000-0000-4000-8000-000000000074','attempt_started','2026-01-01T10:00:00Z',attempt_payload);
    perform public.sigma_record_learning_event(owner_id,session_id,'fixture-module','demo',
        '00000000-0000-4000-8000-000000000075','attempt_completed','2026-01-01T10:01:00Z',attempt_payload);
    perform public.sigma_record_learning_event(owner_id,session_id,'fixture-module','demo',
        '00000000-0000-4000-8000-000000000076','finished','2026-01-01T10:02:00Z',
        '{"goalAssessment":"partial","reflection":"Reflexión sintética"}');
    perform public.sigma_record_learning_event(owner_id,session_id,'fixture-module','demo',start_id,'started',started,plan);
    if (select count(*) from public.learning_session_events) <> 5 then raise exception 'Replay duplicated events'; end if;
    update public.learning_sessions set completed_at = null where id = session_id;
    if found then raise exception 'Direct update reopened a session'; end if;
    if not exists(select from public.learning_sessions where id = session_id and completed_at is not null)
        or not exists(select from public.learning_sessions where autonomy_mode is null and marker = 'original') then
        raise exception 'Session state or legacy row missing';
    end if;
    begin
        perform public.sigma_record_learning_event(owner_id,session_id,'fixture-module','pilot',start_id,'started',started,plan);
        raise exception 'Mode bypass accepted';
    exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ begin
    if exists(select from public.learning_session_events) then raise exception 'Cross-account read succeeded'; end if;
    perform public.sigma_record_learning_event(auth.uid(),'00000000-0000-4000-8000-000000000071',
        'fixture-module','demo','00000000-0000-4000-8000-000000000077','guide_opened','2026-01-01T10:00:00Z','{}');
    raise exception 'Cross-account write succeeded';
exception when insufficient_privilege then null;
end $$;

set local role anon;
do $$ begin
    perform 1 from public.learning_session_events;
    raise exception 'Anonymous read succeeded';
exception when insufficient_privilege then null;
end $$;
rollback;
