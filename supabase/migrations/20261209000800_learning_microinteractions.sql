begin;
set local search_path = pg_catalog;

create table public.learning_microinteractions (
    student_id uuid not null references public.students(id) on delete restrict,
    mode text not null check (mode in ('demo','pilot')),
    module_id text not null check (module_id ~ '^[a-z][a-z0-9_-]{0,79}$'),
    stage smallint not null,
    level_id smallint not null,
    moment text not null,
    dimension text not null,
    definition_id text not null check (definition_id ~ '^[a-z][a-z0-9_-]{0,79}$'),
    version integer not null check (version > 0),
    format text not null check (format ~ '^[a-z][a-z0-9_-]{0,79}$'),
    state text not null,
    option_ids text[],
    presented_at timestamptz not null check (isfinite(presented_at)),
    resolved_at timestamptz,
    received_at timestamptz not null default clock_timestamp(),
    primary key (student_id, mode, module_id, stage),
    check ((stage, level_id, moment, dimension) in (
        (1,1,'before','goal_setting'), (2,1,'after','time_management'),
        (3,2,'after','learning_evaluation'), (4,3,'after','self_reflection')
    )),
    check (resolved_at is null or (isfinite(resolved_at) and resolved_at >= presented_at)),
    check ((state = 'presented' and option_ids is null and resolved_at is null)
        or (state = 'skipped' and option_ids is null and resolved_at is not null)
        or (state = 'answered' and option_ids is not null and cardinality(option_ids) between 1 and 20
            and array_position(option_ids, null) is null and resolved_at is not null))
);
alter table public.learning_microinteractions enable row level security;
revoke all on public.learning_microinteractions from public, anon, authenticated, service_role;
grant select on public.learning_microinteractions to authenticated;
create policy learning_microinteractions_read_own on public.learning_microinteractions for select to authenticated
using (student_id = (select auth.uid()) and sigma_authz.profile_active(student_id) and exists (
    select from public.students s where s.id = learning_microinteractions.student_id
        and s.active and s.mode::text = learning_microinteractions.mode
));

create function public.sigma_save_microinteraction(p_record jsonb)
returns setof public.learning_microinteractions language plpgsql security definer set search_path = pg_catalog as $$
declare
    incoming public.learning_microinteractions%rowtype;
begin
    if jsonb_typeof(p_record) is distinct from 'object' or p_record ? 'received_at' then
        raise exception 'Registro inválido' using errcode = '22023';
    end if;
    incoming := jsonb_populate_record(null::public.learning_microinteractions, p_record);
    if incoming.student_id is null or incoming.student_id is distinct from auth.uid()
        or not sigma_authz.profile_active(incoming.student_id)
        or not exists(select from public.students s where s.id = incoming.student_id and s.active
            and s.mode::text = incoming.mode) then
        raise exception 'Microinteracción no autorizada' using errcode = '42501';
    end if;
    if incoming.option_ids is not null and (
        exists(select from unnest(incoming.option_ids) as option_id where option_id !~ '^[a-z][a-z0-9_-]{0,79}$')
        or (select count(distinct option_id) from unnest(incoming.option_ids) as option_id) <> cardinality(incoming.option_ids)
    ) then raise exception 'Opciones inválidas' using errcode = '22023'; end if;
    if incoming.stage > 1 and (select count(*) from public.learning_microinteractions m
        where m.student_id = incoming.student_id and m.mode = incoming.mode and m.module_id = incoming.module_id
          and m.stage < incoming.stage and m.state in ('answered','skipped')) <> incoming.stage - 1 then
        raise exception 'Falta resolver una etapa previa' using errcode = '23514';
    end if;

    insert into public.learning_microinteractions as current_record (
        student_id,mode,module_id,stage,level_id,moment,dimension,definition_id,version,format,state,
        option_ids,presented_at,resolved_at
    ) values (
        incoming.student_id,incoming.mode,incoming.module_id,incoming.stage,incoming.level_id,incoming.moment,
        incoming.dimension,incoming.definition_id,incoming.version,incoming.format,incoming.state,
        incoming.option_ids,incoming.presented_at,incoming.resolved_at
    ) on conflict (student_id, mode, module_id, stage) do update set
        state = excluded.state, option_ids = excluded.option_ids, resolved_at = excluded.resolved_at,
        presented_at = least(current_record.presented_at, excluded.presented_at), received_at = clock_timestamp()
    where current_record.state = 'presented' and excluded.state in ('answered','skipped')
        and current_record.definition_id = excluded.definition_id and current_record.version = excluded.version
        and current_record.format = excluded.format;

    return query select m.* from public.learning_microinteractions m
        where m.student_id = incoming.student_id and m.mode = incoming.mode and m.module_id = incoming.module_id
          and m.stage = incoming.stage;
end $$;
revoke all on function public.sigma_save_microinteraction(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.sigma_save_microinteraction(jsonb) to authenticated;

commit;
