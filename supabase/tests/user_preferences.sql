-- Run after 00600 in the disposable administration fixture database.
begin;

set local role anon;
do $$ begin
    perform 1 from public.user_preferences;
    raise exception 'Anonymous preference access was granted';
exception when insufficient_privilege then null;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
do $$
declare
    own uuid := auth.uid();
    other constant uuid := '00000000-0000-4000-8000-000000000002';
    saved public.user_preferences%rowtype;
    before_update timestamptz;
begin
    if exists (select from public.user_preferences) then raise exception 'Unexpected preference seed'; end if;
    insert into public.user_preferences(user_id) values (own) returning * into strict saved;
    if saved.color_mode <> 'light' or saved.route_theme <> 'sigma' or saved.updated_at is null then
        raise exception 'Incorrect server defaults';
    end if;
    before_update := saved.updated_at;
    perform pg_sleep(0.01);
    select * into strict saved from public.sigma_save_preferences(own, p_color_mode => 'dark');
    if saved.updated_at <= before_update then raise exception 'Server timestamp was not advanced'; end if;
    select * into strict saved from public.sigma_save_preferences(own, p_route_theme => 'future-theme');
    if saved.color_mode <> 'dark' or saved.route_theme <> 'future-theme' then
        raise exception 'Partial update overwrote another field';
    end if;
    begin
        perform public.sigma_save_preferences(other, p_color_mode => 'system');
        raise exception 'Cross-account write was accepted';
    exception when insufficient_privilege then null; end;
    begin
        insert into public.user_preferences(user_id) values (other);
        raise exception 'Cross-account insert was accepted';
    exception when insufficient_privilege then null; end;
    begin
        update public.user_preferences set updated_at = '1900-01-01' where user_id = own;
        raise exception 'Client managed the timestamp';
    exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
do $$ begin
    if exists (select from public.user_preferences) then raise exception 'Cross-account read was accepted'; end if;
    update public.user_preferences set color_mode = 'system';
    if found then raise exception 'Cross-account update was accepted'; end if;
end $$;

reset role;
update public.profiles set status = 'inactive' where id = '00000000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
do $$ begin
    if exists (select from public.user_preferences) then raise exception 'Inactive profile read its preferences'; end if;
    perform public.sigma_save_preferences(auth.uid(), p_color_mode => 'light');
    raise exception 'Inactive profile wrote preferences';
exception when insufficient_privilege then null;
end $$;

rollback;
