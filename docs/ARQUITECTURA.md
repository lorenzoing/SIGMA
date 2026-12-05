# Arquitectura mínima

## Decisiones

- HTML semántico, CSS sin frameworks y ES modules. El navegador carga JSON por HTTP(S).
- Una aplicación estática sin cuentas externas, telemetría ni IA integrada.
- El código demo se valida localmente. La habilitación de códigos del piloto será posterior, sin nombres ni identificadores directos. Los códigos son seudónimos, no credenciales de seguridad. Mantener cualquier tabla de vinculación fuera de SIGMA y fuera de Git, bajo custodia autorizada.
- Dos bases IndexedDB distintas: `sigma-demo-v1` y `sigma-pilot-v1`. Solo la primera se abre en esta versión. Cada base tiene un almacén `attempts` con clave `id` e índice `studentCode`.
- Un intento completo se escribe en una transacción; el mensaje de éxito solo aparece después de `oncomplete`. Una escritura fallida permite reintentar. No se persisten abandonos.
- CSV UTF-8 con BOM, separado por comas, una fila por respuesta. Incluye modo, código, ID único de intento, módulo, reto, versión de banco, timestamps UTC, pregunta, competencia, respuesta, acierto, tiempo transcurrido de respuesta en ms y XP. El tiempo incluye distracciones y no equivale a tiempo activo de estudio. Se neutralizan prefijos de fórmula en valores de texto.
- XP provisional: 10 por acierto; nivel = 1 + parte entera de XP/50. Se incluyen repeticiones; el XP no es una medida de impacto. Para análisis del piloto definir reglas de intentos, instrumentos, línea base y evaluación final con TILG.
- Ruta: cinco posiciones previstas, solo una habilitada como demo. No se inventan los títulos de los módulos pedagógicos restantes.

## Flujo

`index.html` -> `app.js` -> `session.js` + carga JSON -> `engine.js` -> feedback -> `storage.js` -> resumen -> `csv.js`.

## Modelo de datos

```text
Attempt: id, studentCode, mode, moduleId, challengeId,
         challengeVersion, startedAt, completedAt, responses[]
Response: questionId, competency, value, correct, responseMs
Challenge: id, version, moduleId, mode, title, questions[]
Question: id, competency, type, prompt, answer, feedback,
          options (choice) o tolerance (numeric)
```

Las tres competencias se identifican mediante `interpretacion`, `formulacion`, `argumentacion`. La pregunta numérica acepta punto o coma decimal; no evalúa expresiones matemáticas. Se verifica el banco al cargarlo. Incrementar versión cuando cambie contenido o reglas de corrección.

## Siguientes componentes

1. Objetivos por sesión, registro de planificación, autoevaluación y autorreflexión, prompts IA externa sin identificadores. Definir su esquema de datos.
2. Cinco bancos y ruta final conforme a TILG; códigos piloto habilitados exclusivamente con material aprobado.
3. Checkpoints persistentes, identificación de sesión, panel de seguimiento, importación/consolidación de CSV y protección frente a duplicados.
4. Ensayo técnico en dispositivos reales, exportaciones de respaldo y congelación de versión antes de la intervención.
