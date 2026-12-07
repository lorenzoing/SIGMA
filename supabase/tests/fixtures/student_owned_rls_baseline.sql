-- Use a fresh disposable PostgreSQL 17 instance. These are synthetic profiles.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create function auth.uid() returns uuid language sql stable set search_path = pg_catalog
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;

create table public.students (id uuid primary key, active boolean not null);
create table public.attempts (
    id uuid primary key,
    student_id uuid not null references public.students(id),
    module_id text not null default 'fixture-module',
    challenge_id text not null default 'fixture-challenge',
    challenge_version integer not null default 1,
    started_at timestamptz not null default '2026-01-01T10:00:00Z',
    completed_at timestamptz not null default '2026-01-01T10:01:00Z',
    responses jsonb not null default '[]',
    created_at timestamptz not null default now()
);
create table public.learning_sessions (
    id uuid primary key,
    student_id uuid not null references public.students(id),
    marker text not null default 'original'
);

alter table public.students enable row level security;
alter table public.attempts enable row level security;
alter table public.learning_sessions enable row level security;
grant select on public.students to authenticated;
grant select, insert on public.attempts to authenticated;
grant select, insert, update on public.learning_sessions to authenticated;

create policy students_read_own on public.students for select to authenticated
using (id = (select auth.uid()) and active);
create policy attempts_read_own on public.attempts for select to authenticated
using (student_id in (select id from public.students));
create policy attempts_insert_own on public.attempts for insert to authenticated
with check (student_id in (select id from public.students));
create policy sessions_read_own on public.learning_sessions for select to authenticated
using (student_id in (select id from public.students));
create policy sessions_insert_own on public.learning_sessions for insert to authenticated
with check (student_id in (select id from public.students));
create policy sessions_update_own on public.learning_sessions for update to authenticated
using (student_id in (select id from public.students))
with check (student_id in (select id from public.students));

insert into public.students values
    ('00000000-0000-4000-8000-000000000001', true),
    ('00000000-0000-4000-8000-000000000002', true);
insert into public.attempts (id, student_id, responses) values
    ('00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001',
        '[{"questionId":"q1","competency":"interpretacion","value":3.25,"correct":true,"responseMs":500}]'),
    ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000002', '[]');
insert into public.learning_sessions (id, student_id) values
    ('00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000001'),
    ('00000000-0000-4000-8000-000000000022', '00000000-0000-4000-8000-000000000002');

create temporary table students_before as table public.students;
create temporary table attempts_before as table public.attempts;
create temporary table sessions_before as table public.learning_sessions;
