---
name: sigma-code-review
description: "Revisa cambios de SIGMA y entrega hallazgos priorizados cuando se solicita evaluar un diff, una propuesta, una regresión o la preparación de una entrega."
---

# sigma-code-review

## Procedimiento

1. Lee la meta, el diff y los contratos afectados. Sigue a los llamadores y considera datos existentes, errores parciales, concurrencia y navegación normal.
2. Busca primero fallos de corrección, acceso y pérdida de datos. Después examina regresiones, compatibilidad con GitHub Pages, rendimiento medible, mantenibilidad y complejidad que dificulte verificar el cambio.
3. Sustenta cada hallazgo con un escenario concreto, su efecto, la ubicación y una corrección accionable. Usa pruebas seguras y proporcionales para confirmar la evidencia.
4. Ordena los hallazgos por gravedad. Si la revisión es el único entregable, conserva el árbol de trabajo y separa preguntas abiertas, sugerencias menores y límites de verificación.

## Criterios de aceptación

- Cada hallazgo indica prioridad, archivo y línea, condición, impacto y corrección propuesta.
- El informe distingue fallos confirmados de riesgos pendientes. Si carece de hallazgos, indica el alcance revisado y las pruebas relevantes que quedaron pendientes.
