-- Run with the administration fixtures in a disposable database after 00700 and 00800.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$
declare
    first jsonb := jsonb_build_object('student_id',auth.uid(),'mode','demo','module_id','fixture-m1',
        'stage',1,'level_id',1,'moment','before','dimension','goal_setting','definition_id','fixture-goal',
        'version',1,'format','goal_cards','state','presented','presented_at','2026-01-01T10:00:00Z');
    second jsonb := first || '{"stage":2,"moment":"after","dimension":"time_management","definition_id":"fixture-time","format":"estimated_time"}';
    resolved jsonb := first || '{"state":"skipped","resolved_at":"2026-01-01T10:01:00Z"}';
    confirmed public.learning_microinteractions%rowtype;
begin
    perform public.sigma_save_microinteraction(first);
    begin
        perform public.sigma_save_microinteraction(second);
        raise exception 'Out-of-order milestone was accepted';
    exception when check_violation then null; end;
    perform public.sigma_save_microinteraction(resolved);
    select * into strict confirmed from public.sigma_save_microinteraction(resolved ||
        '{"state":"answered","option_ids":["other"],"resolved_at":"2026-01-01T10:02:00Z"}');
    if confirmed.state <> 'skipped' or confirmed.option_ids is not null then raise exception 'Omission was overwritten'; end if;
    perform public.sigma_save_microinteraction(second);
    if (select count(*) from public.learning_microinteractions) <> 2 then raise exception 'Duplicate checkpoint'; end if;
    begin
        perform public.sigma_save_microinteraction(first || '{"mode":"pilot"}');
        raise exception 'Cross-mode write succeeded';
    exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ begin
    if exists(select from public.learning_microinteractions) then raise exception 'Cross-account read succeeded'; end if;
    perform public.sigma_save_microinteraction('{"student_id":"00000000-0000-4000-8000-000000000001","mode":"demo"}');
    raise exception 'Cross-account write succeeded';
exception when insufficient_privilege then null;
end $$;
set local role anon;
do $$ begin
    perform 1 from public.learning_microinteractions;
    raise exception 'Anonymous read succeeded';
exception when insufficient_privilege then null;
end $$;
rollback;
