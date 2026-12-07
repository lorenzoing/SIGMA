begin;
set local search_path = pg_catalog;

-- Auth writes the password and app metadata in separate statements within
-- the same transaction. The signal is transaction-local and holds only a UUID.
create function sigma_authz.mark_password_write() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
    if new.encrypted_password is not null and
        (tg_op='INSERT' or new.encrypted_password is distinct from old.encrypted_password) then
        perform set_config('sigma.password_written_for',new.id::text,true);
    end if;
    return new;
end $$;
create trigger mark_password_write before insert or update of encrypted_password on auth.users
for each row execute function sigma_authz.mark_password_write();

-- Compare the current request while Auth holds the user row lock.
create function sigma_authz.stamp_password_rotation() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
declare
    completed_request text := new.raw_app_meta_data->>'sigma_password_rotated';
    pending_request text := new.raw_app_meta_data->>'sigma_password_pending';
    password_written boolean := current_setting('sigma.password_written_for',true) is not distinct from new.id::text;
begin
    if completed_request is distinct from old.raw_app_meta_data->>'sigma_password_rotated' then
        if completed_request is null or completed_request is distinct from old.raw_app_meta_data->>'sigma_password_pending'
            or pending_request is not null or not password_written then
            raise exception 'La solicitud de cambio de contraseña ya no está vigente' using errcode='23514';
        end if;
        new.raw_app_meta_data := jsonb_set(new.raw_app_meta_data,'{sigma_password_rotated_at}',to_jsonb(clock_timestamp()));
        perform set_config('sigma.password_written_for','',true);
    elsif pending_request is distinct from old.raw_app_meta_data->>'sigma_password_pending' then
        if pending_request is null or pending_request = completed_request or not password_written
            or not exists(select from sigma_authz.auth_requests r where r.id=pending_request::uuid
                and r.completed_at is null and r.claim_until > clock_timestamp()
                and ((r.operation='reset' and r.target=new.id
                    and r.id::text=new.raw_app_meta_data->>'sigma_reset_request')
                    or (r.operation='create' and lower(new.email)=r.email
                    and r.id::text=new.raw_app_meta_data->>'sigma_create_request'
                    and not exists(select from public.profiles p where p.id=new.id)))) then
            raise exception 'Solicitud de contraseña temporal inválida' using errcode='23514';
        end if;
        perform set_config('sigma.password_written_for','',true);
    elsif password_written and (pending_request is not null or completed_request is not null) then
        raise exception 'Solicitud de contraseña ya procesada' using errcode='23514';
    end if;
    return new;
end $$;
create trigger stamp_password_rotation before update of raw_app_meta_data on auth.users
for each row execute function sigma_authz.stamp_password_rotation();
revoke all on function sigma_authz.mark_password_write(),sigma_authz.stamp_password_rotation()
from public,anon,authenticated,service_role;

create table sigma_authz.auth_requests (
    id uuid primary key,
    actor uuid not null references public.profiles(id),
    actor_session uuid not null,
    operation text not null check (operation in ('create','reset')),
    target uuid,
    code text,
    email text,
    mode text,
    reason text not null,
    completed_at timestamptz,
    claim_id uuid,
    claim_until timestamptz
);
create unique index auth_requests_create_code_idx on sigma_authz.auth_requests(code) where operation='create';
create unique index auth_requests_reset_pending_idx on sigma_authz.auth_requests(target) where operation='reset' and completed_at is null;
alter table sigma_authz.auth_requests enable row level security;
revoke all on sigma_authz.auth_requests from public, anon, authenticated, service_role;

create function public.sigma_login_email(p_code text) returns text
language sql stable security definer set search_path=pg_catalog as $$
    select u.email from public.profiles p join auth.users u on u.id=p.id
    left join public.students s on s.id=p.id
    where lower(p.access_code)=lower(p_code) and p.status='active' and (s.id is null or s.active);
$$;

create function public.sigma_auth_begin(p_id uuid,p_operation text,p_data jsonb) returns uuid
language plpgsql security definer set search_path=pg_catalog as $$
<<request_args>>
declare
    actor uuid;
    actor_session uuid := (auth.jwt()->>'session_id')::uuid;
    permission text := case p_operation when 'create' then 'users.create' when 'reset' then 'users.reset_password' end;
    code text := upper(btrim(p_data->>'code'));
    email text := lower(btrim(p_data->>'email'));
    mode text := p_data->>'mode';
    target uuid := nullif(p_data->>'target','')::uuid;
    reason text := btrim(coalesce(p_data->>'reason',''));
    previous sigma_authz.auth_requests%rowtype;
begin
    actor := sigma_authz.require_admin(permission);
    update sigma_authz.admin_lock set revision=revision+1 where singleton;
    perform sigma_authz.require_admin(permission);
    if length(reason) not between 3 and 500 then raise exception 'Indica un motivo' using errcode='22023'; end if;
    if p_operation='create' then
        if code is null or code !~ '^[A-Z0-9][A-Z0-9-]{2,39}$' or code='ADMIN-01'
            or email is null or length(email)>254 or email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
            or mode is null or mode not in ('staff','demo','pilot')
            or ((mode='demo') <> (code ~ '^DEMO-[0-9]+$'))
            or ((mode='demo') <> (email ~ '@sigma\.example$')) then
            raise exception 'Código, correo o tipo de cuenta inválido' using errcode='22023';
        end if;
        if mode<>'staff' then
            perform sigma_authz.require_admin('roles.assign');
            perform sigma_authz.check_role(actor,(select sr.id from sigma_authz.roles sr where sr.code='student' and sr.status='active'));
        end if;
        select * into previous from sigma_authz.auth_requests r where r.id=p_id or (r.operation='create' and r.code=request_args.code)
            order by (r.id=p_id) desc limit 1;
        if found then
            if previous.actor=actor and previous.operation=p_operation and previous.code=code and previous.email=email and previous.mode=mode then
                update sigma_authz.auth_requests set actor_session=request_args.actor_session where id=previous.id;
                return previous.id;
            end if;
            raise exception 'Solicitud en conflicto' using errcode='23505';
        end if;
        if exists(select from public.profiles p where lower(p.access_code)=lower(request_args.code))
            or exists(select from auth.users u where lower(u.email)=request_args.email) then
            raise exception 'Código o correo ya registrado' using errcode='23505';
        end if;
    elsif p_operation='reset' then
        perform sigma_authz.check_account(actor,target);
        if actor=target or sigma_authz.is_protected_admin(target) then
            raise exception 'Usa la recuperación segura de Auth para esa cuenta' using errcode='42501';
        end if;
        select * into previous from sigma_authz.auth_requests r where r.id=p_id
            or (r.operation='reset' and r.target=request_args.target and r.completed_at is null)
            order by (r.id=p_id) desc limit 1;
        if found then
            if previous.actor=actor and previous.operation=p_operation and previous.target=target then
                update sigma_authz.auth_requests set actor_session=request_args.actor_session where id=previous.id;
                return previous.id;
            end if;
            raise exception 'Solicitud en conflicto' using errcode='23505';
        end if;
    else raise exception 'Operación desconocida' using errcode='22023'; end if;

    insert into sigma_authz.auth_requests(id,actor,actor_session,operation,target,code,email,mode,reason)
        values(p_id,actor,actor_session,p_operation,target,code,email,mode,reason);
    perform sigma_authz.record_action(actor,'auth.'||p_operation||'.requested',coalesce(target,p_id),reason);
    return p_id;
end $$;

-- Restricted to the server client. The request already belongs to a verified AAL2 actor.
create function public.sigma_auth_service(p_id uuid,p_claim uuid,p_finish boolean default false) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
    r sigma_authz.auth_requests%rowtype;
    auth_id uuid;
    permission text;
begin
    update sigma_authz.admin_lock set revision=revision+1 where singleton;
    select * into strict r from sigma_authz.auth_requests where id=p_id;
    permission := case r.operation when 'create' then 'users.create' else 'users.reset_password' end;
    if not exists(select from sigma_authz.effective_permissions(r.actor) ep where ep.code=permission and ep.scope='global')
        or not sigma_authz.has_admin_session(r.actor,r.actor_session)
        or exists(select from auth.users u where u.id=r.actor and u.raw_app_meta_data->>'sigma_password_pending' is not null) then
        raise exception 'El actor perdió la autorización' using errcode='42501';
    end if;
    if r.completed_at is not null then return jsonb_build_object('complete',true,'target',r.target); end if;
    if p_claim is null then raise exception 'Solicitud sin identificador de ejecución' using errcode='22023'; end if;
    if p_finish and r.claim_id is distinct from p_claim then
        raise exception 'La ejecución ya no es titular de la solicitud' using errcode='42501';
    end if;
    if not p_finish then
        if r.claim_until>clock_timestamp() and r.claim_id is distinct from p_claim then
            return jsonb_build_object('busy',true);
        end if;
        update sigma_authz.auth_requests set claim_id=p_claim,claim_until=clock_timestamp()+interval '60 seconds' where id=p_id;
    end if;
    if r.operation='create' then
        if r.mode<>'staff' then
            if not exists(select from sigma_authz.effective_permissions(r.actor) ep where ep.code='roles.assign' and ep.scope='global') then
                raise exception 'El actor perdió la autorización' using errcode='42501';
            end if;
            perform sigma_authz.check_role(r.actor,(select id from sigma_authz.roles where code='student' and status='active'));
        end if;
        select u.id into auth_id from auth.users u where lower(u.email)=r.email
            and u.raw_app_meta_data->>'sigma_create_request'=p_id::text
            and p_id::text in (u.raw_app_meta_data->>'sigma_password_pending',u.raw_app_meta_data->>'sigma_password_rotated');
    else
        perform sigma_authz.check_account(r.actor,r.target);
        if r.actor=r.target or sigma_authz.is_protected_admin(r.target) then
            raise exception 'Restablecimiento no autorizado para esa cuenta' using errcode='42501';
        end if;
        select u.id into auth_id from auth.users u where u.id=r.target
            and u.raw_app_meta_data->>'sigma_reset_request'=p_id::text
            and p_id::text in (u.raw_app_meta_data->>'sigma_password_pending',u.raw_app_meta_data->>'sigma_password_rotated');
    end if;
    if not p_finish then
        return jsonb_build_object('complete',false,'applied',auth_id is not null,'operation',r.operation,'target',r.target,'email',r.email,'mode',r.mode);
    end if;
    if auth_id is null then raise exception 'Auth todavía no confirmó la operación' using errcode='23514'; end if;
    if r.operation='create' then
        insert into public.profiles(id,access_code,status) values(auth_id,r.code,'active');
        if r.mode<>'staff' then
            insert into public.students(id,code,mode,active) values(auth_id,r.code,r.mode,true);
            insert into sigma_authz.account_roles(account_id,role_id,scope,assigned_by)
                select auth_id,id,'own',r.actor from sigma_authz.roles where code='student';
        end if;
    end if;
    update sigma_authz.auth_requests set target=auth_id,completed_at=clock_timestamp() where id=p_id;
    perform sigma_authz.record_action(r.actor,'auth.'||r.operation||'.completed',auth_id,r.reason);
    return jsonb_build_object('complete',true,'target',auth_id);
end $$;

revoke all on function public.sigma_login_email(text),public.sigma_auth_begin(uuid,text,jsonb),
    public.sigma_auth_service(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.sigma_login_email(text),public.sigma_auth_service(uuid,uuid,boolean) to service_role;
grant execute on function public.sigma_auth_begin(uuid,text,jsonb) to authenticated;

commit;
