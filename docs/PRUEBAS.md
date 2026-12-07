# Verificación de SIGMA

## Catálogo de autorización v0.3.0

Usa una instancia local desechable de Supabase con `auth.users` y los roles estándar. Desde la raíz del repositorio, aplica la migración y ejecuta la prueba con `psql`. Los comandos usan el puerto habitual del entorno local. Ajusta el puerto si la instancia local usa otro.

```powershell
psql -h 127.0.0.1 -p 54322 -U postgres -d postgres -v ON_ERROR_STOP=1 --single-transaction -f supabase/migrations/20261206000100_create_authorization_catalog.sql
psql -h 127.0.0.1 -p 54322 -U postgres -d postgres -f supabase/tests/authorization_catalog.sql
```

La prueba valida los cinco roles iniciales, el catálogo sin permisos ni asignaciones iniciales, RLS, la pertenencia de una cuenta a varios roles, las restricciones de unicidad e integridad y la denegación de acceso directo a clientes. Las cuentas sintéticas se crean dentro de la transacción de prueba y se descartan al terminar. La autorización contextual y las políticas de las tablas de estudiantes e intentos requieren verificaciones separadas.

La migración y la prueba SQL pasaron en PostgreSQL 17.5 en memoria con un esquema Auth simulado. Los 37 casos de `npm test` también pasaron. Queda pendiente reproducir la prueba SQL en una instancia local completa de Supabase.

## Verificación manual del investigador para v0.2.0

Resultados informados por el investigador para la misma cuenta de demostración.

| Prueba | Resultado |
| --- | --- |
| Autenticación con Supabase | Verificada |
| Almacenamiento remoto de intentos | Verificado |
| Recuperación de resultados desde otro navegador | Verificada |
| Persistencia local sin Internet | Verificada |
| Sincronización al recuperar la conexión | Verificada |
| Ausencia de duplicados en la prueba realizada | Verificada |

La seguridad entre cuentas diferentes sigue pendiente de una prueba con dos cuentas autorizadas.

## Pruebas automatizadas de publicación

- `npm test` con Node.js 22.17.0 aprobó 37 de 37 casos. La cobertura incluye motor de retos, autenticación, almacenamiento local, conexión al cliente y sincronización con servicios simulados.
- La prueba integral opcional de Playwright quedó sin ejecutar en el entorno de preparación. Python no pudo iniciarse y la variable `SIGMA_DEMO_PASSWORD` no estaba configurada. La verificación manual del investigador se registra por separado.

## Comprobación de acceso

1. Sirve la carpeta por HTTP local o HTTPS y abre SIGMA en un navegador con conexión a Supabase.
2. Introduce solo `DEMO-01` y confirma que el navegador pide completar el campo de contraseña.
3. Completa ambos campos y comprueba el botón para mostrar y ocultar la contraseña. Confirma que aparece la ruta y recarga la página para comprobar que se recupera la sesión.
4. Pulsa **Salir** y recarga. El formulario debe seguir visible. Vuelve a entrar y comprueba que los intentos autenticados anteriores siguen disponibles.
5. En DevTools, revisa que los intentos nuevos se guardan en `sigma-demo-auth-v1-<UUID>`. Si ya existía `sigma-demo-v1`, sus intentos deben seguir en la base original y quedar fuera del progreso autenticado.

## Sincronización entre dos navegadores

1. Abre la misma versión en dos navegadores con perfiles independientes e ingresa con la misma cuenta demo. Espera **Resultados sincronizados** y anota el total inicial y los XP.
2. En el navegador A, abre el reto con la sesión iniciada, desconecta la red y completa un intento de demostración autorizado. Comprueba que el intento se guarda, que **Mi progreso** lo cuenta y que el indicador muestra **Sin conexión · respaldo local**.
3. Reconecta A con SIGMA abierto y espera **Resultados sincronizados**. El intento debe aparecer como `synced` en IndexedDB y conservar su UUID original.
4. Vuelve a la pestaña de B o recarga. Compara **Mi progreso** y los XP en ambos navegadores. Debe haber un solo intento adicional y 10 XP por cada acierto de ese intento. El CSV debe mostrar el mismo UUID en ambos navegadores, en una fila por respuesta.
5. Recarga de nuevo ambos navegadores. Los totales deben mantenerse. La prueba opcional de Playwright bloquea las operaciones sobre `attempts` y no escribe en la tabla remota.

## Registro histórico v0.1.0

- `npm test` con Node.js 22.16.0: 7/7 casos aprobados.
- Se intentó la prueba integral con Playwright y Chromium. La navegación HTTP local fue rechazada por la política administrada del navegador (`ERR_BLOCKED_BY_ADMINISTRATOR`). Por tanto no se validaron en ejecución real la interfaz, IndexedDB, descarga CSV ni diseño responsive. No se modificó ni evadió la política.
- El test integral está incluido para repetirlo en un entorno autorizado. Las pruebas no generan evidencia académica.

## Verificación manual del reto (Chrome/Edge en Windows)

- [ ] Abrir desde servidor local, sin errores en la consola (F12).
- [ ] Rechazar códigos desconocidos y el código de demostración por sí solo.
- [ ] Ingresar con la cuenta de demostración; ver cinco posiciones, solo una disponible.
- [ ] Iniciar reto; pulsar Comprobar sin responder: debe mostrar aviso.
- [ ] Elegir Martes: feedback correcto, explicación visible.
- [ ] En pregunta 2, escribir `abc`: debe rechazar; escribir `14`: feedback incorrecto con explicación de 15.
- [ ] Elegir la opción de proporciones iguales en pregunta 3, finalizar: 2/3 y +20 XP.
- [ ] Regresar a ruta; verificar XP inicial +20 (si ya hay intentos, sumar a ese valor).
- [ ] Recargar la página y comprobar que se recuperan la sesión, los XP y el intento.
- [ ] Ver Mi progreso y exportar CSV: tres filas nuevas, modo `demo`, aciertos 1/0/1.
- [ ] Repetir, abandonar y aceptar aviso: no debe sumar intentos.
- [ ] Probar pantalla de 360 px, 768 px y escritorio; sin scroll horizontal.
- [ ] Verificar teclado, foco, feedback, cierre de sesión y botón de exportación.
- [ ] Inspeccionar en DevTools la base `sigma-demo-auth-v1-<UUID>`.

No aprobar esta etapa como lista para piloto hasta completar estas comprobaciones y las de la siguiente etapa.

## Incremento administrativo v0.3.0

- La regresión de acceso incluye los campos separados, el cambio de contraseña de la cuenta abierta, la restauración de AAL2 y la generación local del QR TOTP.
- En PostgreSQL 17.5 embebido pasaron las suites con datos sintéticos. La suite administrativa cubre AAL1, retirada del último TOTP, bloqueo de desactivación del último administrador, bloqueo académico durante el cambio de contraseña, rechazo de rotaciones atrasadas y repetidas, rechazo de sesiones anteriores y recuperación de intentos por una sesión nueva. También se probó el bootstrap de ADMIN-01 con un UUID sintético y un factor simulado.
- El investigador reportó 28 pruebas reales de aislamiento aprobadas antes de las migraciones 00400 y 00500. Para el cierre confirmó el panel, MFA, la gestión de usuarios y roles y el acceso estudiantil.
- La prueba concurrente pasó en Docker Desktop con PostgreSQL 17.12 y perfiles sintéticos. Se observó el bloqueo entre dos conexiones mediante `pg_blocking_pids`. Tras confirmar la primera, la segunda recibió `23514` y quedó un superadministrador efectivo. El [procedimiento de verificación](administracion-v0.3.0.md#verificar-el-incremento) permite repetir la prueba.

Para reproducir las suites SQL con `psql`, usa un servidor PostgreSQL 17 desechable vacío, con una cuenta de prueba autorizada a crear roles. Los archivos se ejecutan en una sola conexión porque los fixtures crean tablas temporales. Guarda la cadena de conexión de prueba mediante el mecanismo local de `psql`.

```powershell
psql -X -v ON_ERROR_STOP=1 -d sigma_admin_test `
  -f supabase/tests/fixtures/student_owned_rls_baseline.sql `
  -f supabase/tests/fixtures/identity_baseline.sql `
  -f supabase/migrations/20261206000100_create_authorization_catalog.sql `
  -f supabase/migrations/20261206000200_harden_student_owned_rls.sql `
  -f supabase/migrations/20261206000300_identity_and_contextual_authorization.sql `
  -f supabase/tests/student_owned_rls.sql `
  -f supabase/tests/identity_contextual_authorization.sql `
  -f supabase/tests/fixtures/administration_baseline.sql `
  -f supabase/migrations/20261206000400_administration.sql `
  -f supabase/migrations/20261206000500_auth_operations.sql `
  -f supabase/tests/administration.sql
```
