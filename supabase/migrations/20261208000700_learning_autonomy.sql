begin;
set local search_path = pg_catalog;
set local lock_timeout = '5s';

-- Reuse these fields if the deployed table already provides them.
alter table public.learning_sessions
    add column if not exists module_id text,
    add column if not exists started_at timestamptz,
    add column if not exists completed_at timestamptz,
    add column autonomy_mode text;

do $$
begin
    if (select count(*) from pg_attribute where attrelid = 'public.learning_sessions'::regclass
        and not attisdropped and (
            (attname = 'module_id' and atttypid in ('text'::regtype, 'varchar'::regtype))
            or (attname in ('started_at','completed_at') and atttypid = 'timestamptz'::regtype)
        )) <> 3 or exists (
            select from pg_attribute where attrelid = 'public.learning_sessions'::regclass
            and attnum > 0 and not attisdropped and attnotnull and not atthasdef
            and attidentity = '' and attgenerated = ''
            and attname not in ('id','student_id','module_id','started_at','autonomy_mode')
        ) or exists (
            select from pg_attribute where attrelid = 'public.learning_sessions'::regclass
            and attname = 'completed_at' and attnotnull
        ) then
        raise exception 'Revisar el contrato desplegado de learning_sessions antes de aplicar 00700';
    end if;
end $$;

alter table public.learning_sessions add constraint learning_sessions_autonomy_shape check (
    autonomy_mode is null or (
        autonomy_mode in ('demo','pilot') and module_id is not null and length(btrim(module_id)) between 1 and 100
        and started_at is not null and (completed_at is null or completed_at >= started_at)
    )
);

create table public.learning_session_events (
    id uuid primary key,
    session_id uuid not null references public.learning_sessions(id) on delete restrict,
    kind text not null check (kind in ('started','guide_opened','attempt_started','attempt_completed','finished')),
    occurred_at timestamptz not null,
    received_at timestamptz not null default clock_timestamp(),
    payload jsonb not null check (jsonb_typeof(payload) = 'object')
);
create index learning_session_events_session_idx on public.learning_session_events(session_id);
create unique index learning_session_events_attempt_idx on public.learning_session_events(session_id, kind, (payload->>'attemptId'))
where kind in ('attempt_started','attempt_completed');
create unique index learning_session_events_completed_attempt_idx on public.learning_session_events ((payload->>'attemptId'))
where kind = 'attempt_completed';
alter table public.learning_session_events enable row level security;
revoke all on public.learning_session_events from public, anon, authenticated, service_role;
grant select on public.learning_session_events to authenticated;
create policy learning_session_events_read_own on public.learning_session_events for select to authenticated
using (exists (select from public.learning_sessions s
    where s.id = learning_session_events.session_id and s.student_id = (select auth.uid())));

-- Legacy clients keep their existing RLS paths. New sessions are written via the validated RPC.
create policy learning_sessions_autonomy_read_mode on public.learning_sessions as restrictive
for select to authenticated using (autonomy_mode is null or exists (
    select from public.students student where student.id = learning_sessions.student_id
        and student.mode::text = learning_sessions.autonomy_mode
));
create policy learning_sessions_autonomy_insert_rpc on public.learning_sessions as restrictive
for insert to authenticated with check (autonomy_mode is null);
create policy learning_sessions_autonomy_update_rpc on public.learning_sessions as restrictive
for update to authenticated using (autonomy_mode is null) with check (autonomy_mode is null);

create function public.sigma_record_learning_event(
    p_student uuid, p_session uuid, p_module text, p_mode text,
    p_event uuid, p_kind text, p_at timestamptz, p_payload jsonb
) returns uuid
language plpgsql security definer set search_path = pg_catalog as $$
declare
    existing public.learning_sessions%rowtype;
    replay public.learning_session_events%rowtype;
    attempt_id uuid;
begin
    if p_student is distinct from auth.uid() or not sigma_authz.profile_active(p_student)
        or not exists (select from public.students s where s.id = p_student and s.active and s.mode::text = p_mode) then
        raise exception 'Sesión no autorizada' using errcode = '42501';
    end if;
    if p_session is null or p_event is null or p_at is null or not isfinite(p_at)
        or p_module is null or length(btrim(p_module)) not between 1 and 100
        or p_kind is null or jsonb_typeof(p_payload) is distinct from 'object' then
        raise exception 'Evento inválido' using errcode = '22023';
    end if;

    case p_kind
    when 'started' then
        if p_payload - array['goal','practiceMinutes','reviewMinutes'] <> '{}'::jsonb
            or jsonb_typeof(p_payload->'goal') is distinct from 'string'
            or length(btrim(p_payload->>'goal')) not between 1 and 1000
            or jsonb_typeof(p_payload->'practiceMinutes') is distinct from 'number'
            or coalesce(p_payload->>'practiceMinutes','') !~ '^[0-9]{1,3}$'
            or (p_payload->>'practiceMinutes')::integer > 240
            or jsonb_typeof(p_payload->'reviewMinutes') is distinct from 'number'
            or coalesce(p_payload->>'reviewMinutes','') !~ '^[0-9]{1,3}$'
            or (p_payload->>'reviewMinutes')::integer > 240 then
            raise exception 'Plan inválido' using errcode = '22023';
        end if;
        insert into public.learning_sessions (id, student_id, module_id, autonomy_mode, started_at, completed_at)
        values (p_session, p_student, p_module, p_mode, p_at, null) on conflict (id) do nothing;
    when 'finished' then
        if p_payload - array['goalAssessment','reflection'] <> '{}'::jsonb
            or coalesce(p_payload->>'goalAssessment','') not in ('achieved','partial','not_achieved')
            or jsonb_typeof(p_payload->'reflection') is distinct from 'string'
            or length(btrim(p_payload->>'reflection')) not between 1 and 3000 then
            raise exception 'Cierre inválido' using errcode = '22023';
        end if;
    when 'guide_opened' then
        if p_payload <> '{}'::jsonb then raise exception 'Consulta inválida' using errcode = '22023'; end if;
    when 'attempt_started', 'attempt_completed' then
        if p_payload - array['attemptId','attemptKind'] <> '{}'::jsonb
            or coalesce(p_payload->>'attemptKind','') not in ('first','retry','transfer')
            or jsonb_typeof(p_payload->'attemptId') is distinct from 'string' then
            raise exception 'Referencia de intento inválida' using errcode = '22023';
        end if;
        attempt_id := (p_payload->>'attemptId')::uuid;
        if attempt_id::text <> p_payload->>'attemptId' then raise exception 'UUID de intento inválido' using errcode = '22023'; end if;
    else raise exception 'Tipo de evento inválido' using errcode = '22023';
    end case;

    select * into existing from public.learning_sessions where id = p_session for update;
    if not found or existing.student_id is distinct from p_student or existing.autonomy_mode is distinct from p_mode
        or existing.module_id is distinct from p_module then
        raise exception 'Sesión no autorizada' using errcode = '42501';
    end if;
    select * into replay from public.learning_session_events where id = p_event;
    if found then
        if (replay.session_id, replay.kind, replay.occurred_at, replay.payload) is distinct from
            (p_session, p_kind, p_at, p_payload) then
            raise exception 'UUID de evento en conflicto' using errcode = '23505';
        end if;
        return p_event;
    end if;
    if existing.completed_at is not null or p_at < existing.started_at or
        (p_kind = 'started' and (p_at <> existing.started_at or exists (
            select from public.learning_session_events where session_id = p_session and kind = 'started'
        ))) then
        raise exception 'Transición de sesión inválida' using errcode = '23514';
    end if;
    if p_kind = 'attempt_completed' then
        if not exists (select from public.learning_session_events e where e.session_id = p_session
            and e.kind = 'attempt_started' and e.payload = p_payload and e.occurred_at <= p_at) then
            raise exception 'El intento no inició en esta sesión' using errcode = '23514';
        end if;
        if not exists (select from public.attempts a where a.id = attempt_id
            and a.student_id = p_student and a.module_id = p_module
            and a.started_at >= existing.started_at and a.completed_at <= p_at
            and coalesce(a.responses->0->>'attemptKind', p_payload->>'attemptKind') = p_payload->>'attemptKind') then
            raise exception 'El intento todavía no está disponible en la cuenta' using errcode = '23503';
        end if;
    end if;
    if p_kind = 'finished' then
        if exists (select from public.learning_session_events e where e.session_id = p_session and e.occurred_at > p_at) then
            raise exception 'El cierre es anterior a la actividad registrada' using errcode = '23514';
        end if;
        update public.learning_sessions set completed_at = p_at where id = p_session;
    end if;
    insert into public.learning_session_events (id, session_id, kind, occurred_at, payload)
    values (p_event, p_session, p_kind, p_at, p_payload);
    return p_event;
end $$;

revoke all on function public.sigma_record_learning_event(uuid,uuid,text,text,uuid,text,timestamptz,jsonb)
from public, anon, authenticated, service_role;
grant execute on function public.sigma_record_learning_event(uuid,uuid,text,text,uuid,text,timestamptz,jsonb)
to authenticated;
commit;
