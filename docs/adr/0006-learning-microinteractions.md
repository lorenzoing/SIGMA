# ADR 0006 · Microinteracciones del primer recorrido

**Estado** · Infraestructura local del incremento 012; integración visual en incremento 013. Migración 00800 preparada para revisión.

## Decisión

El parche 011 está aplicado en el árbol de trabajo. Sus formularios y registros se conservan. El nuevo motor sustituirá la planificación independiente como flujo principal cuando se conecten las pantallas de transición. Los contratos históricos de sesiones del ADR 0005 siguen disponibles. La gestión del tiempo nueva registra una estimación declarada o una percepción/estrategia según el módulo y la versión y carece de asignaciones obligatorias de minutos de práctica y revisión.

En el banco 009 un módulo contiene tres niveles y cada nivel contiene dos familias. El adaptador conserva ahora `levels[].id`, `label` y la pauta de cada nivel, además de la pauta aplanada de seis familias que ya usa el motor. El reto DEMO activo carece de tres niveles pedagógicos definidos y no tiene microinteracciones asignadas. El piloto sigue bloqueado.

| Orden | Hito | Dimensión | Formato |
| --- | --- | --- | --- |
| 1 | Antes del nivel 1 | Establecimiento de objetivos | Tarjetas de objetivos |
| 2 | Después del nivel 1 | Gestión del tiempo | Selector de tiempo estimado |
| 3 | Después del nivel 2 | Evaluación del aprendizaje | Escala visual de autonomía percibida |
| 4 | Después del nivel 3 | Autorreflexión | Selección de estrategias |

## Datos y sincronización

El catálogo JSON combina plantillas y definiciones versionadas por módulo. Cada opción tiene un ID estable. La configuración `visual` pertenece a la vista. Para añadir formatos se registra una función de validación de selección y, cuando corresponda, su renderizador. Las versiones anteriores deben permanecer en el catálogo para reproducir etiquetas y enunciados del diario o recuperar una presentación pendiente.

El respaldo IndexedDB y la tabla `learning_microinteractions` identifican una etapa por UUID del estudiante, modo, módulo y orden. La fila conserva definición y versión, formato, dimensión, nivel, momento, estado y marcas temporales. `presentedAt` y `resolvedAt` provienen del cliente. `receivedAt` pertenece al servidor. Solo el estado `answered` contiene IDs de opciones declaradas. `skipped` conserva la omisión explícita con respuesta nula. Los tiempos y estados son evidencia de interacción, sin conversión a nota, XP o desbloqueos.

Se reutilizan el almacenamiento transaccional y las solicitudes ligadas a la cuenta del incremento 010. La RPC valida pertenencia, modo, estado y secuencia. Reenviar la misma etapa conserva una fila. Si dos dispositivos resuelven la misma etapa, prevalece la primera resolución confirmada. Si los dispositivos presentaron distintas versiones y el servidor aún conserva una presentación pendiente, la edición incompatible permanece pendiente en el cliente. El catálogo cliente valida las opciones exactas, y la RPC valida estructura e IDs. El DDL de 00700 y sus registros permanecen intactos.

## Contrato para las vistas

1. Carga `data/microinteractions.json` y pásalo a `createMicrointeractionCatalog(json)`. Crea `createMicrointeractions({ client, student, catalog })` con el perfil académico verificado. Ejecuta `sync()` al abrir el recorrido y `close()` al salir o cambiar de cuenta. La reconexión reintenta el envío.
2. Tras cada hito real emite `trigger({ moduleId, levelId, moment, walkthroughKind })`. `walkthroughKind` describe el recorrido completo del módulo. Solo `first` habilita la presentación. Emite `after` tras confirmar el nivel correspondiente, aunque para completarlo se haya necesitado reintentar un reto. El índice de pregunta y el tipo de intento matemático se mantienen independientes.
3. Si `trigger` devuelve una presentación nueva, móntala como vista con el contrato del App Shell. Si devuelve `null`, el flujo puede continuar. Después de recargar, `recover({ moduleId, walkthroughKind })` recupera una presentación pendiente del primer recorrido. `answer(record.id, optionIds)` y `skip(record.id)` cierran el paso. La omisión debe estar disponible como acción accesible.
4. `journal()` devuelve registros resueltos con bloques `record`, `definition`, `observed` y `declared`. Mi aprendizaje podrá usar estos datos para consultar metas, evaluaciones y reflexiones. La vista de transición del incremento 013 llama al motor; Mi aprendizaje es un diario de consulta.

La migración 00800 queda pendiente de aplicación y verificación en Supabase. No activa pantallas ni cambia el acceso al piloto.
