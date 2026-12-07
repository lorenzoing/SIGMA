-- Run in a disposable database after 00100…00500 with the identity fixtures.
begin;
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000000004','owner@fixture.invalid'),
 ('00000000-0000-4000-8000-000000000005','backup@fixture.invalid');
insert into public.profiles(id,access_code,status) values
 ('00000000-0000-4000-8000-000000000004','ADMIN-01','active'),
 ('00000000-0000-4000-8000-000000000005','BACKUP-01','active');
insert into auth.mfa_factors(user_id,factor_type,status) values
 ('00000000-0000-4000-8000-000000000004','totp','verified'),
 ('00000000-0000-4000-8000-000000000005','totp','verified'),
 ('00000000-0000-4000-8000-000000000001','totp','verified');
insert into auth.sessions(id,user_id,aal,factor_id) select user_id,user_id,'aal2',id from auth.mfa_factors;
insert into sigma_authz.account_roles(account_id,role_id,scope,assignment_source)
select p.id,r.id,sc.scope,'bootstrap_owner' from public.profiles p cross join sigma_authz.roles r
cross join (values ('own'),('global')) sc(scope) where p.access_code in ('ADMIN-01','BACKUP-01') and r.protected;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
select set_config('request.jwt.claims','{"aal":"aal1"}',true);
do $$ begin
    perform public.sigma_admin('users.read');
    raise exception 'AAL1 was accepted';
exception when insufficient_privilege then null; end $$;
select set_config('request.jwt.claims','{"aal":"aal2"}',true);
reset role;
delete from auth.mfa_factors where user_id='00000000-0000-4000-8000-000000000004';
set local role authenticated;
do $$ begin
    perform public.sigma_admin('users.read');
    raise exception 'AAL2 claim without a verified account factor was accepted';
exception when insufficient_privilege then null; end $$;
reset role;
insert into auth.mfa_factors(user_id,factor_type,status)
values('00000000-0000-4000-8000-000000000004','totp','verified');
update auth.sessions s set factor_id=f.id from auth.mfa_factors f where f.user_id=s.user_id
and s.user_id='00000000-0000-4000-8000-000000000004';
set local role authenticated;

do $$
declare
    actor uuid := auth.uid();
    student uuid := '00000000-0000-4000-8000-000000000001';
    backup uuid := '00000000-0000-4000-8000-000000000005';
    role_id uuid;
    permission_id uuid;
    clone_id uuid;
    assignment_id uuid;
    data jsonb;
begin
    data:=public.sigma_admin('users.read');
    if jsonb_array_length(data)<>4 then raise exception 'User list incomplete'; end if;
    role_id:=(public.sigma_admin('roles.create','{"code":"fixture_reviewer","label":"Reviewer","reason":"test role"}')->>'id')::uuid;
    perform public.sigma_admin('roles.update',jsonb_build_object('target',role_id,'label','Reviewer updated','description','Review','reason','test update'));
    select (p->>'id')::uuid into permission_id from jsonb_array_elements(public.sigma_admin('roles.read')->'permissions') p
        where p->>'code'='users.read';
    perform public.sigma_admin('permissions.add',jsonb_build_object('target',role_id,'permission_id',permission_id,'reason','test granting'));
    clone_id:=(public.sigma_admin('roles.clone',jsonb_build_object('role_id',role_id,'code','fixture_clone','label','Clone','reason','test clone'))->>'id')::uuid;
    perform public.sigma_admin('roles.status',jsonb_build_object('target',role_id,'status','inactive','reason','test role suspension'));
    perform public.sigma_admin('roles.status',jsonb_build_object('target',role_id,'status','active','reason','test role reactivation'));
    perform public.sigma_admin('roles.status',jsonb_build_object('target',role_id,'status','archived','reason','test archive'));
    begin
        perform public.sigma_admin('roles.assign',jsonb_build_object('target',student,'role_id',clone_id,'scope','own','reason','test wrong scope'));
        raise exception 'The grant accepted a scope not supported by any permission in the role';
    exception when insufficient_privilege then null; end;
    perform public.sigma_admin('roles.assign',jsonb_build_object('target',student,'role_id',clone_id,'scope','global','reason','test assignment'));
    begin
        perform public.sigma_admin('roles.assign',jsonb_build_object('target',actor,'role_id',clone_id,'scope','global','reason','test self assignment'));
        raise exception 'Self assignment was accepted';
    exception when insufficient_privilege then null; end;
    select (p->>'id')::uuid into permission_id from jsonb_array_elements(public.sigma_admin('roles.read')->'permissions') p
        where p->>'code'='permissions.manage';
    begin
        perform public.sigma_admin('permissions.add',jsonb_build_object('target',role_id,'permission_id',permission_id,'reason','test delegation boundary'));
        raise exception 'Nondelegable permission was accepted';
    exception when insufficient_privilege then null; end;
    perform public.sigma_admin('users.update',jsonb_build_object('target',student,'display_name','Synthetic Student','reason','test rename'));

    perform set_config('request.jwt.claim.sub',student::text,true);
    perform public.sigma_admin('users.read');
    perform set_config('request.jwt.claim.sub',actor::text,true);
    select (a->>'id')::uuid into assignment_id from jsonb_array_elements(public.sigma_admin('users.read')) u
        cross join lateral jsonb_array_elements(u->'assignments') a where u->>'id'=student::text and a->>'role'='Clone';
    perform public.sigma_admin('roles.revoke',jsonb_build_object('target',assignment_id,'reason','test immediate revocation'));
    perform set_config('request.jwt.claim.sub',student::text,true);
    begin
        perform public.sigma_admin('users.read');
        raise exception 'Revoked assignment remained effective with old session claims';
    exception when insufficient_privilege then null; end;
    if (select count(*) from public.attempts)<>1 then raise exception 'Academic route lost its own attempt'; end if;

    perform set_config('request.jwt.claim.sub',actor::text,true);
    perform public.sigma_admin('users.status',jsonb_build_object('target',student,'status','inactive','reason','test deactivation'));
    perform set_config('request.jwt.claim.sub',student::text,true);
    if public.sigma_session() is not null or exists(select from public.attempts) then
        raise exception 'Inactive student retained access';
    end if;

    perform set_config('request.jwt.claim.sub',actor::text,true);
    perform public.sigma_admin('users.status',jsonb_build_object('target',backup,'status','inactive','reason','test backup retirement'));
    begin
        perform public.sigma_admin('users.status',jsonb_build_object('target',actor,'status','inactive','reason','test final admin'));
        raise exception 'The final effective administrator was deactivated';
    exception when check_violation then null; end;
    perform public.sigma_admin('audit.read');
end $$;

-- A savepoint keeps the compatibility check separate from historical fixture counts.
savepoint academic_retry;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
select public.sigma_admin('users.status','{"target":"00000000-0000-4000-8000-000000000001","status":"active","reason":"test reconnect"}');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
insert into public.attempts(id,student_id) values
    ('00000000-0000-4000-8000-000000000051','00000000-0000-4000-8000-000000000001') on conflict(id) do nothing;
insert into public.attempts(id,student_id) values
    ('00000000-0000-4000-8000-000000000051','00000000-0000-4000-8000-000000000001') on conflict(id) do nothing;
do $$ begin
    if (select count(*) from public.attempts where id='00000000-0000-4000-8000-000000000051')<>1 then
        raise exception 'The student could not confirm exactly one record after a retry';
    end if;
end $$;
rollback to savepoint academic_retry;

reset role;
do $$ begin
    delete from auth.mfa_factors where user_id='00000000-0000-4000-8000-000000000004';
    raise exception 'The last verified factor was removed';
exception when check_violation then null; end $$;
set local role authenticated;

select public.sigma_auth_begin('00000000-0000-4000-8000-000000000061','create',
    '{"code":"DEMO-44","email":"demo44@sigma.example","mode":"demo","reason":"synthetic request"}');
select public.sigma_auth_begin('00000000-0000-4000-8000-000000000071','reset',
    '{"target":"00000000-0000-4000-8000-000000000001","reason":"synthetic reset"}');
do $$ begin
    perform public.sigma_auth_service('00000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000072');
    raise exception 'Authenticated client could call service-only RPC';
exception when insufficient_privilege then null; end $$;
-- Simulate the Auth API commit before the server finalizes the database profile.
set local role service_role;
select public.sigma_auth_service('00000000-0000-4000-8000-000000000061','00000000-0000-4000-8000-000000000062');
reset role;
insert into auth.users(id,email,encrypted_password) values
    ('00000000-0000-4000-8000-000000000044','demo44@sigma.example','synthetic-create-digest');
update auth.users set raw_app_meta_data=
    '{"sigma_create_request":"00000000-0000-4000-8000-000000000061","sigma_password_pending":"00000000-0000-4000-8000-000000000061"}'
where id='00000000-0000-4000-8000-000000000044';
set local role service_role;
select public.sigma_auth_service('00000000-0000-4000-8000-000000000061','00000000-0000-4000-8000-000000000062');
select public.sigma_auth_service('00000000-0000-4000-8000-000000000061','00000000-0000-4000-8000-000000000062',true);
select public.sigma_auth_service('00000000-0000-4000-8000-000000000061','00000000-0000-4000-8000-000000000063',true);
select public.sigma_auth_service('00000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000072');
do $$ begin
    if not (public.sigma_auth_service('00000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000073')->>'busy')::boolean then
        raise exception 'Second worker acquired an active reset lease';
    end if;
    perform public.sigma_auth_service('00000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000072',true);
    raise exception 'Reset completed without the Auth marker';
exception when check_violation then null; end $$;
reset role;
update auth.users set encrypted_password='synthetic-temporary-digest' where id='00000000-0000-4000-8000-000000000001';
update auth.users set raw_app_meta_data=
    '{"sigma_reset_request":"00000000-0000-4000-8000-000000000071","sigma_password_pending":"00000000-0000-4000-8000-000000000071"}'
where id='00000000-0000-4000-8000-000000000001';
set local role service_role;
select public.sigma_auth_service('00000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000072',true);
select public.sigma_auth_service('00000000-0000-4000-8000-000000000071','00000000-0000-4000-8000-000000000073',true);
reset role;
do $$ begin
    if (select count(*) from public.students where code='DEMO-44')<>1 then raise exception 'Auth create did not resume exactly once'; end if;
    if (select count(*) from sigma_authz.admin_audit_events where resulting_state->>'action'='auth.reset.completed')<>1 then
        raise exception 'Auth reset did not finalize exactly once';
    end if;
    if (select count(*) from public.attempts)<>2 then raise exception 'Historical attempts changed'; end if;
end $$;

update public.profiles set status='active' where access_code=(select code from public.students
    where id='00000000-0000-4000-8000-000000000001');
update public.students set active=true where id='00000000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ begin
    if (public.sigma_session()->>'password_change_required') is distinct from 'true'
        or exists(select from public.students) or exists(select from public.profiles)
        or exists(select from public.attempts) or exists(select from public.learning_sessions) then
        raise exception 'Temporary credentials granted operational access';
    end if;
end $$;
reset role;
do $$ begin
    update auth.users set encrypted_password='synthetic-stale-digest',
        raw_app_meta_data='{"sigma_password_rotated":"00000000-0000-4000-8000-000000000062"}'
    where id='00000000-0000-4000-8000-000000000001';
    raise exception 'A delayed rotation overrode a newer reset';
exception when check_violation then null; end $$;
update auth.users set encrypted_password='synthetic-final-digest' where id='00000000-0000-4000-8000-000000000001';
update auth.users set raw_app_meta_data='{"sigma_password_rotated":"00000000-0000-4000-8000-000000000071"}'
where id='00000000-0000-4000-8000-000000000001';
do $$ begin
    update auth.users set encrypted_password='synthetic-replayed-digest',
        raw_app_meta_data=raw_app_meta_data
    where id='00000000-0000-4000-8000-000000000001';
    raise exception 'A repeated rotation changed the password again';
exception when check_violation then null; end $$;
insert into auth.sessions(id,user_id,aal,created_at) values
    ('00000000-0000-4000-8000-000000000081','00000000-0000-4000-8000-000000000001','aal1',
    clock_timestamp()+interval '1 second');
set local role authenticated;
select set_config('request.jwt.claims','{"aal":"aal1","app_metadata":{"sigma_password_rotated":"00000000-0000-4000-8000-000000000071"}}',true);
do $$ begin
    if public.sigma_session() is not null or exists(select from public.attempts) then
        raise exception 'Old session recovered operational access after rotation';
    end if;
end $$;
select set_config('request.jwt.claims','{"aal":"aal1","session_id":"00000000-0000-4000-8000-000000000081",
 "app_metadata":{"sigma_password_rotated":"00000000-0000-4000-8000-000000000071"}}',true);
do $$ begin
    if public.sigma_session()->'academic' is null or (select count(*) from public.attempts)<>1 then
        raise exception 'A fresh session did not recover the original academic results';
    end if;
end $$;

rollback;
