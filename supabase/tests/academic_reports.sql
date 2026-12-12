begin;
update public.students set mode='pilot' where code='FIXTURE-B';
insert into public.profiles(id,access_code,status)
values ('00000000-0000-4000-8000-000000000003','FIXTURE-C','active');
insert into public.students(id,code,mode,active)
values ('00000000-0000-4000-8000-000000000003','FIXTURE-C','pilot',true);
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-4000-8000-000000000004','owner@fixture.invalid',now());
insert into public.profiles(id,access_code,status) values
 ('00000000-0000-4000-8000-000000000004','ADMIN-01','active');
insert into auth.sessions(id,user_id,aal) select id,id,'aal1' from public.profiles;
update public.learning_sessions
set autonomy_mode='pilot', module_id='fixture-module', started_at='2026-01-02T10:00:00Z'
where student_id='00000000-0000-4000-8000-000000000002';
insert into public.learning_session_events(id,session_id,kind,occurred_at,payload) values
 ('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000022',
  'started','2026-01-02T10:00:00Z','{"goal":"Meta de prueba","practiceMinutes":0,"reviewMinutes":5}');
insert into public.learning_microinteractions(student_id,mode,module_id,stage,level_id,moment,dimension,definition_id,
    version,format,state,presented_at,resolved_at) values
 ('00000000-0000-4000-8000-000000000002','pilot','fixture-module',1,1,'before','goal_setting','fixture-goal',
  1,'goal_cards','skipped','2026-01-02T10:00:00Z','2026-01-02T10:01:00Z');
insert into sigma_authz.account_roles(account_id,role_id,scope,assignment_source)
select '00000000-0000-4000-8000-000000000004',id,'global','bootstrap_owner'
from sigma_authz.roles where protected;
insert into sigma_authz.account_roles(account_id,role_id,scope,assignment_source)
select '00000000-0000-4000-8000-000000000004',id,'own','bootstrap_owner'
from sigma_authz.roles where protected;

set local role authenticated;
select set_config('request.jwt.claims','{"aal":"aal1"}',true);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
do $$
declare page jsonb;
begin
    page := public.sigma_report_page('participants','pilot',p_limit=>1);
    if page->'rows'->0->>'code' is distinct from 'FIXTURE-B' or page->>'cursor' is null then
        raise exception 'Unexpected first page';
    end if;
    page := public.sigma_report_page('participants','pilot',p_cursor=>page->>'cursor',p_limit=>1);
    if page->'rows'->0->>'code' is distinct from 'FIXTURE-C' then
        raise exception 'The second page should contain the participant without attempts';
    end if;
    page := public.sigma_report_page('attempts','demo',p_export=>true);
    if jsonb_array_length(page->'rows')<>1 or page->'rows'->0->>'code' is distinct from 'FIXTURE-A'
        or page->'rows'->0->'responses'->0->>'value' is distinct from '3.25' then
        raise exception 'Attempts must retain historical evidence and separate modes';
    end if;
    if jsonb_array_length(public.sigma_report_page('attempts','pilot','FIXTURE-C')->'rows')<>0 then
        raise exception 'The participant without attempts has unexpected data';
    end if;
    if public.sigma_report_page('sessions','pilot',p_module=>'fixture-module')->'rows'->0->>'code' is distinct from 'FIXTURE-B'
        or public.sigma_report_page('events','pilot')->'rows'->0->'payload'->>'practiceMinutes' is distinct from '0'
        or public.sigma_report_page('microinteractions','pilot')->'rows'->0->>'state' is distinct from 'skipped'
        or jsonb_array_length(public.sigma_report_page('events','demo')->'rows')<>0
        or jsonb_array_length(public.sigma_report_page('microinteractions','demo')->'rows')<>0
        or jsonb_array_length(public.sigma_report_page('events','pilot',p_until=>'2026-01-02T10:00:00Z')->'rows')<>0 then
        raise exception 'Autonomy evidence did not respect mode, module or date';
    end if;
    if exists(select from public.attempts) then raise exception 'Global reporting bypassed table RLS'; end if;
end $$;

reset role;
do $$ begin
    if not exists (select from sigma_authz.admin_audit_events
        where resulting_state->>'action'='reports.export' and resulting_state->>'reason'='demo/attempts') then
        raise exception 'Export was not audited';
    end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ begin
    if (select count(*) from public.attempts)<>1 then raise exception 'Own student access regressed'; end if;
    perform public.sigma_report_page('attempts','pilot');
    raise exception 'Own scope unexpectedly permits global reporting';
exception when insufficient_privilege then null;
end $$;
set local role anon;
do $$ begin
    perform public.sigma_report_page('participants','pilot');
    raise exception 'Anon unexpectedly accessed reports';
exception when insufficient_privilege then null;
end $$;

reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
set local role authenticated;
do $$
declare reporting_role uuid;
begin
    reporting_role := (public.sigma_admin('roles.create',
        '{"code":"report_reader","label":"Report reader","reason":"Fixture"}')->>'id')::uuid;
    perform public.sigma_admin('permissions.add',jsonb_build_object('target',reporting_role,
        'permission_id',(select item->>'id' from jsonb_array_elements(public.sigma_admin('roles.read')->'permissions') item
            where item->>'code'='progress.read'),'reason','Fixture'));
    perform public.sigma_admin('roles.assign',jsonb_build_object('target','00000000-0000-4000-8000-000000000002',
        'role_id',reporting_role,'scope','global','reason','Fixture'));
end $$;

select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
select public.sigma_report_page('participants','pilot');
do $$ begin
    perform public.sigma_report_page('attempts','pilot',p_export=>true);
    raise exception 'Read-only permission allowed official export';
exception when insufficient_privilege then null;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
select public.sigma_admin('permissions.add',jsonb_build_object(
    'target',(select item->>'id' from jsonb_array_elements(public.sigma_admin('roles.read')->'roles') item
        where item->>'code'='report_reader'),
    'permission_id',(select item->>'id' from jsonb_array_elements(public.sigma_admin('roles.read')->'permissions') item
        where item->>'code'='reports.export'),'reason','Fixture'));
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
select public.sigma_report_page('attempts','pilot',p_export=>true);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
select public.sigma_admin('roles.revoke',jsonb_build_object(
    'target',(select a->>'id' from jsonb_array_elements(public.sigma_admin('users.read')) u
        cross join lateral jsonb_array_elements(u->'assignments') a
        where u->>'id'='00000000-0000-4000-8000-000000000002' and a->>'scope'='global'),
    'reason','Fixture'));
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ begin
    perform public.sigma_report_page('participants','pilot');
    raise exception 'Revocation did not affect a new page';
exception when insufficient_privilege then null;
end $$;
rollback;
