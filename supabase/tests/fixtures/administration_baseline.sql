-- Extend the identity fixture with the Auth attributes used by administration.
alter table public.students add column mode text not null default 'demo';
drop table pg_temp.students_before;
create temporary table students_before as table public.students;
alter table auth.users add column email text unique;
alter table auth.users add column raw_app_meta_data jsonb not null default '{}';
alter table auth.users add column encrypted_password text;
alter table auth.users add column email_confirmed_at timestamptz;
alter table auth.users add column banned_until timestamptz;
create table auth.mfa_factors(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id),
    factor_type text not null,status text not null);
create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id),
    factor_id uuid,aal text not null,created_at timestamptz not null default clock_timestamp());
create function auth.jwt() returns jsonb language sql stable set search_path = pg_catalog
as $$ select jsonb_build_object('session_id',auth.uid()) ||
    coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb) $$;
