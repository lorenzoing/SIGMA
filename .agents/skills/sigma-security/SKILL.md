---
name: sigma-security
description: "Realiza revisiones defensivas de autenticación, autorización, credenciales y privacidad cuando una tarea de SIGMA cambia controles de acceso o exposición de datos educativos."
---

# sigma-security

## Procedimiento

1. Traza la identidad y los datos desde el navegador hasta Auth, RLS, API, almacenamiento local y exportaciones. Identifica dónde se decide el acceso, cómo se revoca y qué privilegios se requieren.
2. Contrasta los cambios con los riesgos OWASP pertinentes. Evalúa pertenencia al recurso y al contexto, separación de ambientes y conjuntos de datos, caducidad de sesión y registro de acciones privilegiadas.
3. Revisa clave pública frente a credenciales de servidor, minimización de datos de menores y salidas como logs, CSV, capturas o mensajes de error. Evalúa exposición sin transformar datos de investigación en material de prueba.
4. Documenta deficiencias y correcciones a partir del código, las políticas y los controles observables. Limita las comprobaciones a revisiones defensivas y pruebas funcionales autorizadas con datos sintéticos.

## Criterios de aceptación

- Cada hallazgo incluye impacto, ubicación, control responsable y corrección propuesta.
- Los límites de acceso y las acciones auditables quedan identificados. El informe separa la evidencia revisada de las verificaciones de seguridad aún pendientes.
