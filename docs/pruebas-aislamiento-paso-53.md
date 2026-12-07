# Pasos 53 y 55 · Pruebas de aislamiento en Supabase

## Ejecución local

1. Confirma que `js/core/supabase-config.js` apunta al proyecto de SIGMA y contiene su clave publicable. El ejecutor usa esa configuración y las cuentas fijas `DEMO-01` y `DEMO-02`.
2. Verifica que ambas cuentas sean de demostración, que sus perfiles estén activos, que `DEMO-01` tenga el rol `student` en ámbito propio y que `DEMO-02` carezca de roles. Son precondiciones del Paso 53. El cliente no tiene lectura del catálogo privado para verificarlas.
3. Abre una terminal interactiva en la raíz del repositorio con Node.js 22. Ejecuta el comando y escribe cada contraseña cuando se solicite en la terminal. La entrada se oculta y las contraseñas permanecen en memoria solo para autenticar. Cada sesión conserva su propio token en memoria durante la prueba.

   ```powershell
   node scripts/check-supabase-account-isolation.mjs
   ```

4. El informe JSON sale por la salida estándar. Los avisos interactivos y los UUID de las inserciones de prueba salen por la salida de error. Puedes guardar solo el informe con `node scripts/check-supabase-account-isolation.mjs > informe-paso-53.json`. El informe omite contraseñas, tokens, mensajes del servidor, respuestas académicas e identificadores de registros existentes. El código de salida es `0` si todas las comprobaciones son concluyentes y pasan, o `1` si alguna falla, queda sin concluir o se detiene la ejecución.

## Paso 55 · Completar la validación bidireccional

El investigador obtuvo 26 pruebas aprobadas, cero fallidas y una no concluyente en Supabase. `DEMO-01` no tenía un intento existente de `DEMO-02` que sirviera como referencia para comprobar la lectura cruzada. Para preparar esa evidencia, ejecuta en la misma terminal:

```powershell
node scripts/check-supabase-account-isolation.mjs --seed-demo
```

La opción verifica la sesión de `DEMO-02`, el código de su perfil académico, el modo `demo` y el estado activo. Usa el banco demo y el motor de evaluación de SIGMA para crear respuestas válidas sin aciertos. El intento añade evidencia funcional de demostración con **0 XP** y se excluye de cualquier resultado de investigación. El informe identifica su UUID en la comprobación específica de `DEMO-02`.

Al repetir el comando, el ejecutor busca primero el UUID estable de esa cuenta. Si falta, solicita una inserción con conflicto por `id` y `resolution=ignore-duplicates`, y confirma el registro por lectura con la misma sesión. Dos ejecuciones concurrentes comparten el UUID. Si se pierde la respuesta a la escritura, la comprobación usa ese mismo UUID. Las sondas negativas conservan su preferencia de reversión. [Inserciones idempotentes en PostgREST](https://docs.postgrest.org/en/stable/references/api/tables_views.html#upsert)

El resultado esperado es que ambas comprobaciones **intentos ajenos ocultos** queden aprobadas. Cada una consulta por titular y por el UUID de un intento visible a su propietario. Si sigue faltando un intento verificable o falla la confirmación del registro demo, el informe identifica la comprobación pendiente o fallida.

## Qué demuestra cada prueba

- Las cuentas deben autenticarse con UUID y tokens distintos. El perfil académico propio debe acreditar código, modo demo y estado activo antes de enviar cualquier escritura de prueba.
- La lectura de intentos recorre las páginas sin filtrar por titular y verifica que cada fila visible pertenezca al actor. Las consultas por otro titular y por un UUID confirmado del otro estudiante deben devolver cero filas. Cuando la otra sesión no confirma ningún intento existente, la comprobación cruzada se marca como no concluyente.
- La inserción cruzada usa un UUID nuevo y un intento sintético del banco demo. Solo se considera aprobada si PostgreSQL devuelve `42501` y el error identifica una violación de RLS. Una restricción de integridad, un fallo de autenticación o una interrupción de red no acreditan RLS. La escritura solicita `tx=rollback`. Esta preferencia depende de la configuración de PostgREST y solo se registra como aplicada si el servidor la confirma. Si se acepta la inserción o su resultado es incierto, el ejecutor se detiene e informa el UUID para revisión manual. [Preferencias de transacción en PostgREST](https://docs.postgrest.org/en/stable/references/api/preferences.html#transaction-end-preference)
- `PATCH` y `DELETE` usan un filtro contradictorio sobre un UUID nuevo. El filtro impide alcanzar un intento existente aunque fallen los controles. Un `42501` acredita la denegación. Un éxito sin filas objetivo queda como no concluyente.
- `DEMO-01` debe ver su perfil general activo y `DEMO-02` debe recibir una lista vacía para el suyo. Las sondas de escritura directa de roles y permisos usan claves obligatorias nulas para preservar el catálogo. `PGRST106` acredita que el esquema privado no está expuesto por la Data API. Un `42501` acredita denegación por privilegios. Un error de restricción queda como fallo de verificación del control de acceso. [Códigos de error de PostgREST](https://docs.postgrest.org/en/stable/references/errors.html)
- El cliente anónimo usa solo la clave publicable e intenta leer `students`, `attempts`, `learning_sessions` y `profiles`. Una lista vacía no se registra como rechazo explícito de permisos.

## Verificación realizada durante la preparación

En el Paso 53 pasaron las 37 pruebas de `npm test`, la comprobación de sintaxis y 10 escenarios HTTP simulados. El investigador registró después el resultado real indicado arriba.

En el Paso 55 pasaron las 37 pruebas de regresión y 8 casos nuevos con HTTP simulado. Para repetir la suite nueva, ejecuta `node --test scripts/check-supabase-account-isolation.cases.mjs`. Comprueba el modo demo, el uso del motor, ambas direcciones, las repeticiones y la concurrencia, una respuesta perdida y la ausencia de una fila confirmada. La ejecución real del Paso 55 corresponde al investigador.
