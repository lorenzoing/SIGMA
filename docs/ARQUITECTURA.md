# Arquitectura mínima

## Decisiones

- HTML semántico, CSS sin frameworks y módulos ES. GitHub Pages sirve los archivos estáticos desde la raíz con rutas relativas. El navegador carga `@supabase/supabase-js` 2.119.2 desde jsDelivr y usa la URL del proyecto y una clave publicable.
- El incremento local v0.3.0 usa Supabase Auth para el acceso individual. `public.profiles` conserva el UUID de Auth y `public.students` conserva el perfil académico con el mismo UUID. La ruta académica requiere perfil académico activo y permisos propios vigentes. La administración exige permisos globales vigentes y TOTP.
- IndexedDB abre `sigma-demo-auth-v1-<UUID>` para la cuenta autenticada. La base anterior `sigma-demo-v1` conserva sus intentos. Cada base tiene un almacén `attempts` con clave `id` e índice `studentCode`.
- Un intento completo se escribe en una transacción; el mensaje de éxito solo aparece después de `oncomplete`. Una escritura fallida permite reintentar. No se persisten abandonos.
- Supabase es la fuente principal. El intento queda pendiente tras el guardado en IndexedDB. `sync.js` lo envía con el UUID generado al iniciar el reto y confirma su existencia bajo la sesión de la cuenta. La tabla requiere un `id` único para resolver reenvíos y un valor predeterminado de `created_at` si la columna es obligatoria.
- El respaldo usa los estados pendiente, sincronizado y error. Los intentos se recuperan al entrar, guardar, recuperar la conexión o volver a la pestaña. Un fallo temporal se reintenta con espera creciente mientras SIGMA permanece abierto. El UUID consolida ambas fuentes y, si coincide, prevalece el contenido remoto.
- CSV UTF-8 con BOM, separado por comas, una fila por respuesta. Incluye modo, código, ID único de intento, módulo, reto, versión de banco, timestamps UTC, pregunta, competencia, respuesta, acierto, tiempo transcurrido de respuesta en ms y XP. El tiempo incluye distracciones y no equivale a tiempo activo de estudio. Se neutralizan prefijos de fórmula en valores de texto.
- XP provisional: 10 por acierto; nivel = 1 + parte entera de XP/50. Se incluyen repeticiones; el XP no es una medida de impacto. Para análisis del piloto definir reglas de intentos, instrumentos, línea base y evaluación final con TILG.
- Ruta: cinco posiciones previstas, solo una habilitada como demo. No se inventan los títulos de los módulos pedagógicos restantes.
- La vista de aprendizaje usa `js/ui/learning.js` para presentar la ruta, el resumen y las competencias. La racha se deriva de las fechas locales de intentos completos y cuenta días consecutivos desde hoy o ayer. El indicador se calcula al mostrar la ruta y los intentos siguen siendo su única fuente.
- El [ADR 0004](adr/0004-versioned-question-banks.md) define la selección por competencia, contenido y dificultad, las variantes de demostración y la evidencia registrada por pregunta.
- El [incremento 009](INCREMENTO-009-BANCO.md) adapta los borradores piloto al motor y mantiene su catálogo bloqueado durante la revisión. Las exposiciones previas orientan la selección de variantes y el tipo de intento se conserva en la evidencia.
- El [ADR 0005](adr/0005-learning-autonomy.md) define la infraestructura de sesiones para objetivos, planificación, autoevaluación y reflexión, con eventos separados de los resultados matemáticos.
- El [ADR 0006](adr/0006-learning-microinteractions.md) establece los hitos del primer recorrido y la persistencia de microinteracciones independientes.

## Flujo

Las preferencias visuales se cargan tras verificar la identidad y se sincronizan por UUID en un almacén independiente. El [ADR 0003](adr/0003-user-preferences.md) describe el contrato para futuras vistas.

`index.html` → `app.js` → `identity.js` → Supabase Auth y RPC de sesión. La ruta académica carga el banco, `engine.js`, `storage.js`, `sync.js` y `csv.js`. La interfaz administrativa se carga después de autenticar y usa RPC autorizadas y Edge Functions para el alta y el restablecimiento en Auth.

## Modelo de datos

```text
Attempt: id, studentId, studentCode, mode, moduleId, challengeId,
         challengeVersion, startedAt, completedAt, responses[], syncStatus
Response: questionId, competency, value, correct, responseMs
Challenge: id, version, moduleId, mode, title, questions[]
Question: id, competency, type, prompt, answer, feedback,
          options (choice) o tolerance (numeric)
```

Las tres competencias se identifican mediante `interpretacion`, `formulacion`, `argumentacion`. La pregunta numérica acepta punto o coma decimal; no evalúa expresiones matemáticas. Se verifica el banco al cargarlo. Incrementar versión cuando cambie contenido o reglas de corrección.

## Acceso a datos

Las políticas RLS autorizan el acceso académico en el servidor. El cliente sincroniza `public.attempts` con el token de la cuenta verificada y conserva el respaldo aislado por cuenta. La administración consulta el catálogo privado mediante RPC autorizadas en cada solicitud. El bloqueo de las mutaciones de autorización y su auditoría forman parte de la misma transacción. El estado de las verificaciones y el procedimiento de despliegue están en la [guía de administración](administracion-v0.3.0.md).

## Siguientes componentes

1. Integrar los controles de objetivos, planificación, autoevaluación y autorreflexión con la infraestructura de sesiones. Definir el flujo de prompts para IA externa sin identificadores.
2. Cinco bancos y ruta final conforme a TILG; códigos piloto habilitados exclusivamente con material aprobado.
3. Checkpoints persistentes, panel de seguimiento, importación y consolidación de CSV.
4. Ensayo técnico en dispositivos reales, exportaciones de respaldo y congelación de versión antes de la intervención.
