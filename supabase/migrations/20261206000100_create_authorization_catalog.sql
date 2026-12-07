create schema sigma_authz;
revoke all on schema sigma_authz from public, anon, authenticated, service_role;

create table sigma_authz.roles (
    id uuid primary key default gen_random_uuid(),
    code text not null unique check (code ~ '^[a-z][a-z0-9_]*$'),
    label text not null check (btrim(label) <> ''),
    status text not null default 'active' check (status in ('active', 'inactive', 'archived'))
);

create table sigma_authz.permissions (
    id uuid primary key default gen_random_uuid(),
    code text not null unique check (code ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'),
    description text not null check (btrim(description) <> '')
);

create table sigma_authz.role_permissions (
    role_id uuid not null references sigma_authz.roles (id) on delete restrict,
    permission_id uuid not null references sigma_authz.permissions (id) on delete restrict,
    primary key (role_id, permission_id)
);

create index role_permissions_permission_id_idx on sigma_authz.role_permissions (permission_id);

create table sigma_authz.account_roles (
    account_id uuid not null references auth.users (id) on delete restrict,
    role_id uuid not null references sigma_authz.roles (id) on delete restrict,
    primary key (account_id, role_id)
);

create index account_roles_role_id_idx on sigma_authz.account_roles (role_id);

alter table sigma_authz.roles enable row level security;
alter table sigma_authz.permissions enable row level security;
alter table sigma_authz.role_permissions enable row level security;
alter table sigma_authz.account_roles enable row level security;

revoke all on all tables in schema sigma_authz from public, anon, authenticated, service_role;

insert into sigma_authz.roles (code, label) values
    ('superadministrador', 'Superadministrador'),
    ('docente', 'Docente'),
    ('tutor', 'Tutor'),
    ('estudiante', 'Estudiante'),
    ('investigador', 'Investigador');

comment on table sigma_authz.account_roles is
    'Role memberships only. Resource access requires a future server-side permission and context check.';
