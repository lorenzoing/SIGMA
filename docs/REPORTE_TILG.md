# Reporte técnico de avance para TILG

**Proyecto SIGMA · Cierre técnico de v0.3.0**

El prototipo para educación media incorpora autenticación de demostración mediante Supabase y sincronización de intentos. Cada intento completo conserva respuestas, aciertos, competencias y tiempos. Se guarda primero en IndexedDB y se sincroniza con Supabase mediante un identificador único. El resumen de competencias, los XP y la exportación CSV usan los intentos consolidados. El sitio está preparado para servirse en GitHub Pages.

En v0.2.0 el investigador verificó manualmente la autenticación, el almacenamiento remoto, la recuperación en otro navegador, la persistencia sin Internet, la sincronización al reconectar y la ausencia de duplicados en la prueba con una cuenta demo. Posteriormente reportó 28 pruebas de aislamiento aprobadas entre cuentas de demostración.

Para v0.3.0, el investigador confirmó el funcionamiento del panel administrativo, MFA, la gestión de usuarios y roles y el acceso estudiantil. Pasaron las 42 pruebas automatizadas de Node.js y la suite SQL administrativa. En Docker Desktop con PostgreSQL 17.12, dos conexiones independientes intentaron desactivar simultáneamente a dos administradores sintéticos. La segunda quedó bloqueada hasta que confirmó la primera y recibió el rechazo de integridad `23514`. La base desechable conservó un superadministrador efectivo. Véase el [registro de pruebas](PRUEBAS.md).

**Alcance pedagógico:** los tres ítems se crearon únicamente para demostrar el funcionamiento técnico, no son instrumentos validados ni evidencia. Los otros cuatro módulos son espacios reservados; sus títulos y contenidos definitivos dependen de TILG. El diseño visual y la regla XP son decisiones técnicas provisionales.

**Pendientes prioritarios:** confirmar contenidos y propósito de cada una de las cinco sesiones de 50 minutos; definir indicadores y procedimiento de medición de las competencias y del aprendizaje autónomo; implementar objetivos, autorreflexión, prompts externos, checkpoints, panel local de seguimiento y consolidación de resultados; habilitar los códigos seudónimos solo tras revisión de privacidad y validación técnica. Confirmar autorización institucional y condiciones aplicables antes de aplicar a estudiantes.

Supabase es la fuente principal de los intentos y el navegador conserva un respaldo en IndexedDB. Los intentos de demostración corresponden a la verificación técnica. Las exportaciones y la información identificable se mantienen fuera de GitHub.

SIGMA se destina a demostración técnica. La intervención con estudiantes y la evaluación de impacto requieren validaciones adicionales.

## Incremento 022 · Seguimiento de resultados

Se preparó localmente el panel administrativo para consultar la evidencia académica y de aprendizaje autónomo almacenada en Supabase. El reporte separa demostración y piloto, incluye participantes sin intentos y distingue declaraciones, actividad e indicadores matemáticos. Las estadísticas descriptivas indican su denominador y distinguen ausencia de datos de cero. Los siete CSV conservan trazabilidad por pregunta y versión. La exportación administrativa requiere un permiso global adicional y deja constancia en auditoría. Queda pendiente la activación y verificación en Supabase. Véase la [guía del incremento 022](INCREMENTO-022-RESULTADOS.md).
