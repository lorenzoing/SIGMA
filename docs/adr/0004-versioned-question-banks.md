# ADR 0004 · Bancos versionados de preguntas

**Estado** · Implementado localmente en el incremento 008.

La versión 1 del reto de demostración conserva su lista de preguntas fijas. La versión 2 tiene un banco y una pauta ordenada. Cada posición exige una combinación exacta de competencia, contenido y dificultad. La selección es aleatoria entre las familias elegibles, sin repetir su identificador dentro del intento. Un banco insuficiente se rechaza en la carga.

Cada familia identifica una pregunta y su versión. Sus variantes declaran parámetros numéricos, enunciado, respuesta y retroalimentación como datos. Se eligieron variantes explícitas para poder revisar las explicaciones y los criterios de cada ejercicio sin ejecutar expresiones procedentes del banco. La demostración cambia el total de preguntas del ejercicio de porcentajes. Las variantes usan el mismo procedimiento y su dificultad declarada corresponde a la clasificación del banco de práctica.

El catálogo acepta una fuente que devuelve `{ modules, challenges }`. Una futura fuente de Supabase deberá entregar publicaciones autorizadas usando ese contrato y conservar sus versiones. La fuente estática publica contenido de demostración. El respaldo persistente del catálogo es exclusivo de ese modo. El motor selecciona y evalúa en memoria durante una sesión abierta, incluso sin conexión. Iniciar o verificar una sesión sigue requiriendo conexión.

El intento conserva ambas versiones del contrato. Los registros históricos mantienen sus campos originales. Las respuestas nuevas añaden identificadores y versiones de pregunta y banco, variante, parámetros y una copia del ejercicio efectivamente mostrado, incluida su regla de corrección y explicación. La evidencia viaja en el JSON de `responses` y se añade al final de las columnas del CSV. Los registros anteriores dejan vacías las columnas nuevas. XP, nivel y resumen siguen consumiendo los mismos campos de acierto y competencia.
