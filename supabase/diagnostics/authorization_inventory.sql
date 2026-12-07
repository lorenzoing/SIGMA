-- SIGMA · Paso 36. Pegar el script completo en Supabase SQL Editor.
-- Exportar el resultado del SELECT. total_rows permite detectar truncamiento.
-- El detalle JSON conserva los metadatos sin valores de filas ni cuerpos de rutinas.
-- Los conteos exactos se limitan a public.students, attempts y learning_sessions.
-- Cambiar section_filter o schema_filter para acotar la exportación. Si el
-- editor limita las filas, usar page_size y recorrer page_offset desde cero.

BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY;

WITH
settings AS (
    SELECT NULL::text AS section_filter, NULL::text AS schema_filter,
           NULL::integer AS page_size, 0::integer AS page_offset,
           current_setting('server_version_num')::integer AS server_version_num,
           nullif(current_setting('pgrst.db_schemas', true), '') AS api_schemas,
           current_setting('standard_conforming_strings') = 'on' AS standard_strings
),
namespaces AS (
    SELECT n.*, n.nspname ~ '^pg_' OR n.nspname = 'information_schema' AS system_schema
    FROM pg_catalog.pg_namespace n
),
roles AS (
    SELECT oid, rolname, rolsuper, rolbypassrls, rolcanlogin, rolinherit
    FROM pg_catalog.pg_roles
),
targets(schema_name, table_name) AS (
    VALUES ('public', 'students'), ('public', 'attempts'), ('public', 'learning_sessions')
),
relations AS (
    SELECT c.oid, c.relname, c.relnamespace, c.relowner, c.relacl, c.relkind,
           c.relrowsecurity, c.relforcerowsecurity, c.reltuples, c.relispartition,
           c.reloptions, n.nspname AS schema_name,
           t.table_name IS NOT NULL AS focus
    FROM pg_catalog.pg_class c
    JOIN namespaces n ON n.oid = c.relnamespace AND NOT n.system_schema
    LEFT JOIN targets t ON t.schema_name = n.nspname AND t.table_name = c.relname
    WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f')
),
columns AS (
    SELECT r.oid AS relation_oid, r.schema_name, r.relname, r.focus, a.attnum,
           a.attname, a.attacl, a.atttypid, a.atttypmod, a.attnotnull, a.attcollation,
           a.attidentity, a.attgenerated, d.adbin
    FROM relations r
    JOIN pg_catalog.pg_attribute a ON a.attrelid = r.oid AND a.attnum > 0 AND NOT a.attisdropped
    LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
),
constraints AS (
    SELECT c.*, r.schema_name, r.relname, r.focus
    FROM pg_catalog.pg_constraint c
    JOIN relations r ON r.oid = c.conrelid
),
policies AS (
    SELECT p.*, r.schema_name, r.relname, r.focus
    FROM pg_catalog.pg_policy p
    JOIN relations r ON r.oid = p.polrelid
),
indexes AS (
    SELECT i.*, r.schema_name, r.relname, r.focus, c.relname AS index_name, m.amname
    FROM pg_catalog.pg_index i
    JOIN relations r ON r.oid = i.indrelid
    JOIN pg_catalog.pg_class c ON c.oid = i.indexrelid
    JOIN pg_catalog.pg_am m ON m.oid = c.relam
),
routines AS (
    SELECT p.oid, n.oid AS schema_oid, n.nspname AS schema_name, p.proname,
           pg_catalog.oidvectortypes(p.proargtypes) AS input_types,
           p.proowner, p.proacl, p.prokind, p.prosecdef, p.provolatile, p.proretset,
           p.prorettype, l.lanname,
           EXISTS (SELECT FROM unnest(p.proconfig) AS option(value)
                   WHERE option.value LIKE 'search_path=%') AS has_local_search_path,
           COALESCE(n.nspname = ANY(regexp_split_to_array(s.api_schemas, '[[:space:]]*,[[:space:]]*')), false)
               AS schema_in_visible_api_config
    FROM pg_catalog.pg_proc p
    JOIN namespaces n ON n.oid = p.pronamespace AND NOT n.system_schema
    JOIN pg_catalog.pg_language l ON l.oid = p.prolang
    CROSS JOIN settings s
    WHERE p.prokind IN ('f', 'p') OR p.prosecdef
),
view_options AS (
    SELECT r.oid,
           COALESCE(bool_or(o.option_value::boolean) FILTER (WHERE o.option_name = 'security_invoker'), false)
               AS security_invoker,
           COALESCE(bool_or(o.option_value::boolean) FILTER (WHERE o.option_name = 'security_barrier'), false)
               AS security_barrier,
           max(o.option_value) FILTER (WHERE o.option_name = 'check_option') AS check_option
    FROM relations r
    LEFT JOIN LATERAL pg_catalog.pg_options_to_table(r.reloptions) o
        ON o.option_name IN ('security_invoker', 'security_barrier', 'check_option')
    WHERE r.relkind IN ('v', 'm')
    GROUP BY r.oid
),
-- Los descompiladores de catálogo entrecomillan los literales de texto y los
-- identificadores inusuales. Procesar ambos en una pasada evita confundir un
-- apóstrofo dentro de un identificador con el delimitador de un literal.
-- Una comilla residual o un signo $ hacen que se omita toda la expresión.
raw_expressions(kind, object_oid, sub_id, field, sql_text) AS (
    SELECT 'column', relation_oid, attnum::integer, 'default_or_generated',
           pg_catalog.pg_get_expr(adbin, relation_oid) FROM columns WHERE adbin IS NOT NULL
    UNION ALL
    SELECT 'constraint', oid, 0, 'definition', pg_catalog.pg_get_constraintdef(oid) FROM constraints
    UNION ALL
    SELECT 'index', indexrelid, 0, 'definition', pg_catalog.pg_get_indexdef(indexrelid) FROM indexes
    UNION ALL
    SELECT 'policy', oid, 0, 'using', pg_catalog.pg_get_expr(polqual, polrelid) FROM policies WHERE polqual IS NOT NULL
    UNION ALL
    SELECT 'policy', oid, 0, 'with_check', pg_catalog.pg_get_expr(polwithcheck, polrelid)
    FROM policies WHERE polwithcheck IS NOT NULL
),
redacted_strings AS (
    SELECT e.kind, e.object_oid, e.sub_id, e.field,
           CASE WHEN s.standard_strings AND strpos(e.sql_text, '$') = 0 THEN
               regexp_replace(e.sql_text,
                   $rx$"(?:""|[^"])*"|(?<![[:alnum:]_])[eE]'(?:\\.|''|[^'\\])*'|'(?:''|[^'])*'$rx$,
                   '[literal]', 'g')
           END AS safe_text
    FROM raw_expressions e
    CROSS JOIN settings s
),
expressions AS (
    SELECT kind, object_oid, sub_id,
           jsonb_object_agg(field,
               CASE WHEN safe_text IS NULL OR strpos(safe_text, chr(39)) > 0 OR strpos(safe_text, chr(34)) > 0
                   THEN '[expresion omitida]'
               ELSE regexp_replace(safe_text,
                   $rx$(?<![[:alnum:]_])(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?(?![[:alnum:]_])$rx$,
                   '[numero]', 'g') END) AS detail
    FROM redacted_strings
    GROUP BY kind, object_oid, sub_id
),
acl_objects(kind, object_oid, sub_id, schema_oid, schema_name, object_name, subobject_name, focus, acl, raw_acl_null) AS (
    SELECT 'schema', n.oid, 0, n.oid, n.nspname, NULL::text, NULL::text, false,
           COALESCE(n.nspacl, pg_catalog.acldefault('n', n.nspowner)), n.nspacl IS NULL
    FROM namespaces n
    UNION ALL
    SELECT 'relation', oid, 0, relnamespace, schema_name, relname, NULL::text, focus,
           COALESCE(relacl, pg_catalog.acldefault('r', relowner)), relacl IS NULL
    FROM relations
    UNION ALL
    SELECT 'column', c.relation_oid, c.attnum::integer, r.relnamespace, c.schema_name, c.relname, c.attname, c.focus,
           c.attacl, c.attacl IS NULL
    FROM columns c JOIN relations r ON r.oid = c.relation_oid
    UNION ALL
    SELECT 'routine', oid, 0, schema_oid, schema_name, proname, input_types, false,
           COALESCE(proacl, pg_catalog.acldefault('f', proowner)), proacl IS NULL
    FROM routines
),
direct_acl AS (
    SELECT o.*, a.grantee, a.grantor, a.privilege_type, a.is_grantable
    FROM acl_objects o
    CROSS JOIN LATERAL pg_catalog.aclexplode(o.acl) a
),
effective_acl AS MATERIALIZED (
    SELECT o.kind, o.object_oid, o.sub_id, o.schema_name, o.object_name, o.subobject_name, o.focus,
           r.rolname, pg_catalog.has_schema_privilege(r.oid, o.schema_oid, 'USAGE') AS schema_usage,
           jsonb_agg(privilege.name ORDER BY privilege.name) AS privileges
    FROM acl_objects o
    CROSS JOIN roles r
    CROSS JOIN settings s
    CROSS JOIN LATERAL unnest(CASE o.kind
        WHEN 'schema' THEN ARRAY['USAGE', 'CREATE']
        WHEN 'relation' THEN ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']
             || CASE WHEN s.server_version_num >= 170000 THEN ARRAY['MAINTAIN'] ELSE ARRAY[]::text[] END
        WHEN 'column' THEN ARRAY['SELECT', 'INSERT', 'UPDATE', 'REFERENCES']
        WHEN 'routine' THEN ARRAY['EXECUTE']
    END) AS privilege(name)
    WHERE CASE o.kind
        WHEN 'schema' THEN pg_catalog.has_schema_privilege(r.oid, o.object_oid, privilege.name)
        WHEN 'relation' THEN pg_catalog.has_table_privilege(r.oid, o.object_oid, privilege.name)
        WHEN 'column' THEN pg_catalog.has_column_privilege(r.oid, o.object_oid, o.sub_id::smallint, privilege.name)
        WHEN 'routine' THEN pg_catalog.has_function_privilege(r.oid, o.object_oid, privilege.name)
    END
    GROUP BY o.kind, o.object_oid, o.sub_id, o.schema_name, o.object_name, o.subobject_name, o.focus,
             r.rolname, pg_catalog.has_schema_privilege(r.oid, o.schema_oid, 'USAGE')
),
-- Para conteos, no leer vistas, tablas externas, herencia tradicional ni
-- particiones externas. Omitir tablas con RLS activa para el ejecutor.
countable_relations AS MATERIALIZED (
    SELECT r.*,
           CASE
               WHEN r.relkind NOT IN ('r', 'p') THEN 'unsupported_relation'
               WHEN r.relkind = 'r' AND EXISTS (SELECT FROM pg_catalog.pg_inherits i WHERE i.inhparent = r.oid)
                   THEN 'traditional_inheritance'
               WHEN r.relkind = 'p' AND EXISTS (
                   SELECT FROM pg_catalog.pg_partition_tree(r.oid) tree
                   JOIN pg_catalog.pg_class child ON child.oid = tree.relid WHERE child.relkind = 'f'
               ) THEN 'foreign_partition'
               WHEN NOT pg_catalog.has_schema_privilege(r.relnamespace, 'USAGE') THEN 'schema_access_denied'
               WHEN NOT pg_catalog.has_table_privilege(r.oid, 'SELECT') THEN 'select_denied'
               WHEN pg_catalog.row_security_active(r.oid) THEN 'rls_filters_executor'
               ELSE 'ok'
           END AS count_status
    FROM relations r
    WHERE r.schema_name = 'public' OR (r.schema_name = 'auth' AND r.relname = 'users')
),
target_counts AS MATERIALIZED (
    SELECT t.schema_name, t.table_name, COALESCE(r.count_status, 'relation_missing') AS status,
           CASE WHEN r.count_status = 'ok' AND COALESCE(s.section_filter, '12_counts') = '12_counts'
                AND COALESCE(s.schema_filter, t.schema_name) = t.schema_name THEN
               pg_catalog.query_to_xml(format('SELECT pg_catalog.count(*) AS total FROM %I.%I', t.schema_name, t.table_name),
                   false, true, '')
           END AS counts
    FROM targets t
    LEFT JOIN countable_relations r ON r.schema_name = t.schema_name AND r.relname = t.table_name
    CROSS JOIN settings s
),
-- Las comparaciones sin FK se etiquetan como esperadas y solo se evalúan si
-- ambos extremos existen. No se presentan como restricciones declaradas.
expected_links(source_table, source_column, target_schema, target_table, target_column) AS (
    VALUES ('students', 'id', 'auth', 'users', 'id'),
           ('attempts', 'student_id', 'public', 'students', 'id'),
           ('learning_sessions', 'student_id', 'public', 'students', 'id'),
           ('attempts', 'learning_session_id', 'public', 'learning_sessions', 'id')
),
foreign_links AS (
    SELECT c.conname::text AS link_name, 'declared_fk'::text AS origin,
           c.schema_name, c.relname AS source_table, n.nspname::text AS target_schema,
           parent.relname::text AS target_table,
           c.conrelid AS source_oid, c.confrelid AS target_oid, c.conkey AS source_keys,
           c.confkey AS target_keys, c.conpfeqop AS eq_ops, c.confmatchtype::text AS match_type
    FROM constraints c
    JOIN pg_catalog.pg_class parent ON parent.oid = c.confrelid
    JOIN namespaces n ON n.oid = parent.relnamespace
    WHERE c.contype = 'f' AND c.focus
    UNION ALL
    SELECT e.source_column || ' -> ' || e.target_schema || '.' || e.target_table || '.' || e.target_column,
           'expected_link', 'public', e.source_table, e.target_schema, e.target_table,
           src.oid, dst.oid, ARRAY[sc.attnum], ARRAY[dc.attnum], ARRAY[op.oid], 's'
    FROM expected_links e
    LEFT JOIN relations src ON src.schema_name = 'public' AND src.relname = e.source_table
    LEFT JOIN relations dst ON dst.schema_name = e.target_schema AND dst.relname = e.target_table
    LEFT JOIN columns sc ON sc.relation_oid = src.oid AND sc.attname = e.source_column
    LEFT JOIN columns dc ON dc.relation_oid = dst.oid AND dc.attname = e.target_column
    LEFT JOIN pg_catalog.pg_operator op ON op.oprnamespace = 'pg_catalog'::regnamespace
        AND op.oprname = '=' AND op.oprleft = dc.atttypid AND op.oprright = sc.atttypid
    WHERE NOT EXISTS (
        SELECT FROM constraints c WHERE c.contype = 'f' AND c.conrelid = src.oid AND c.confrelid = dst.oid
            AND c.conkey = ARRAY[sc.attnum] AND c.confkey = ARRAY[dc.attnum]
    )
),
link_checks AS (
    SELECT f.*, CASE
               WHEN f.source_oid IS NULL OR f.target_oid IS NULL THEN 'relation_missing'
               WHEN dst.oid IS NULL OR src.oid IS NULL THEN 'schema_outside_count_scope'
               WHEN parts.missing_column THEN 'column_missing'
               WHEN dst.count_status <> 'ok' OR src.count_status <> 'ok' THEN 'source_or_target_not_countable'
               WHEN f.match_type NOT IN ('s', 'f') OR parts.safe_comparison IS NOT TRUE THEN 'unsupported_comparison'
               ELSE 'ok'
           END AS status,
           src.count_status AS source_status, dst.count_status AS target_status,
           parts.nonnull_all, parts.nonnull_any, parts.parent_match
    FROM foreign_links f
    LEFT JOIN countable_relations src ON src.oid = f.source_oid
    LEFT JOIN countable_relations dst ON dst.oid = f.target_oid
    CROSS JOIN LATERAL (
        SELECT bool_or(sc.attnum IS NULL OR dc.attnum IS NULL) AS missing_column,
               bool_and(COALESCE(op.oprname = '=' AND op.oprnamespace = 'pg_catalog'::regnamespace
                   AND sc.atttypid = ANY(ARRAY['uuid','int2','int4','int8','text','varchar','bpchar','numeric']::regtype[])
                   AND dc.atttypid = ANY(ARRAY['uuid','int2','int4','int8','text','varchar','bpchar','numeric']::regtype[])
                   AND sc.attcollation = dc.attcollation
                   AND (f.target_schema <> 'auth' OR (f.target_table = 'users' AND dc.attname = 'id'))
                   AND sc.attname !~* '(password|passwd|token|credential|secret|response|answer|encryption)'
                   AND dc.attname !~* '(password|passwd|token|credential|secret|response|answer|encryption)', false)
               ) AS safe_comparison,
               string_agg(format('src.%I IS NOT NULL', sc.attname), ' AND ' ORDER BY k.ordinality)
                   FILTER (WHERE sc.attnum IS NOT NULL) AS nonnull_all,
               string_agg(format('src.%I IS NOT NULL', sc.attname), ' OR ' ORDER BY k.ordinality)
                   FILTER (WHERE sc.attnum IS NOT NULL) AS nonnull_any,
               string_agg(format('dst.%I OPERATOR(pg_catalog.=) src.%I', dc.attname, sc.attname), ' AND ' ORDER BY k.ordinality)
                   FILTER (WHERE sc.attnum IS NOT NULL AND dc.attnum IS NOT NULL) AS parent_match
        FROM unnest(f.source_keys, f.target_keys, f.eq_ops) WITH ORDINALITY k(src_key, dst_key, eq_op, ordinality)
        LEFT JOIN columns sc ON sc.relation_oid = f.source_oid AND sc.attnum = k.src_key
        LEFT JOIN columns dc ON dc.relation_oid = f.target_oid AND dc.attnum = k.dst_key
        LEFT JOIN pg_catalog.pg_operator op ON op.oid = k.eq_op
    ) parts
),
orphan_counts AS MATERIALIZED (
    SELECT f.*,
           CASE WHEN f.status = 'ok' AND COALESCE(s.section_filter, '13_orphans') = '13_orphans'
                AND COALESCE(s.schema_filter, f.schema_name) = f.schema_name THEN
               pg_catalog.query_to_xml(format(
                   'SELECT pg_catalog.count(*) FILTER (WHERE (%s) AND NOT EXISTS (SELECT 1 FROM %I.%I dst WHERE %s)) AS orphans,
                           pg_catalog.count(*) FILTER (WHERE %s AND (%s) AND NOT (%s)) AS partial_null_match_full FROM %I.%I src',
                   f.nonnull_all, f.target_schema, f.target_table, f.parent_match,
                   CASE WHEN f.match_type = 'f' THEN 'TRUE' ELSE 'FALSE' END,
                   f.nonnull_any, f.nonnull_all, f.schema_name, f.source_table), false, true, '')
           END AS counts
    FROM link_checks f
    CROSS JOIN settings s
),
report(section, schema_name, object_name, subobject_name, principal, focus, detail) AS (
    SELECT '00_run', NULL::text, NULL::text, NULL::text, current_user::text, false,
           jsonb_build_object('captured_at', transaction_timestamp(), 'postgres_version_num', s.server_version_num,
               'transaction_read_only', current_setting('transaction_read_only') = 'on',
               'api_schemas_visible_in_session', CASE WHEN s.api_schemas IS NULL THEN NULL
                   ELSE to_jsonb(regexp_split_to_array(s.api_schemas, '[[:space:]]*,[[:space:]]*')) END,
               'api_exposure_verified', false,
               'scope', 'All schemas and schema ACLs; relations and routines exclude pg_* and information_schema',
               'effective_acl', 'Only nonempty roles are emitted; schema USAGE and RLS must also be considered',
               'redaction', 'String and numeric literals and quoted identifiers replaced in expressions; ambiguous expressions omitted; no routine bodies')
    FROM settings s
    UNION ALL
    SELECT '01_schemas', n.nspname, NULL, NULL, NULL, false,
           jsonb_build_object('owner', pg_catalog.pg_get_userbyid(n.nspowner), 'system_schema', n.system_schema)
    FROM namespaces n
    UNION ALL
    SELECT '02_relations', r.schema_name, r.relname, NULL, NULL, r.focus,
           jsonb_build_object('kind', CASE r.relkind WHEN 'r' THEN 'table' WHEN 'p' THEN 'partitioned_table'
               WHEN 'v' THEN 'view' WHEN 'm' THEN 'materialized_view' WHEN 'f' THEN 'foreign_table' END,
               'owner', pg_catalog.pg_get_userbyid(r.relowner), 'rls_enabled', r.relrowsecurity,
               'force_rls', r.relforcerowsecurity, 'rls_active_for_executor', pg_catalog.row_security_active(r.oid),
               'is_partition', r.relispartition, 'estimated_rows', CASE WHEN r.reltuples >= 0 THEN r.reltuples END)
    FROM relations r
    UNION ALL
    SELECT '03_columns', c.schema_name, c.relname, c.attname, NULL, c.focus,
           jsonb_build_object('position', c.attnum, 'type', pg_catalog.format_type(c.atttypid, c.atttypmod),
               'not_null', c.attnotnull, 'identity', nullif(c.attidentity::text, ''),
               'generated', nullif(c.attgenerated::text, '')) || COALESCE(e.detail, '{}'::jsonb)
    FROM columns c
    LEFT JOIN expressions e ON e.kind = 'column' AND e.object_oid = c.relation_oid AND e.sub_id = c.attnum
    UNION ALL
    SELECT '04_constraints', c.schema_name, c.relname, c.conname, NULL, c.focus,
           jsonb_build_object('kind', CASE c.contype WHEN 'p' THEN 'primary_key' WHEN 'f' THEN 'foreign_key'
               WHEN 'u' THEN 'unique' WHEN 'c' THEN 'check' WHEN 'x' THEN 'exclusion' ELSE c.contype::text END,
               'validated', c.convalidated, 'deferrable', c.condeferrable, 'initially_deferred', c.condeferred,
               'referenced_table', CASE WHEN parent.oid IS NOT NULL THEN format('%I.%I', n.nspname, parent.relname) END,
               'source_columns', ARRAY(SELECT a.attname FROM unnest(c.conkey) WITH ORDINALITY k(attnum, ord)
                   JOIN pg_catalog.pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum ORDER BY k.ord),
               'referenced_columns', ARRAY(SELECT a.attname FROM unnest(c.confkey) WITH ORDINALITY k(attnum, ord)
                   JOIN pg_catalog.pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.attnum ORDER BY k.ord))
               || COALESCE(e.detail, '{}'::jsonb)
    FROM constraints c
    LEFT JOIN pg_catalog.pg_class parent ON parent.oid = c.confrelid
    LEFT JOIN namespaces n ON n.oid = parent.relnamespace
    LEFT JOIN expressions e ON e.kind = 'constraint' AND e.object_oid = c.oid
    UNION ALL
    SELECT '05_indexes', i.schema_name, i.relname, i.index_name, NULL, i.focus,
           jsonb_build_object('method', i.amname, 'unique', i.indisunique, 'primary', i.indisprimary,
               'valid', i.indisvalid, 'ready', i.indisready, 'partial', i.indpred IS NOT NULL)
               || COALESCE(e.detail, '{}'::jsonb)
    FROM indexes i
    LEFT JOIN expressions e ON e.kind = 'index' AND e.object_oid = i.indexrelid
    UNION ALL
    SELECT '06_policies', p.schema_name, p.relname, p.polname, NULL, p.focus,
           jsonb_build_object('command', CASE p.polcmd WHEN '*' THEN 'ALL' WHEN 'r' THEN 'SELECT'
               WHEN 'a' THEN 'INSERT' WHEN 'w' THEN 'UPDATE' WHEN 'd' THEN 'DELETE' END,
               'permissive', p.polpermissive,
               'roles', ARRAY(SELECT CASE WHEN k.oid = 0 THEN 'PUBLIC' ELSE r.rolname::text END
                   FROM unnest(p.polroles) k(oid) LEFT JOIN roles r ON r.oid = k.oid ORDER BY 1),
               'using', e.detail -> 'using', 'with_check', e.detail -> 'with_check')
    FROM policies p
    LEFT JOIN expressions e ON e.kind = 'policy' AND e.object_oid = p.oid
    UNION ALL
    SELECT '07_acl_direct', o.schema_name, o.object_name, o.subobject_name,
           CASE WHEN o.grantee = 0 THEN 'PUBLIC' ELSE pg_catalog.pg_get_userbyid(o.grantee)::text END, o.focus,
           jsonb_build_object('kind', o.kind, 'privilege', o.privilege_type, 'grantable', o.is_grantable,
               'grantor', pg_catalog.pg_get_userbyid(o.grantor), 'acl_is_default', o.raw_acl_null)
    FROM direct_acl o
    UNION ALL
    SELECT '08_acl_effective', e.schema_name, e.object_name, e.subobject_name, e.rolname, e.focus,
           jsonb_build_object('kind', e.kind, 'privileges', e.privileges, 'schema_usage', e.schema_usage)
    FROM effective_acl e
    UNION ALL
    SELECT '09_roles', NULL, NULL, NULL, r.rolname, false,
           jsonb_build_object('bypass_rls', r.rolbypassrls, 'superuser', r.rolsuper,
               'can_login', r.rolcanlogin, 'inherit', r.rolinherit,
               'memberships', COALESCE((SELECT jsonb_agg(jsonb_build_object('role', parent.rolname,
                   'admin', m.admin_option, 'inherit', to_jsonb(m) -> 'inherit_option',
                   'set_role', to_jsonb(m) -> 'set_option') ORDER BY parent.rolname)
                   FROM pg_catalog.pg_auth_members m JOIN roles parent ON parent.oid = m.roleid
                   WHERE m.member = r.oid), '[]'::jsonb))
    FROM roles r
    UNION ALL
    SELECT '10_routines', p.schema_name, p.proname, p.input_types, NULL, false,
           jsonb_build_object('owner', pg_catalog.pg_get_userbyid(p.proowner), 'kind', p.prokind,
               'language', p.lanname, 'security_definer', p.prosecdef, 'volatility', p.provolatile,
               'local_search_path_present', p.has_local_search_path, 'returns_set', p.proretset,
               'return_type', pg_catalog.format_type(p.prorettype, NULL),
               'rpc_candidate', p.prokind = 'f' AND (p.schema_in_visible_api_config OR p.schema_name = 'public'),
               'schema_in_visible_api_config', p.schema_in_visible_api_config,
               'public_acl_execute', EXISTS (SELECT FROM direct_acl a WHERE a.kind = 'routine'
                   AND a.object_oid = p.oid AND a.grantee = 0 AND a.privilege_type = 'EXECUTE'))
    FROM routines p
    UNION ALL
    SELECT '11_views', r.schema_name, r.relname, NULL, NULL, r.focus,
           jsonb_build_object('owner', pg_catalog.pg_get_userbyid(r.relowner), 'materialized', r.relkind = 'm',
               'security_invoker', CASE WHEN r.relkind = 'v' THEN o.security_invoker END,
               'security_barrier', CASE WHEN r.relkind = 'v' THEN o.security_barrier END,
               'check_option', o.check_option, 'dependencies', ARRAY(
                   SELECT DISTINCT format('%I.%I', n.nspname, source.relname)
                   FROM pg_catalog.pg_rewrite rw
                   JOIN pg_catalog.pg_depend d ON d.classid = 'pg_catalog.pg_rewrite'::regclass AND d.objid = rw.oid
                       AND d.refclassid = 'pg_catalog.pg_class'::regclass AND d.refobjid <> r.oid
                   JOIN pg_catalog.pg_class source ON source.oid = d.refobjid
                   JOIN namespaces n ON n.oid = source.relnamespace
                   WHERE rw.ev_class = r.oid ORDER BY 1))
    FROM relations r
    JOIN view_options o ON o.oid = r.oid
    UNION ALL
    SELECT '12_counts', c.schema_name, c.table_name, NULL, NULL, true,
           jsonb_build_object('status', c.status, 'rows', ((xpath('/row/total/text()', c.counts))[1]::text)::bigint)
    FROM target_counts c
    UNION ALL
    SELECT '13_orphans', c.schema_name, c.source_table, c.link_name, NULL, true,
           jsonb_build_object('origin', c.origin, 'target', format('%I.%I', c.target_schema, c.target_table),
               'status', c.status, 'source_status', c.source_status, 'target_status', c.target_status,
               'match', CASE c.match_type WHEN 's' THEN 'SIMPLE' WHEN 'f' THEN 'FULL' ELSE c.match_type END,
               'orphans', ((xpath('/row/orphans/text()', c.counts))[1]::text)::bigint,
               'partial_null_match_full', ((xpath('/row/partial_null_match_full/text()', c.counts))[1]::text)::bigint)
    FROM orphan_counts c
)
SELECT section, schema_name, object_name, subobject_name, principal, focus, detail,
       count(*) OVER () AS total_rows
FROM report
CROSS JOIN settings s
WHERE (s.section_filter IS NULL OR report.section = s.section_filter)
  AND (s.schema_filter IS NULL OR report.schema_name IS NULL OR report.schema_name = s.schema_filter)
ORDER BY section, focus DESC, schema_name, object_name, subobject_name, principal, detail::text
LIMIT (SELECT page_size FROM settings)
OFFSET (SELECT page_offset FROM settings);

COMMIT;
