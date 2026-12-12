begin;
set local search_path = pg_catalog;

create table public.user_preferences (
    user_id uuid primary key references public.profiles(id) on delete cascade,
    color_mode text not null default 'light' check (color_mode in ('light', 'dark', 'system')),
    route_theme text not null default 'sigma' check (route_theme ~ '^[a-z][a-z0-9_-]{0,63}$'),
    updated_at timestamptz not null default statement_timestamp()
);

create function sigma_authz.touch_user_preferences() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
    new.updated_at := clock_timestamp();
    return new;
end $$;

create trigger touch_user_preferences before update on public.user_preferences
for each row execute function sigma_authz.touch_user_preferences();
revoke all on function sigma_authz.touch_user_preferences() from public, anon, authenticated, service_role;

alter table public.user_preferences enable row level security;
revoke all on public.user_preferences from public, anon, authenticated, service_role;
grant select on public.user_preferences to authenticated;
grant insert (user_id, color_mode, route_theme), update (color_mode, route_theme)
    on public.user_preferences to authenticated;

create policy user_preferences_read_own on public.user_preferences for select to authenticated
using (user_id = (select auth.uid()) and sigma_authz.profile_active(user_id));
create policy user_preferences_insert_own on public.user_preferences for insert to authenticated
with check (user_id = (select auth.uid()) and sigma_authz.profile_active(user_id));
create policy user_preferences_update_own on public.user_preferences for update to authenticated
using (user_id = (select auth.uid()) and sigma_authz.profile_active(user_id))
with check (user_id = (select auth.uid()) and sigma_authz.profile_active(user_id));

-- Apply only the fields changed by the caller. RLS and column grants still apply.
create function public.sigma_save_preferences(
    p_user_id uuid, p_color_mode text default null, p_route_theme text default null
) returns setof public.user_preferences
language plpgsql security invoker set search_path = pg_catalog as $$
begin
    if auth.uid() is null or p_user_id is distinct from auth.uid()
        or not sigma_authz.profile_active(p_user_id) then
        raise exception 'Preferencias no autorizadas' using errcode = '42501';
    end if;
    if p_color_mode is not null or p_route_theme is not null then
        insert into public.user_preferences as current_preferences (user_id, color_mode, route_theme)
        values (p_user_id, coalesce(p_color_mode, 'light'), coalesce(p_route_theme, 'sigma'))
        on conflict (user_id) do update set
            color_mode = coalesce(p_color_mode, current_preferences.color_mode),
            route_theme = coalesce(p_route_theme, current_preferences.route_theme)
        where (current_preferences.color_mode, current_preferences.route_theme) is distinct from
              (coalesce(p_color_mode, current_preferences.color_mode),
               coalesce(p_route_theme, current_preferences.route_theme));
    end if;
    return query select * from public.user_preferences where user_id = p_user_id;
end $$;

revoke all on function public.sigma_save_preferences(uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.sigma_save_preferences(uuid,text,text) to authenticated;

commit;
