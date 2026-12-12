begin;
set local search_path = pg_catalog;

-- Retain historical configuration and audit records without using the exception.
drop function sigma_authz.set_admin_pilot_totp_exception(uuid,timestamptz,text);

create or replace function sigma_authz.has_admin_session(p_actor uuid,p_session uuid) returns boolean
language sql stable set search_path = pg_catalog as $$
    select exists (
        select from auth.sessions s join public.profiles p on p.id=s.user_id
        join auth.users u on u.id=s.user_id
        where s.user_id=p_actor and s.id=p_session
          and p.status='active' and u.raw_app_meta_data->>'sigma_password_pending' is null
          and coalesce(u.banned_until,'-infinity')<=statement_timestamp()
          and coalesce((to_jsonb(s)->>'not_after')::timestamptz,'infinity')>statement_timestamp()
          and s.created_at>coalesce((u.raw_app_meta_data->>'sigma_password_rotated_at')::timestamptz,'-infinity')
    );
$$;

create or replace function sigma_authz.current_admin_session_policy() returns text
language sql stable set search_path = pg_catalog as $$
    select case when auth.jwt()->>'aal' in ('aal1','aal2')
        and sigma_authz.credential_usable(auth.uid())
        and sigma_authz.has_admin_session(auth.uid(),(auth.jwt()->>'session_id')::uuid)
        then 'authorized' else 'session_required' end;
$$;

create or replace function sigma_authz.require_admin(p_permission text) returns uuid
language plpgsql stable set search_path = pg_catalog as $$
declare actor uuid := auth.uid();
begin
    if sigma_authz.current_admin_session_policy()<>'authorized'
        or not exists (select from sigma_authz.effective_permissions(actor) p where p.code=p_permission and p.scope='global') then
        raise exception 'Operación administrativa no autorizada' using errcode='42501';
    end if;
    return actor;
end $$;

drop function sigma_authz.admin_session_policy(uuid,uuid);
drop function sigma_authz.has_totp_admin_session(uuid,uuid);

create or replace function sigma_authz.assert_admin_remains() returns void
language plpgsql set search_path = pg_catalog as $$
begin
    if not exists (
        select from public.profiles p join auth.users u on u.id=p.id
        where p.status='active' and sigma_authz.is_protected_admin(p.id)
        and u.raw_app_meta_data->>'sigma_password_pending' is null
        and coalesce(u.banned_until,'-infinity')<=statement_timestamp()
        and not exists (select from (values ('users.activate'),('users.deactivate'),('roles.assign'),
            ('roles.revoke'),('permissions.manage'),('users.reset_password')) required(code)
            where not exists (select from sigma_authz.effective_permissions(p.id) ep
                where ep.scope='global' and ep.code=required.code))
    ) then raise exception 'Debe quedar un superadministrador efectivo' using errcode='23514'; end if;
end $$;

drop trigger guard_admin_factor_delete on auth.mfa_factors;
drop trigger guard_admin_factor_update on auth.mfa_factors;
drop function sigma_authz.guard_admin_factor();

-- 00900's public sigma_session and 00500's Auth worker delegate to the helpers above.
commit;
