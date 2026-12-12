# ADR 0003 · Preferencias visuales por cuenta

**Estado** · Implementado localmente. La migración 00600 está preparada para revisión.

Supabase guarda las preferencias en `public.user_preferences`, vinculada al perfil general. Una cuenta activa con credenciales operativas accede solo a su fila mediante RLS. PostgreSQL gestiona `updated_at`. El identificador de escenario es texto validado, por lo que añadir un escenario al catálogo visual no requiere migración. El escenario inicial es `sigma` y la apariencia inicial es `light`.

Se eligió un almacén IndexedDB separado, con una entrada por UUID. La alternativa de guardar en el perfil o junto a los intentos acoplaría la personalización a la identidad o al flujo académico. La entrada local conserva los valores confirmados y las ediciones pendientes por campo. En ausencia de una fila, la aplicación presenta los valores iniciales sin escribirlos. La RPC aplica solo los campos modificados, incluidas las ediciones hechas antes de leer el servidor. Si dos dispositivos editan el mismo campo, prevalece la última escritura procesada por el servidor.

## Contrato del frontend

- `preferences.getSnapshot()` devuelve `{ userId, values, status }`. Los valores disponibles son `color_mode` y `route_theme`. El estado inactivo tiene UUID y valores nulos.
- `preferences.subscribe(listener)` entrega de inmediato el estado actual y emite cambios posteriores. Devuelve una función para cancelar la suscripción.
- `preferences.update({ color_mode?, route_theme? })` guarda primero el cambio local. La promesa confirma la persistencia en IndexedDB. Si la cuenta cambia durante la escritura devuelve `null`. La confirmación remota se observa mediante el estado `synced`.
- Los estados `loading`, `local`, `pending` y `error` representan carga inicial, valores locales, ediciones por confirmar y error de sincronización. Un error remoto conserva los cambios. Si IndexedDB falla al guardar, la actualización rechaza la promesa.
- El controlador de sesión usa `activate(client, userId)`, `sync()` y `clear()`. Cerrar o cambiar la sesión limpia el estado visible y cancela la solicitud activa. El respaldo permanece aislado por UUID para el siguiente acceso de esa cuenta.

La migración depende de 00400 y se revisa después de 00500 en el historial del proyecto. El código de cliente puede leer valores iniciales si la tabla aún no existe. Las ediciones pendientes se conservan hasta que el servidor pueda aceptarlas.
