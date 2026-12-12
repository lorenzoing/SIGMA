# Política administrativa de sesión · Migración 01000

Las operaciones administrativas aceptan sesiones válidas AAL1 y AAL2 con el permiso global de la operación. PostgreSQL impone la misma política al panel y al proceso de Auth. Comprueba la sesión de la cuenta, su vigencia, el perfil activo y las restricciones de contraseña. Supabase sigue emitiendo el AAL real. La protección del último superadministrador conserva el bloqueo transaccional y sus comprobaciones de permisos, perfil y credenciales.

La configuración y la auditoría de la excepción del piloto quedan conservadas como historial. La función de activación se retira y la política uniforme sustituye la excepción. Los factores registrados en Supabase se conservan.

## Aplicación

1. Confirma que 00900 ya figure en el historial de la instancia. Aplica `supabase/migrations/20261212001000_admin_session_without_totp.sql` desde SQL Editor autorizado.
2. Si falta el administrador inicial, crea o identifica la cuenta de equipo del propietario con correo confirmado y contraseña propia. En una copia de `supabase/bootstrap/admin-01.sql`, sustituye el marcador por su UUID de Auth y ejecuta el script una sola vez. Si ADMIN-01 ya está aprovisionado, omite el alta.
3. Usa el frontend actualizado y, según el procedimiento de despliegue de SIGMA, publica la revisión de `sigma-admin-auth` cuando se autorice. Su verificación de usuario y las comprobaciones en PostgreSQL siguen vigentes. Prueba el panel y una operación autorizada con una sesión AAL1. Verifica que una sesión cerrada y una cuenta sin el permiso correspondiente reciban un rechazo.

## Validación

`npm test` aprobó 99 pruebas. En PostgreSQL 17.5 local pasaron las suites 00900 y 01000, incluidas la autorización AAL1, la revocación de sesión para la RPC y el proceso de Auth, y la protección del último administrador sin factores registrados.
