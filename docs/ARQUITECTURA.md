# Arquitectura mínima

## Decisiones

- HTML semántico, CSS sin frameworks y módulos ES. GitHub Pages sirve los archivos estáticos desde la raíz con rutas relativas. El navegador carga `@supabase/supabase-js` 2.119.2 desde jsDelivr y usa la URL del proyecto y una clave publicable.
- La aplicación estática usa Supabase Auth para iniciar sesión con la cuenta de demostración existente. La recuperación valida al usuario con Auth y el acceso requiere un perfil activo en `public.students` cuyo `id` coincide con el UUID autenticado, con código `DEMO-01` y modo `demo`.
- IndexedDB abre `sigma-demo-auth-v1-<UUID>` para la cuenta autenticada. La base anterior `sigma-demo-v1` conserva sus intentos. Cada base tiene un almacén `attempts` con clave `id` e índice `studentCode`.
- Un intento completo se escribe en una transacción; el mensaje de éxito solo aparece después de `oncomplete`. Una escritura fallida permite reintentar. No se persisten abandonos.
- Supabase es la fuente principal. El intento queda pendiente tras el guardado en IndexedDB. `sync.js` lo envía con el UUID generado al iniciar el reto y confirma su existencia bajo la sesión de la cuenta. La tabla requiere un `id` único para resolver reenvíos y un valor predeterminado de `created_at` si la columna es obligatoria.
- El respaldo usa los estados pendiente, sincronizado y error. Los intentos se recuperan al entrar, guardar, recuperar la conexión o volver a la pestaña. Un fallo temporal se reintenta con espera creciente mientras SIGMA permanece abierto. El UUID consolida ambas fuentes y, si coincide, prevalece el contenido remoto.
- CSV UTF-8 con BOM, separado por comas, una fila por respuesta. Incluye modo, código, ID único de intento, módulo, reto, versión de banco, timestamps UTC, pregunta, competencia, respuesta, acierto, tiempo transcurrido de respuesta en ms y XP. El tiempo incluye distracciones y no equivale a tiempo activo de estudio. Se neutralizan prefijos de fórmula en valores de texto.
- XP provisional: 10 por acierto; nivel = 1 + parte entera de XP/50. Se incluyen repeticiones; el XP no es una medida de impacto. Para análisis del piloto definir reglas de intentos, instrumentos, línea base y evaluación final con TILG.
- Ruta: cinco posiciones previstas, solo una habilitada como demo. No se inventan los títulos de los módulos pedagógicos restantes.

## Flujo

`index.html` → `app.js` → `auth.js` (Supabase Auth y perfil activo) → carga JSON → `engine.js` → `storage.js` ↔ `sync.js` (Supabase) → resumen y `csv.js`.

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

El cliente consulta `public.students` por el UUID autenticado y sincroniza `public.attempts` con el token de sesión de esa cuenta. Las políticas RLS de Supabase controlan el acceso en el servidor. El aislamiento de IndexedDB por cuenta separa el respaldo local de la aplicación. La verificación manual de v0.2.0 cubrió dos navegadores con la misma cuenta demo. La validación de seguridad entre cuentas distintas sigue pendiente.

## Siguientes componentes

1. Objetivos por sesión, registro de planificación, autoevaluación y autorreflexión, prompts IA externa sin identificadores. Definir su esquema de datos.
2. Cinco bancos y ruta final conforme a TILG; códigos piloto habilitados exclusivamente con material aprobado.
3. Checkpoints persistentes, panel de seguimiento, importación y consolidación de CSV.
4. Ensayo técnico en dispositivos reales, exportaciones de respaldo y congelación de versión antes de la intervención.
