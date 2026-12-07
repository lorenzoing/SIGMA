---
name: sigma-testing
description: "Diseña, ejecuta o diagnostica pruebas de SIGMA para cambios del motor, autorización, IndexedDB, sincronización sin conexión o flujos de navegador."
---

# sigma-testing

## Procedimiento

1. Identifica el contrato afectado y utiliza el nivel más pequeño que reproduzca el riesgo. Usa `npm test` para la suite de Node.js y consulta `docs/PRUEBAS.md` para Playwright y verificaciones manuales.
2. Cubre reglas de dominio con unitarias, fronteras de almacenamiento o servicios con integración y recorridos críticos con navegador. Usa datos sintéticos deterministas, perfiles independientes y condiciones de red controladas.
3. En autorización, comprueba los casos permitido y denegado con identidades separadas y verifica que un rechazo deja los datos intactos. Separa las aserciones con dobles de las verificaciones contra RLS en un entorno autorizado.
4. En sincronización, comprueba guardado local, desconexión, reconexión, respuesta perdida y reenvío con el mismo UUID. Contrasta número de intentos, XP y evidencia, incluido un segundo navegador cuando corresponda.

## Criterios de aceptación

- Los casos críticos cubren éxito, rechazo y recuperación, con pasos y resultados reproducibles.
- El reporte identifica comando, entorno, resultado y alcance de cada comprobación. Cualquier prueba bloqueada o pendiente queda identificada.
