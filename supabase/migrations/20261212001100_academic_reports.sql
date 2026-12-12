begin;
set local search_path = pg_catalog;
set local lock_timeout = '5s';

-- Match the administration RPC's serialization order before changing the catalog.
update sigma_authz.admin_lock set revision=revision+1 where singleton;
do $$
begin
    if exists (
        select from sigma_authz.role_permissions rp
        join sigma_authz.permissions p on p.id=rp.permission_id
        join sigma_authz.roles r on r.id=rp.role_id
        where not r.protected and (p.code='reports.export' or
            (p.code='progress.read' and (r.global_assignable or exists (
                select from sigma_authz.account_roles ar where ar.role_id=r.id
                    and ar.scope='global' and ar.revoked_at is null))))
    ) then
        raise exception 'Revisar los roles personalizados antes de habilitar los reportes globales';
    end if;
end $$;

update sigma_authz.permissions set implemented = true, delegable = true where code = 'reports.export';
insert into sigma_authz.permission_scopes (permission_id, scope)
select id, 'global' from sigma_authz.permissions where code in ('progress.read','reports.export');
insert into sigma_authz.role_permissions (role_id, permission_id)
select r.id, p.id from sigma_authz.roles r cross join sigma_authz.permissions p
where r.protected and p.code = 'reports.export';

-- An own-only role cannot convey any global permission, even for dual-scope codes.
create or replace function sigma_authz.check_role(p_actor uuid,p_role uuid) returns void
language plpgsql stable set search_path = pg_catalog as $$
begin
    if not exists(select from sigma_authz.roles where id=p_role and not protected) or exists(
        select from sigma_authz.role_permissions rp
        join sigma_authz.roles r on r.id=rp.role_id
        join sigma_authz.permission_scopes ps on ps.permission_id=rp.permission_id
        where rp.role_id=p_role and (ps.scope<>'global' or r.global_assignable)
            and not sigma_authz.can_delegate(p_actor,rp.permission_id,ps.scope)
    ) then raise exception 'El rol excede la delegación autorizada' using errcode='42501'; end if;
end $$;

create function sigma_authz.report_responses(p_responses jsonb) returns jsonb
language sql immutable set search_path = pg_catalog as $$
    select coalesce(jsonb_agg(jsonb_build_object(
        'questionId',r->'questionId','questionVersion',r->'questionVersion',
        'bankId',r->'bankId','bankVersion',r->'bankVersion','variantId',r->'variantId',
        'competency',r->'competency','content',r->'content','difficulty',r->'difficulty',
        'parameters',r->'parameters','attemptKind',r->'attemptKind',
        'sourceQuestionId',r->'sourceQuestionId','sourceDifficulty',r->'sourceDifficulty',
        'value',r->'value','correct',r->'correct','responseMs',r->'responseMs',
        'answer',r->'questionSnapshot'->'answer'
    ) order by ord),'[]'::jsonb)
    from jsonb_array_elements(case when jsonb_typeof(p_responses)='array'
        then p_responses else '[]'::jsonb end) with ordinality as evidence(r,ord);
$$;
revoke all on function sigma_authz.report_responses(jsonb) from public, anon, authenticated, service_role;

create function public.sigma_report_page(
    p_dataset text, p_mode text, p_code text default null, p_module text default null,
    p_from timestamptz default null, p_until timestamptz default null,
    p_cursor text default null, p_limit integer default 100, p_export boolean default false
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare actor uuid;
begin
    actor := sigma_authz.require_admin('progress.read');
    if p_export is true then perform sigma_authz.require_admin('reports.export'); end if;
    if p_mode is null or p_mode not in ('demo','pilot')
        or p_dataset is null or p_dataset not in ('participants','attempts','sessions','events','microinteractions')
        or coalesce(p_limit,0) not between 1 and 100 or length(p_cursor)>256
        or length(p_code)>128 or length(p_module)>100 or p_from>=p_until then
        raise exception 'Filtros del reporte inválidos' using errcode='22023';
    end if;
    if p_export is true then
        perform sigma_authz.record_action(actor,'reports.export',actor,p_mode || '/' || p_dataset);
    end if;

    return (
        with roster as not materialized (
            select s.id,s.code,s.active from public.students s
            where s.mode::text=p_mode and (p_code is null or upper(s.code)=upper(p_code))
        ), matching as (
            select s.id::text as key, jsonb_build_object('id',s.id,'code',s.code,'active',s.active) as item
            from roster s where p_dataset='participants'
            union all
            select a.id::text, jsonb_build_object('id',a.id,'student_id',s.id,'code',s.code,
                'module_id',a.module_id,'challenge_id',a.challenge_id,'challenge_version',a.challenge_version,
                'started_at',a.started_at,'completed_at',a.completed_at,'created_at',a.created_at,
                'responses',a.responses)
            from public.attempts a join roster s on s.id=a.student_id
            where p_dataset='attempts' and (p_module is null or a.module_id=p_module)
                and (p_from is null or a.completed_at>=p_from) and (p_until is null or a.completed_at<p_until)
            union all
            select l.id::text,jsonb_build_object('id',l.id,'student_id',s.id,'code',s.code,
                'module_id',l.module_id,'started_at',l.started_at,'completed_at',l.completed_at)
            from public.learning_sessions l join roster s on s.id=l.student_id
            where p_dataset='sessions' and (l.autonomy_mode is null or l.autonomy_mode=p_mode)
                and (p_module is null or l.module_id=p_module)
                and (p_from is null or l.started_at>=p_from) and (p_until is null or l.started_at<p_until)
            union all
            select e.id::text,jsonb_build_object('id',e.id,'session_id',l.id,'student_id',s.id,'code',s.code,
                'module_id',l.module_id,'kind',e.kind,'occurred_at',e.occurred_at,'received_at',e.received_at,
                'payload',jsonb_strip_nulls(jsonb_build_object(
                    'goal',e.payload->'goal','practiceMinutes',e.payload->'practiceMinutes','reviewMinutes',e.payload->'reviewMinutes',
                    'goalAssessment',e.payload->'goalAssessment','reflection',e.payload->'reflection',
                    'attemptId',e.payload->'attemptId','attemptKind',e.payload->'attemptKind')))
            from public.learning_session_events e join public.learning_sessions l on l.id=e.session_id
            join roster s on s.id=l.student_id
            where p_dataset='events' and l.autonomy_mode=p_mode and (p_module is null or l.module_id=p_module)
                and (p_from is null or e.occurred_at>=p_from) and (p_until is null or e.occurred_at<p_until)
            union all
            select s.id::text || ':' || m.module_id || ':' || m.stage,
                jsonb_build_object('code',s.code,'student_id',s.id,'mode',m.mode,'module_id',m.module_id,
                    'stage',m.stage,'level_id',m.level_id,'moment',m.moment,'dimension',m.dimension,
                    'definition_id',m.definition_id,'version',m.version,'format',m.format,'state',m.state,
                    'option_ids',m.option_ids,'presented_at',m.presented_at,'resolved_at',m.resolved_at,'received_at',m.received_at)
            from public.learning_microinteractions m join roster s on s.id=m.student_id
            where p_dataset='microinteractions' and m.mode=p_mode and (p_module is null or m.module_id=p_module)
                and (p_from is null or m.presented_at>=p_from) and (p_until is null or m.presented_at<p_until)
        ), page as (
            select key,item from matching where p_cursor is null or key collate "C">p_cursor collate "C"
            order by key collate "C" limit p_limit
        )
        select jsonb_build_object('rows',coalesce(jsonb_agg(case when p_dataset='attempts'
            then jsonb_set(item,'{responses}',sigma_authz.report_responses(item->'responses'))
            else item end order by key collate "C"),'[]'::jsonb),
            'cursor',case when count(*)=p_limit then max(key collate "C") end) from page
    );
end $$;

revoke all on function public.sigma_report_page(text,text,text,text,timestamptz,timestamptz,text,integer,boolean)
from public, anon, authenticated, service_role;
grant execute on function public.sigma_report_page(text,text,text,text,timestamptz,timestamptz,text,integer,boolean)
to authenticated;
commit;
