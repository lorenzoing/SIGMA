# ADR 0005 · Sesiones y evidencia de aprendizaje autónomo

**Estado** · Infraestructura local del incremento 010. Migración 00700 preparada para revisión.

## Modelo y continuidad

El inventario histórico y las migraciones 00200 y 00400 confirman que `public.learning_sessions` pertenece al estudiante y ya tiene RLS. El repositorio solo incluye un fixture de su DDL. La migración reutiliza `id`, `student_id` y, si ya existen con un tipo compatible, `module_id`, `started_at` y `completed_at`. Añade `autonomy_mode` como discriminador. Las filas anteriores permanecen intactas. El preflight detiene la migración si encuentra tipos incompatibles o campos obligatorios sin valor para el nuevo flujo. Antes de aplicarla se debe contrastar el DDL exportado de la instancia, incluidas restricciones adicionales.

Una tabla hija registra eventos con UUID, hora del cliente y hora de recepción en el servidor. Se eligió un registro de eventos para reanudar sesiones, conservar el orden de las operaciones locales y reintentar envíos sin reemplazar el historial. La RPC valida propiedad, perfil operativo y modo, serializa escrituras por sesión y acepta el mismo UUID con carga idéntica. RLS protege la lectura y conserva la ruta anterior de escritura para sesiones legadas. Un UUID en conflicto conserva el estado confirmado y el pendiente local para revisión.

## Evidencia

| Dimensión | Dato registrado |
| --- | --- |
| Establecimiento de objetivos | Meta declarada al iniciar |
| Gestión del tiempo | Minutos de práctica y revisión planificados. Inicio y cierre observados por la aplicación |
| Evaluación del aprendizaje | Autoevaluación declarada del cumplimiento y UUID de intentos completados. Los resultados siguen en la tabla de intentos |
| Autorreflexión | Reflexión final declarada |

La apertura de guía y el inicio de intento son interacciones. Los intentos completados se vinculan por UUID y se desglosan según su tipo original. Un intervalo entre marcas del cliente puede incluir interrupciones. Ningún contador, marca de tiempo o respuesta declarada se convierte automáticamente en un puntaje de dominio.

## Contrato para el frontend

1. Crea `createLearningSessions({ client, student })` con el perfil académico verificado. Llama a `sync()` al abrir el espacio de sesiones y a `recover(moduleId)` para buscar la última incompleta. El respaldo IndexedDB se separa por UUID y modo. Llama a `close()` al salir o cambiar de cuenta.
2. `begin({ id?, moduleId, goal, practiceMinutes, reviewMinutes })` registra el plan al iniciar. `recordGuideOpen(sessionId)` registra una apertura real. `recordAttemptStarted(sessionId, { attemptId, attemptKind })` usa el UUID del intento y su tipo `first`, `retry` o `transfer`. `recordAttemptCompleted` recibe el mismo par después de guardar el intento.
3. `finish(sessionId, { goalAssessment, reflection })` admite `achieved`, `partial` y `not_achieved`. Las operaciones retornan una sesión guardada localmente. `sync()` retorna `synced`, `offline`, `error` o `closed`. Los pendientes se reintentan al recuperar la red. La confirmación del evento de intento completado requiere que el intento académico ya exista en Supabase. Tras sincronizar intentos, el futuro controlador puede volver a llamar a `sync()`.
4. `describeLearningSession` entrega bloques observados, declarados y de interacción. `learningSessionCSVs(sessions, { mode })` genera un CSV por sesión y otro por evento, con modo explícito y celdas protegidas para texto libre. La reflexión se exporta en el resumen. Los archivos resultantes deben mantenerse fuera del repositorio público.

La interfaz aprobada todavía no invoca estos contratos. El incremento no empieza a capturar actividad de estudiantes por sí solo. La recuperación restablece la sesión de aprendizaje y sus eventos. Los intentos matemáticos incompletos conservan su comportamiento anterior.

## Observaciones pendientes de 009

- `pil-m3-l1-f2` conserva respuesta y letra en ambas variantes. El cambio de datos no permite distinguir la transferencia de recordar la respuesta.
- `pil-m4-l3-f2` alterna entre una unidad de superficie y una lineal. Pertenecen al mismo contenido general y su equivalencia requiere revisión.

Ambas familias conservan sus versiones y su contenido.
