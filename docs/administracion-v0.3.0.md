# Administración de SIGMA v0.3.0

## Alcance

El acceso usa campos separados para el código y la contraseña. Supabase Auth verifica la contraseña y PostgreSQL devuelve el perfil propio, los roles activos y los permisos efectivos. Las secciones administrativas solicitan TOTP cuando la sesión aún debe alcanzar AAL2. Banco de preguntas, Módulos y retos, y Resultados aparecen como pendientes.

Los permisos efectivos son la unión de las asignaciones vigentes. Cada permiso y su ámbito deben proceder de la misma asignación. Solo existen los ámbitos `own` y `global`. Los roles base de docencia, tutoría e investigación carecen de asignaciones globales y de permisos sobre los datos académicos de terceros. Los roles personalizados pueden recibir permisos habilitados y delegables dentro del ámbito del actor. `permissions.manage` y el rol protegido se reservan al superadministrador.

La administración de usuarios permite editar su nombre visible y estado, conservar el UUID y código originales, administrar roles y registrar un motivo por cambio. Los registros de auditoría contienen actor, operación, recurso, hora y motivo. Escribe motivos operativos y evita incluir datos sensibles. La interfaz conserva los datos administrativos en memoria y limpia la vista al salir.

## Despliegue desde Windows

1. Desde PowerShell en la raíz de SIGMA, ejecuta `npm.cmd test`. En Supabase, confirma la copia de seguridad y el inventario de las migraciones `00100` a `00300` ya aplicadas. Verifica que `students.mode` acepta `demo` y `pilot`, que RLS sigue activa y que los conteos de perfiles, estudiantes e intentos coinciden con el inventario. En SQL Editor, comprueba que el operador puede crear disparadores en Auth. Ambas columnas deben devolver `true`.

   ```sql
   select has_table_privilege(current_user, 'auth.users', 'TRIGGER') as users_trigger,
          has_table_privilege(current_user, 'auth.mfa_factors', 'TRIGGER') as mfa_trigger;
   ```

2. Abre cada archivo en VS Code y pega su contenido completo en una consulta independiente de SQL Editor. Ejecuta [00400](../supabase/migrations/20261206000400_administration.sql) primero y [00500](../supabase/migrations/20261206000500_auth_operations.sql) después de que la primera confirme. Cada archivo tiene su propia transacción. Si aparece un error, conserva el mensaje y verifica qué versión quedó aplicada antes de volver a ejecutar. Este procedimiento parte del historial manual de `00100` a `00300`.

   ```powershell
   code .\supabase\migrations\20261206000400_administration.sql
   code .\supabase\migrations\20261206000500_auth_operations.sql
   ```
3. Configura en Edge Functions `SIGMA_ALLOWED_ORIGINS` con los orígenes HTTPS de prueba y publicación separados por comas, sin ruta ni barra final. El origen previsto en GitHub Pages es `https://lorenzoing.github.io`. Añade un origen local exacto si está autorizado para validar. Configura `SIGMA_PUBLISHABLE_KEY` con la clave pública del proyecto. El runtime utiliza `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` en el servidor. Revisa también que el registro público de Auth siga deshabilitado y que Auth tenga URL de sitio y SMTP configurados antes de crear cuentas que requieran confirmación. [Secretos de Edge Functions](https://supabase.com/docs/guides/functions/secrets) · [SMTP de Supabase Auth](https://supabase.com/docs/guides/auth/auth-smtp)
4. Con la CLI oficial de Supabase instalada, ejecuta en PowerShell los comandos siguientes para el proyecto de SIGMA. La ruta de acceso es pública y verifica las credenciales con Supabase Auth. La ruta administrativa requiere un JWT de usuario, comprobación AAL2 en la sesión de Auth y permisos vigentes en PostgreSQL. [Autenticación en Edge Functions](https://supabase.com/docs/guides/functions/auth)

   ```powershell
   supabase login
   $sigmaProjectRef = 'qpisvdlayaoqbrglekcg'
   supabase functions deploy sigma-sign-in --project-ref $sigmaProjectRef --no-verify-jwt
   supabase functions deploy sigma-admin-auth --project-ref $sigmaProjectRef
   supabase functions list --project-ref $sigmaProjectRef
   ```

5. Para probar el frontend desde Windows, ejecuta `py -m http.server 8000 --bind 127.0.0.1` y abre `http://127.0.0.1:8000`. Incluye ese origen exacto en `SIGMA_ALLOWED_ORIGINS` durante la validación y retíralo después. Completa las verificaciones siguientes antes de publicar el frontend estático desde la raíz de la rama configurada en Pages. Conserva `.nojekyll` y las rutas relativas. [Fuente de publicación de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Habilitar y recuperar ADMIN-01

1. En **Authentication → Users**, localiza o aprovisiona por el flujo privado de Auth la cuenta de equipo del propietario. El propietario establece su propia contraseña y confirma el correo. Abre `code .\supabase\bootstrap\admin-01.sql`. En la copia que pegues en SQL Editor, sustituye el UUID de ceros por el UUID confirmado del propietario. La primera ejecución vincula el código.
2. El propietario entra con el código `ADMIN-01` y su contraseña, abre **Seguridad de la cuenta** y registra TOTP escaneando el QR generado en el navegador o ingresando la clave manual. Luego verifica el factor con el código de su autenticador.
3. El operador ejecuta el mismo script con el mismo UUID para conceder el rol protegido. El propietario recarga la sesión, verifica su segundo factor y confirma que aparecen **Usuarios**, **Roles y permisos** y **Auditoría**.
4. El operador autorizado verifica por un canal independiente la identidad del propietario antes de recuperar su acceso. Si se perdió el único TOTP y hay que retirarlo, primero habilita otro administrador efectivo por un procedimiento de recuperación autorizado del proyecto. Las RPC y los disparadores de Auth serializan la desactivación, revocación y retirada de factores que afectarían al último superadministrador efectivo. La administración directa de la base y los bloqueos de cuenta aplicados por el operador de Supabase siguen bajo el control de ese operador. [MFA en Supabase Auth](https://supabase.com/docs/guides/auth/auth-mfa)

## Verificar el incremento

- En dos navegadores, comprueba que DEMO-01 conserva su UUID, historial, XP y exportación CSV. Completa un intento de demostración autorizado sin conexión y verifica que, al reconectar, aparece una sola vez en ambos navegadores. Una cuenta académica sin el rol `student` propio puede iniciar sesión si está activa, pero carece de la ruta y de acceso a intentos. Asigna el rol a DEMO-02 solo si se autoriza habilitar su ruta.
- Usa ADMIN-01 sin completar TOTP y comprueba que el panel no realiza operaciones administrativas. Después verifica TOTP y prueba búsqueda, alta demo, nombre visible, activación, desactivación, restablecimiento, clonación, permisos, asignación y revocación. Reutiliza la sesión de otra cuenta de prueba tras revocar su rol. La siguiente operación debe ser rechazada por el servidor. Comprueba que la auditoría no contiene contraseñas ni tokens.
- Prueba el alta y el restablecimiento con una cuenta demo. La contraseña temporal solo abre el formulario de cambio. Comprueba que el perfil y las tablas académicas están bloqueados hasta elegir otra contraseña e iniciar una sesión nueva. Repite con el navegador que tenía una sesión anterior al restablecimiento. Esa sesión debe seguir bloqueada.
- En una base desechable con dos administradores sintéticos efectivos, ejecuta en dos sesiones de PostgreSQL transacciones que desactiven simultáneamente una cuenta administrativa distinta mediante `sigma_admin('users.status', …)`. En cada sesión usa el rol `authenticated` y el UUID/AAL2 de un administrador de la prueba. Deja la primera transacción abierta mientras la segunda entra en espera. Tras confirmar la primera, verifica que la segunda se rechaza porque perdió privilegios o porque eliminaría al último administrador efectivo. Confirma que queda un administrador y que el intento rechazado no persiste.
- Comprueba que el cliente anónimo, el estudiante ordinario y una cuenta sin permisos carecen de acceso administrativo directo. Repite la [verificación de aislamiento](pruebas-aislamiento-paso-53.md) con las condiciones que exige su ejecutor. Verifica los tamaños de pantalla y la navegación con teclado.

## Reintentos y límites

Si una operación de Auth queda pendiente, vuelve a enviar los mismos datos con la misma cuenta administrativa. Ante una ejecución simultánea, espera 60 segundos. La contraseña debe volver a introducirse y solo llega a Auth. El registro de operaciones conserva el identificador, el actor y los datos administrativos necesarios. El servidor enlaza el alta con el UUID devuelto por Auth mediante un marcador interno. Si Auth completó el alta o restablecimiento y se perdió la respuesta, el reintento confirma ese marcador. Nunca se vincula una cuenta existente solo por coincidencia de correo.

Auth y PostgreSQL confirman por separado. Si el actor pierde permisos o el identificador queda reservado por otra cuenta, el operador autorizado revisa el identificador de solicitud y la auditoría antes de resolverlo. Si falta confirmar el correo, verifica su estado y gestiona el reenvío mediante Auth. Comprueba la entrega con el registro público deshabilitado. Para alta y restablecimiento usa una contraseña aleatoria única de 12 a 72 bytes, entrégala al titular por un canal privado y pídele cambiarla al primer acceso. Si la aplicación pierde la respuesta del cambio, el titular puede probar un nuevo inicio de sesión con la contraseña elegida. Las contraseñas permanecen fuera de los archivos, argumentos de consola y registros del proyecto. [Reenvío de confirmación en Supabase Auth](https://supabase.com/docs/reference/javascript/auth-resend)

La pérdida de conexión durante una sesión académica permite conservar el respaldo local. Una desactivación se aplica inmediatamente en el servidor y se refleja en el cliente al revalidar la sesión. IndexedDB conserva el respaldo ya guardado en el dispositivo. Los intentos originales y sus UUID se preservan. El banco de retos sigue disponible únicamente para demostración y requiere contenido aprobado antes de una intervención real.
