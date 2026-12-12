begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-4000-8000-000000000004','owner@fixture.invalid',now());
insert into public.profiles(id,access_code,status) values
 ('00000000-0000-4000-8000-000000000004','ADMIN-01','active');
insert into auth.sessions(id,user_id,aal) select id,id,'aal1' from public.profiles;
insert into sigma_authz.account_roles(account_id,role_id,scope,assignment_source)
select p.id,r.id,'global','bootstrap_owner' from public.profiles p cross join sigma_authz.roles r
where p.access_code='ADMIN-01' and r.protected;
select sigma_authz.assert_admin_remains();

set local role authenticated;
select set_config('request.jwt.claims','{"aal":"aal1"}',true);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
do $$ begin
    if public.sigma_session()->>'aal' is distinct from 'aal1'
        or public.sigma_session()->>'admin_access' is distinct from 'authorized' then
        raise exception 'AAL1 session was not authorized with its real assurance level';
    end if;
    perform public.sigma_admin('users.read');
    perform public.sigma_auth_begin('00000000-0000-4000-8000-000000000050','create',
        '{"code":"STAFF-TEST","email":"staff@fixture.invalid","mode":"staff","reason":"Prueba sintética"}');
    begin
        perform public.sigma_admin('users.status','{"target":"00000000-0000-4000-8000-000000000004","status":"inactive","reason":"Prueba sintética"}');
        raise exception 'Last administrator deactivated';
    exception when check_violation then null; end;
end $$;
set local role service_role;
select public.sigma_auth_service('00000000-0000-4000-8000-000000000050','00000000-0000-4000-8000-000000000051');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ begin
    perform public.sigma_admin('users.read');
    raise exception 'An account without permission could administer';
exception when insufficient_privilege then null; end $$;

reset role;
delete from auth.sessions where user_id='00000000-0000-4000-8000-000000000004';
set local role service_role;
do $$ begin
    perform public.sigma_auth_service('00000000-0000-4000-8000-000000000050','00000000-0000-4000-8000-000000000051');
    raise exception 'Worker accepted a revoked session';
exception when insufficient_privilege then null; end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
do $$ begin
    perform public.sigma_admin('users.read');
    raise exception 'RPC accepted a revoked session';
exception when insufficient_privilege then null; end $$;
rollback;
