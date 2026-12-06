# Verificación v0.2.0

## Verificación manual del investigador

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
2. Envía solo `DEMO-01` y confirma que el formulario sigue visible y pide el formato completo.
3. Introduce `DEMO-01:CONTRASEÑA` con la contraseña creada manualmente. Confirma que aparece la ruta y recarga la página para comprobar que se recupera la sesión.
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
