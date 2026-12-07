---
name: sigma-supabase
description: "Diseña o modifica la integración de SIGMA con PostgreSQL y Supabase cuando la tarea incluye Auth, RLS, RBAC, SQL, RPC, Edge Functions o sincronización de intentos."
---

# sigma-supabase

## Procedimiento

1. Revisa el esquema y las políticas versionadas disponibles, `js/core/auth.js`, `js/core/sync.js` y, para permisos, el ADR 0001. Enumera las operaciones y sus actores autorizados. Usa la identidad de Auth y las relaciones verificadas en PostgreSQL para evaluar cada contexto.
2. Versiona las migraciones SQL en pasos que puedan verificarse con datos sintéticos. Protege invariantes con restricciones y transacciones. Elige índices a partir de filtros, uniones y planes representativos.
3. Usa RPC para operaciones que deban ser atómicas en PostgreSQL. Si una operación exige credenciales de servidor o integra un servicio externo, evalúa una Edge Function. Valida identidad y permiso en la operación y limita privilegios, incluidos los de funciones `SECURITY DEFINER` cuando sean necesarias.
4. En sincronización, conserva el UUID, confirma escrituras bajo la cuenta correcta, pagina lecturas con orden estable y prueba reenvíos tras una confirmación perdida. Conserva evidencia pendiente si falla la red.

## Criterios de aceptación

- Cada operación especifica identidad, permiso, contexto y control en el servidor. Las políticas y funciones incluyen casos permitidos y denegados.
- Las migraciones registran dependencias, compatibilidad y estrategia de recuperación. Las escrituras repetidas conservan un único intento y la misma evidencia.
- Las consultas complejas o frecuentes se contrastan con un plan representativo cuando el entorno lo permite.
