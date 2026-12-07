-- Apply after student_owned_rls_baseline.sql in a disposable PostgreSQL 17 database.
create role service_role nologin bypassrls;
create table auth.users (id uuid primary key);
insert into auth.users (id) values
    ('00000000-0000-4000-8000-000000000001'),
    ('00000000-0000-4000-8000-000000000002'),
    ('00000000-0000-4000-8000-000000000003');

alter table public.students add column code text;
update public.students set code = case when id = '00000000-0000-4000-8000-000000000001'
    then 'FIXTURE-A' else 'FIXTURE-B' end;
alter table public.students alter column code set not null;

-- Refresh the inherited Step 39 snapshot after extending the local fixture.
drop table pg_temp.students_before;
create temporary table students_before as table public.students;
