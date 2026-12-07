# Paso 44 · Identidad y autorización contextual

## Modelo implementado

| Relación | Invariante |
| --- | --- |
| `auth.users` → `public.profiles` → `public.students` | El perfil general conserva el UUID de Auth. El código estable se valida con unicidad sin distinguir mayúsculas. `students` conserva sus filas y pasa a referenciar el perfil general mediante el mismo UUID. |
| `sigma_authz.roles` ↔ `permissions` | `role_permissions` concede operaciones a roles. Los códigos iniciales son `superadmin`, `teacher`, `tutor`, `student` y `researcher`. Conservan los UUID del catálogo original. |
| `profiles` ↔ `roles` | `account_roles` registra cuenta, rol, ámbito, otorgante, vigencia y revocación. El índice parcial impide duplicar una asignación sin revocar para la misma cuenta, ámbito y rol. Una asignación vencida debe revocarse antes de registrar otra equivalente. |
| `permissions` → `permission_scopes` | Acepta solo los ámbitos configurados para cada capacidad implementada. La operación y el ámbito se evalúan a partir de una única asignación. |
| `sigma_authz.admin_audit_events` | Registra cambios del catálogo, asignaciones y estados de perfil dentro de la misma transacción. Guarda identificadores, cambios permitidos y principal de conexión. Los flujos administrativos deberán incorporar motivo y correlación de punta a punta antes de exponerse. |

El relleno importa únicamente filas de `students` cuyo UUID existe en `auth.users`, conserva su código y traduce el estado académico inicial a estado general. Se detiene si falta una identidad, un código no es válido, hay duplicados sin distinguir mayúsculas o el catálogo ya contiene asignaciones que requieren decidir su ámbito. El perfil académico, los intentos y las sesiones conservan sus filas e identificadores. El índice de código garantiza la unicidad. El índice parcial de asignaciones cubre la consulta por actor y ámbito. El índice completo por cuenta sirve a la referencia que incluye asignaciones revocadas.

## Permisos y frontera de acceso

- **Efectivo** · `profiles.read` con ámbito `own`, accesible mediante `SELECT` y RLS de `public.profiles`. Los perfiles activos importados reciben el rol `student` en ámbito propio. Los perfiles inactivos importados conservan esa asignación histórica sin acceso efectivo.
- **Propuestos** · `users.create`, `users.update`, `users.deactivate`, `roles.create`, `roles.update`, `roles.clone`, `roles.assign`, `roles.revoke`, `roles.deactivate`, `roles.archive`, `permissions.manage`, `questions.create`, `questions.update`, `questions.publish`, `progress.read`, `attempts.create`, `attempts.invalidate`, `tutor_links.create`, `tutor_links.revoke`, `reports.export` y `audit.read`. Todos quedan sin habilitar en el nuevo catálogo. La creación de intentos de v0.2.0 sigue regida por el Paso 39.
- **Ámbito global** · Está representado y probado internamente para operaciones sin objetivo individual. La migración carece de permisos operativos globales. Los ámbitos de estudiantes vinculados, grupo, institución e investigación quedan pendientes de relaciones tipadas y políticas de acceso.

`sigma_authz.is_allowed` consulta al actor mediante `auth.uid()`, estado del perfil y rol, permiso implementado, ámbito, vigencia y revocación. `sigma_authz.can_read_own_profile` fija la operación y el ámbito que usa RLS. Es la única función privilegiada que puede invocar `authenticated`. Tiene `search_path` fijo, referencias calificadas y un argumento de perfil que debe coincidir con el actor. Las tablas privadas y las funciones genéricas quedan fuera del acceso directo de los clientes. En la configuración de Data API, mantener `sigma_authz` fuera de los esquemas expuestos. [Seguridad de funciones Supabase](https://supabase.com/docs/guides/database/functions)

La creación, edición, clonación y cambio de estado de roles se pueden representar mediante operaciones privadas y transaccionales sobre el catálogo. La marca `protected` identifica el rol reservado. No concede privilegios por sí sola. La operación de delegación, su límite por ámbito y la defensa transaccional del último superadministrador efectivo se implementarán antes de habilitar la administración. La asignación administrativa exige un actor distinto del destinatario y los clientes carecen de escritura en el catálogo.

## Orden de migraciones y reconciliación

1. **Entorno desechable nuevo:** preparar el esquema base (fixture local), aplicar `00100` → `00200` → `00300` y ejecutar las aserciones. `00300` requiere el catálogo y los nombres de políticas del Paso 39.
2. **Supabase desplegado:** según el investigador, `00200` ya se aplicó manualmente y el catálogo `00100` falta. En una fase autorizada, cotejar el inventario desplegado y consultar el historial de migraciones. Verificar que las cinco políticas del Paso 39 y la de `students` coincidan con las esperadas, además de los privilegios. Si la versión `00200` falta en el historial pese a estar aplicada, reconciliar solo su marca de aplicación mediante el procedimiento oficial, con autorización separada. Mantener intacto el archivo `00200`. [Historial de migraciones de Supabase](https://supabase.com/docs/guides/deployment/database-migrations)
3. **Aplicación posterior:** después de reconciliar el historial y confirmar el respaldo, aplicar `00100` y luego `00300` por el procedimiento autorizado para versiones pendientes. La secuencia reproduce localmente el estado donde `00200` ya existía. Contrastar UUID, conteos, políticas y concesiones. Ante discrepancias, detenerse, resolver la causa y conservar el historial tal como quedó. El Paso 44 no ejecutó sincronización ni reparación remota.

## Pruebas y riesgos pendientes

Para reproducir las pruebas con `psql`, usar una instancia desechable vacía de PostgreSQL 17. Los archivos comparten sesión por las tablas temporales. Definir `$sigmaTestPort` y `$sigmaTestDb` para ese entorno.

```powershell
psql -h 127.0.0.1 -p $sigmaTestPort -U postgres -d $sigmaTestDb -v ON_ERROR_STOP=1 -f supabase/tests/fixtures/student_owned_rls_baseline.sql -f supabase/tests/fixtures/identity_baseline.sql -f supabase/migrations/20261206000100_create_authorization_catalog.sql -f supabase/migrations/20261206000200_harden_student_owned_rls.sql -f supabase/migrations/20261206000300_identity_and_contextual_authorization.sql -f supabase/tests/identity_contextual_authorization.sql -f supabase/tests/student_owned_rls.sql
```

En PostgreSQL 17.5 en memoria, con Auth simulado, pasaron los órdenes `00100 → 00200 → 00300` y `00200 → 00100 → 00300`. Las pruebas cubrieron aislamiento, roles múltiples y personalizados, clonación, asignaciones duplicadas, vigencia, revocación, perfil inactivo, autoasignación y combinación de ámbitos. También pasaron las 37 pruebas de `npm test`. La prueba con PostgREST y cuentas separadas en Supabase real permanece pendiente. Las verificaciones funcionales del investigador tras el Paso 39 corresponden a v0.2.0.

Las operaciones nuevas deciden la revocación a partir de los datos vigentes en cada sentencia posterior al cambio confirmado. La aplicación publicada conserva su contrato anterior y las políticas del Paso 39 siguen usando `students.active`. Una desactivación general futura deberá coordinar ambos estados antes de habilitar cuentas administrativas. Los datos ya descargados conservan su riesgo local. Quedan pendientes la tutoría, otros ámbitos con referencias tipadas, las operaciones administrativas, el control del último superadministrador efectivo y el panel.
