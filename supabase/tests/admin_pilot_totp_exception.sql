begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-4000-8000-000000000004','owner@fixture.invalid',now()),
 ('00000000-0000-4000-8000-000000000005','backup@fixture.invalid',now());
insert into public.profiles(id,access_code,status) values
 ('00000000-0000-4000-8000-000000000004','ADMIN-01','active'),
 ('00000000-0000-4000-8000-000000000005','BACKUP-01','active');
insert into auth.mfa_factors(user_id,factor_type,status)
select id,'totp','verified' from public.profiles where access_code in ('ADMIN-01','BACKUP-01');
insert into auth.sessions(id,user_id,aal,factor_id)
select user_id,user_id,'aal1',id from auth.mfa_factors;
insert into sigma_authz.account_roles(account_id,role_id,scope,assignment_source)
select p.id,r.id,'global','bootstrap_owner' from public.profiles p cross join sigma_authz.roles r
where p.access_code in ('ADMIN-01','BACKUP-01') and r.protected;

select sigma_authz.set_admin_pilot_totp_exception('00000000-0000-4000-8000-000000000004',now()+interval '1 hour','Activación sintética');
set local role authenticated;
select set_config('request.jwt.claims','{"aal":"aal1"}',true);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
do $$ begin
    if public.sigma_session()->>'aal' <> 'aal1' or public.sigma_session()->>'admin_access' <> 'pilot_exception' then
        raise exception 'Unexpected administrative assurance';
    end if;
    perform public.sigma_admin('users.read');
    perform public.sigma_auth_begin('00000000-0000-4000-8000-000000000050','create',
        '{"code":"STAFF-TEST","email":"staff@fixture.invalid","mode":"staff","reason":"Prueba sintética"}');
end $$;
set local role service_role;
select public.sigma_auth_service('00000000-0000-4000-8000-000000000050','00000000-0000-4000-8000-000000000051');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000005',true);
do $$ begin
    perform public.sigma_admin('users.read');
    raise exception 'Other administrator was exempted';
exception when insufficient_privilege then null; end $$;

reset role;
update sigma_authz.admin_pilot_totp_exception set expires_at=now()-interval '1 second';
set local role service_role;
do $$ begin
    perform public.sigma_auth_service('00000000-0000-4000-8000-000000000050','00000000-0000-4000-8000-000000000051');
    raise exception 'Worker accepted expired exception';
exception when insufficient_privilege then null; end $$;
reset role;
select sigma_authz.set_admin_pilot_totp_exception('00000000-0000-4000-8000-000000000004',now()+interval '1 hour','Reactivación sintética');
select sigma_authz.set_admin_pilot_totp_exception('00000000-0000-4000-8000-000000000004',null,'Revocación sintética');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
do $$ begin
    perform public.sigma_admin('users.read');
    raise exception 'Revoked exception was accepted';
exception when insufficient_privilege then null; end $$;
reset role;
update auth.sessions set aal='aal2' where user_id='00000000-0000-4000-8000-000000000004';
set local role authenticated;
select set_config('request.jwt.claims','{"aal":"aal2"}',true);
select public.sigma_admin('users.read');
rollback;
