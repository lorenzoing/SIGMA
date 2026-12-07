---
name: sigma-architecture
description: "Diseña o revisa límites entre módulos, contratos, evolución de datos y decisiones arquitectónicas de SIGMA cuando un cambio afecta a varios componentes o requiere un ADR."
---

# sigma-architecture

## Procedimiento

1. Traza el flujo afectado desde `js/app.js` hasta el dominio, los servicios y el almacenamiento. Revisa los contratos que ya consumen la interfaz, el resumen y la exportación.
2. Ubica cada responsabilidad en el módulo dueño de sus reglas. Define datos de entrada y salida, errores y comportamiento al reintentar. Añade un patrón de diseño cuando reduzca repetición o acoplamiento demostrables.
3. Si cambia un contrato persistido, identifica los registros que existen hoy y ordena los pasos compatibles de lectura, escritura y migración. Comprueba el comportamiento de una sesión abierta durante la transición.
4. Si la decisión tiene efectos duraderos, prepara un ADR con contexto, alternativas, decisión, consecuencias y estado. Consulta el ADR 0001 para cambios relacionados con usuarios y permisos.

## Criterios de aceptación

- Cada responsabilidad tiene un módulo dueño y las dependencias atraviesan contratos explícitos.
- El diseño explica cómo se conservan los registros existentes, cómo falla la transición y cómo se recupera.
- Los cambios de escala o de complejidad responden a un requisito o una medición. El ADR distingue decisiones de trabajo implementado.
