begin;
set local search_path = pg_catalog;

create table sigma_authz.admin_pilot_totp_exception (
    singleton boolean primary key default true check (singleton),
    account_id uuid not null references public.profiles(id),
    expires_at timestamptz not null check (isfinite(expires_at))
);
alter table sigma_authz.admin_pilot_totp_exception enable row level security;
revoke all on sigma_authz.admin_pilot_totp_exception from public, anon, authenticated, service_role;

create function sigma_authz.set_admin_pilot_totp_exception(p_actor uuid,p_until timestamptz,p_reason text)
returns void language plpgsql set search_path = pg_catalog as $$
begin
    if p_actor is null or length(btrim(coalesce(p_reason,''))) not between 3 and 500 then
        raise exception 'Indica el UUID y el motivo de la operación' using errcode='22023';
    end if;
    update sigma_authz.admin_lock set revision=revision+1 where singleton;
    if p_until is null then
        delete from sigma_authz.admin_pilot_totp_exception where account_id=p_actor;
        if found then perform sigma_authz.record_action(auth.uid(),'admin_totp_exception.revoke',p_actor,p_reason); end if;
        return;
    end if;
    if not isfinite(p_until) or p_until<=statement_timestamp() or not sigma_authz.is_protected_admin(p_actor)
        or not exists (select from public.profiles p join auth.users u on u.id=p.id where p.id=p_actor
            and p.access_code='ADMIN-01' and p.status='active' and u.email_confirmed_at is not null
            and u.raw_app_meta_data->>'sigma_password_pending' is null)
        or not exists (select from auth.mfa_factors f where f.user_id=p_actor and f.factor_type='totp' and f.status='verified') then
        raise exception 'La excepción requiere ADMIN-01 activo, TOTP verificado y una expiración futura' using errcode='23514';
    end if;
    insert into sigma_authz.admin_pilot_totp_exception(account_id,expires_at) values(p_actor,p_until)
    on conflict(singleton) do update set account_id=excluded.account_id,expires_at=excluded.expires_at;
    perform sigma_authz.record_action(auth.uid(),'admin_totp_exception.enable',p_actor,p_reason);
end $$;

create function sigma_authz.has_totp_admin_session(p_actor uuid,p_session uuid) returns boolean
language sql stable set search_path = pg_catalog as $$
    select exists(select from auth.sessions s join auth.mfa_factors f on f.id=s.factor_id and f.user_id=s.user_id
        where s.user_id=p_actor and s.id=p_session and s.aal='aal2'
            and f.factor_type='totp' and f.status='verified');
$$;

create function sigma_authz.admin_session_policy(p_actor uuid,p_session uuid) returns text
language sql stable set search_path = pg_catalog as $$
    select coalesce((
        select case
            when sigma_authz.has_totp_admin_session(p_actor,p_session) then 'totp'
            when s.aal='aal1' and sigma_authz.is_protected_admin(p_actor) and exists (
                select from sigma_authz.admin_pilot_totp_exception e
                join public.profiles p on p.id=e.account_id
                where e.account_id=p_actor and p.access_code='ADMIN-01' and e.expires_at>statement_timestamp()
            ) then 'pilot_exception'
            else 'totp_required' end
        from auth.sessions s join public.profiles p on p.id=s.user_id
        join auth.users u on u.id=s.user_id
        where s.user_id=p_actor and s.id=p_session and p.status='active'
            and u.raw_app_meta_data->>'sigma_password_pending' is null
            and coalesce(u.banned_until,'-infinity')<=statement_timestamp()
            and coalesce((to_jsonb(s)->>'not_after')::timestamptz,'infinity')>statement_timestamp()
    ),'totp_required');
$$;

-- The Auth worker rechecks the bound database session before each phase.
create or replace function sigma_authz.has_admin_session(p_actor uuid,p_session uuid) returns boolean
language sql stable set search_path = pg_catalog as $$
    select sigma_authz.admin_session_policy(p_actor,p_session) in ('totp','pilot_exception');
$$;

create function sigma_authz.current_admin_session_policy() returns text
language sql stable set search_path = pg_catalog as $$
    select case
        when (policy,auth.jwt()->>'aal') in (('totp','aal2'),('pilot_exception','aal1')) then policy
        else 'totp_required'
    end
    from sigma_authz.admin_session_policy(auth.uid(),(auth.jwt()->>'session_id')::uuid) policy;
$$;

create or replace function sigma_authz.require_admin(p_permission text) returns uuid
language plpgsql stable set search_path = pg_catalog as $$
declare actor uuid := auth.uid();
begin
    if actor is null or not sigma_authz.credential_usable(actor)
        or sigma_authz.current_admin_session_policy()='totp_required'
        or not exists (select from sigma_authz.effective_permissions(actor) p where p.code=p_permission and p.scope='global') then
        raise exception 'Operación administrativa no autorizada' using errcode='42501';
    end if;
    return actor;
end $$;

revoke all on function sigma_authz.set_admin_pilot_totp_exception(uuid,timestamptz,text),
    sigma_authz.admin_session_policy(uuid,uuid),sigma_authz.has_admin_session(uuid,uuid),sigma_authz.has_totp_admin_session(uuid,uuid),
    sigma_authz.current_admin_session_policy() from public,anon,authenticated,service_role;

alter function public.sigma_session() set schema sigma_authz;
revoke all on function sigma_authz.sigma_session() from public,anon,authenticated,service_role;
create function public.sigma_session() returns jsonb
language sql stable security definer set search_path = pg_catalog as $$
    select sigma_authz.sigma_session() ||
        jsonb_build_object('admin_access',sigma_authz.current_admin_session_policy());
$$;
revoke all on function public.sigma_session() from public,anon,authenticated,service_role;
grant execute on function public.sigma_session() to authenticated;

commit;
