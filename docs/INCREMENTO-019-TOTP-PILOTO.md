# Incremento 019 · Excepción temporal de TOTP

**Referencia histórica.** La migración 01000 sustituye este procedimiento por la [política uniforme de sesión administrativa](INCREMENTO-020-SESION-ADMINISTRATIVA.md).

La migración depende de 00400 y 00500. Crea la configuración privada inicialmente vacía. La autorización exige el UUID configurado, el perfil activo `ADMIN-01`, el rol protegido, una sesión real AAL1 y una fecha de expiración futura. Las comprobaciones de credenciales, permiso, titularidad y vigencia siguen vigentes. La Edge Function comprueba el usuario y delega la autorización a PostgreSQL en la reserva, la asignación del trabajo y su confirmación. La sesión conserva su AAL real.

## Activar en Supabase

1. Verifica el UUID de ADMIN-01 en Authentication y confirma que su TOTP ya está verificado. Aplica `supabase/migrations/20261212000900_admin_pilot_totp_exception.sql` desde SQL Editor cuando se autorice el cambio. La protección del último superadministrador sigue contando con el factor registrado para el regreso a la política normal.
2. Desde SQL Editor, reemplaza el UUID y la fecha de ejemplo por el UUID verificado y la fecha futura de término del piloto, con zona horaria explícita. El operador de base de datos es quien ejecuta la función privada.

   ```sql
   select sigma_authz.set_admin_pilot_totp_exception(
       '00000000-0000-0000-0000-000000000000'::uuid,
       'AAAA-MM-DD 18:00:00-05:00'::timestamptz,
       'Intervención piloto autorizada'
   );
   ```

3. Con la versión local actualizada del frontend, vuelve a iniciar sesión con el código y la contraseña de ADMIN-01. Comprueba que abre Usuarios y que Seguridad de la cuenta muestra la excepción y conserva la opción TOTP. `sigma_session` informa `admin_access = pilot_exception` con `aal = aal1`. Los demás administradores siguen requiriendo TOTP.

## Revertir

Al expirar se vuelve a exigir TOTP. Para revocar antes, ejecuta la misma función con el UUID autorizado y expiración nula.

```sql
select sigma_authz.set_admin_pilot_totp_exception(
    '00000000-0000-0000-0000-000000000000'::uuid,
    null,
    'Cierre de la intervención piloto'
);
```

La próxima solicitud administrativa con la sesión AAL1 queda rechazada. Recarga para actualizar la interfaz y verifica el TOTP registrado. La habilitación y la revocación quedan en la auditoría administrativa. Las operaciones de Auth ya enviadas al proveedor se rigen por el flujo de recuperación de solicitudes pendientes existente.

## Validación local

`npm test` aprobó 99 casos. En PostgreSQL 17.5 embebido pasaron la regresión administrativa y las pruebas de autorización, expiración en el proceso de Auth y revocación. La validación contra la instancia real queda pendiente de autorización.
