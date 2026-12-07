-- Ejecutar únicamente desde SQL Editor autorizado. Sustituir el UUID del dueño
-- confirmado en Auth. Primera ejecución vincula el código; la segunda requiere MFA.
begin;
set local search_path = pg_catalog;

do $$
declare
    owner_id constant uuid := '00000000-0000-0000-0000-000000000000';
    root_role uuid;
begin
    if owner_id = '00000000-0000-0000-0000-000000000000' or not exists (
        select from auth.users where id=owner_id and email_confirmed_at is not null
            and raw_app_meta_data->>'sigma_password_pending' is null
            and coalesce(banned_until,'-infinity') <= statement_timestamp()
    ) or exists(select from public.students where id=owner_id) then
        raise exception 'Identifica al propietario confirmado de Auth con una cuenta de equipo aparte';
    end if;
    update sigma_authz.admin_lock set revision=revision+1 where singleton;
    if not exists(select from public.profiles where id=owner_id) then
        insert into public.profiles(id,access_code,status) values(owner_id,'ADMIN-01','active');
        raise notice 'ADMIN-01 vinculado. Entra a Seguridad de la cuenta y verifica TOTP. Después ejecuta este archivo nuevamente.';
        return;
    end if;
    if not exists(select from public.profiles where id=owner_id and access_code='ADMIN-01' and status='active')
        or not exists(select from auth.mfa_factors where user_id=owner_id and factor_type='totp' and status='verified') then
        raise exception 'El perfil ADMIN-01 debe estar activo y tener TOTP verificado';
    end if;
    select id into strict root_role from sigma_authz.roles where code='superadmin' and protected and status='active';
    insert into sigma_authz.account_roles(account_id,role_id,scope,assigned_by,assignment_source)
    values (owner_id,root_role,'own',null,'bootstrap_owner'), (owner_id,root_role,'global',null,'bootstrap_owner')
    on conflict(account_id,scope,role_id) where revoked_at is null do nothing;
    perform sigma_authz.assert_admin_remains();
    perform sigma_authz.record_action(owner_id,'bootstrap.admin-01',owner_id,'Vinculación verificada por el operador autorizado');
end $$;

commit;
