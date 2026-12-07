# Paso 39 · Propiedad de intentos y sesiones

## Referencia desplegada

Según el inventario ejecutado por el investigador, la instancia usa PostgreSQL 17.12. El catálogo `sigma_authz` sigue pendiente de despliegue. El inventario contó un perfil, dos intentos y cero sesiones, sin referencias huérfanas en las claves foráneas existentes. Las tres tablas usan RLS y ninguna concede acceso a `anon`.

| Tabla | Contrato relevante | Privilegios efectivos de `authenticated` informados |
| --- | --- | --- |
| `public.students` | El cliente lee `id`, `code`, `mode` y `active`. El acceso demo compara `id` con el UUID autenticado. | `SELECT` |
| `public.attempts` | La sincronización usa `id` como clave de conflicto y `student_id` como titular. Lee `module_id`, `challenge_id`, `challenge_version`, `started_at`, `completed_at` y `responses`. | `SELECT`, `INSERT` |
| `public.learning_sessions` | Las políticas desplegadas comprueban `student_id` mediante `students`. El cliente v0.2.0 del repositorio carece de operaciones sobre esta tabla. | `SELECT`, `INSERT`, `UPDATE` |

Esta referencia recoge el inventario informado y el contrato del cliente. El esquema de prueba reproduce las políticas y los privilegios relevantes con columnas sintéticas. El DDL completo desplegado, su FORCE RLS y sus índices específicos se deben contrastar con el inventario exportado.

## Decisión y compatibilidad

| Operación | Política anterior | Política propuesta |
| --- | --- | --- |
| Leer perfil | `students_read_own` permite leer el perfil propio activo. | Se conserva. |
| Leer y crear intentos | `attempts_read_own` y `attempts_insert_own` aceptan un `student_id` presente en los perfiles visibles. | Políticas separadas de lectura e inserción. Ambas exigen `student_id = auth.uid()` y un perfil titular activo. |
| Actualizar o borrar intentos | El cliente carece de privilegios ordinarios de actualización y borrado. | Se conservan los privilegios efectivos `SELECT` e `INSERT` y las dos políticas. La migración aborta si detecta privilegios adicionales. |
| Leer, crear y actualizar sesiones | Las tres políticas `sessions_*_own` dependen de los perfiles visibles. | Cada operación exige coincidencia de `student_id` con `auth.uid()` y perfil activo. `UPDATE` comprueba tanto la fila original con `USING` como la titularidad resultante con `WITH CHECK`. |

Se eligió una comprobación directa de titularidad con una consulta de estado del perfil. La lectura amplia de `students` deja de ampliar los permisos de la aplicación sobre intentos y sesiones. Eliminar la lectura propia del perfil podría denegar operaciones legítimas, de forma cerrada. Esta alternativa conserva el contrato actual y evita una función privilegiada adicional. La autorización contextual futura se añadirá en una etapa distinta, según el [ADR 0001](adr/0001-dynamic-roles-and-permissions.md).

El cliente publicado usa inserción idempotente con conflicto por `id`, omite la escritura si existe y vuelve a consultar el UUID propio cuando la inserción no devuelve fila. PostgreSQL comprueba las políticas de inserción y lectura en esta ruta. La migración conserva ambas y carece de operaciones sobre filas, columnas o claves. Los UUID, las respuestas, el cálculo de XP y el formato CSV conservan su contrato. [Políticas y `ON CONFLICT` en PostgreSQL 17](https://www.postgresql.org/docs/17/sql-createpolicy.html)

## Verificación y aplicación posterior

1. En una instancia **desechable** de PostgreSQL 17, ejecuta el fixture, la migración y las aserciones en la misma sesión, con parada al primer error. El fixture crea roles y tablas de prueba y requiere una instancia vacía. Define `$sigmaTestPort` y `$sigmaTestDb` con el puerto y el nombre de esa base local.

   ```powershell
   psql -h 127.0.0.1 -p $sigmaTestPort -U postgres -d $sigmaTestDb -v ON_ERROR_STOP=1 -f supabase/tests/fixtures/student_owned_rls_baseline.sql -f supabase/migrations/20261206000200_harden_student_owned_rls.sql -f supabase/tests/student_owned_rls.sql
   ```

2. Con autorización posterior, guarda el inventario de referencia y las definiciones vigentes de las cinco políticas. Aplica solo el archivo `20261206000200_harden_student_owned_rls.sql` mediante el flujo autorizado para Supabase. La migración es independiente del catálogo pendiente y lleva su propia transacción. Si detecta políticas inesperadas, privilegios distintos o un bloqueo prolongado, aborta. Revisa la diferencia frente al inventario antes de reintentar.
3. Repite el inventario y compara conteos, huérfanos, RLS y privilegios. Comprueba que `attempts` y `learning_sessions` tengan únicamente las cinco políticas nuevas en total. Verifica con la cuenta demo que los dos intentos anteriores, sus XP y el CSV siguen visibles. Prueba reenvíos y aislamiento con cuentas sintéticas en un entorno de pruebas.
4. Si se necesita revertir después de confirmar la transacción, usa un cambio explícito y revisado de políticas a partir de las definiciones guardadas. Recuperar las reglas antiguas volvería a acoplar la escritura con la visibilidad de perfiles. Evita esa reversión si esta visibilidad ya se amplió.

La revocación de accesos ya obtenidos desde el navegador, la integridad académica de respuestas calculadas en cliente, las columnas editables de una sesión propia y los caminos de acceso mediante funciones o roles privilegiados quedan fuera de esta sustitución de políticas.

## Resultado local

En PostgreSQL 17.5 en memoria, la ampliación de lectura de perfiles permitió escribir un intento ajeno con la política anterior. La migración sustituyó las cinco políticas y las pruebas de acceso propio, acceso ajeno, perfil inactivo y reenvío idempotente pasaron con las nuevas. Las comprobaciones adicionales confirmaron que una política inesperada o un privilegio de actualización de columna hacen abortar la migración sin sustituir las políticas previas. Los datos sintéticos leídos antes y después produjeron los mismos UUID, XP y CSV con el código v0.2.0. Pasaron los 37 casos de `npm test`. La prueba por PostgREST y la verificación contra PostgreSQL 17.12 de Supabase siguen pendientes.
