# Verificación v0.1.0

## Ejecutado

- `npm test` con Node.js 22.16.0: 7/7 casos aprobados.
- Se intentó la prueba integral con Playwright y Chromium. La navegación HTTP local fue rechazada por la política administrada del navegador (`ERR_BLOCKED_BY_ADMINISTRATOR`). Por tanto no se validaron en ejecución real la interfaz, IndexedDB, descarga CSV ni diseño responsive. No se modificó ni evadió la política.
- El test integral está incluido para repetirlo en un entorno autorizado. Las pruebas no generan evidencia académica.

## Verificación manual obligatoria (Chrome/Edge en Windows)

- [ ] Abrir desde servidor local, sin errores en la consola (F12).
- [ ] Rechazar `PILOTO-01` y cualquier código desconocido.
- [ ] Ingresar `DEMO-01`; ver cinco posiciones, solo una disponible.
- [ ] Iniciar reto; pulsar Comprobar sin responder: debe mostrar aviso.
- [ ] Elegir Martes: feedback correcto, explicación visible.
- [ ] En pregunta 2, escribir `abc`: debe rechazar; escribir `14`: feedback incorrecto con explicación de 15.
- [ ] Elegir la opción de proporciones iguales en pregunta 3, finalizar: 2/3 y +20 XP.
- [ ] Regresar a ruta; verificar XP inicial +20 (si ya hay intentos, sumar a ese valor).
- [ ] Recargar página, ingresar mismo código: los XP y el intento deben conservarse.
- [ ] Ver Mi progreso y exportar CSV: tres filas nuevas, modo `demo`, aciertos 1/0/1.
- [ ] Repetir, abandonar y aceptar aviso: no debe sumar intentos.
- [ ] Probar pantalla de 360 px, 768 px y escritorio; sin scroll horizontal.
- [ ] Verificar teclado, foco, feedback, cierre de sesión y botón de exportación.
- [ ] Inspeccionar DevTools > Application > IndexedDB: solo base `sigma-demo-v1`.

No aprobar esta etapa como lista para piloto hasta completar estas comprobaciones y las de la siguiente etapa.
