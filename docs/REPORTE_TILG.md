# Reporte técnico de avance para TILG

**Proyecto SIGMA · Etapa 02 · Versión v0.2.0**

El prototipo para educación media incorpora autenticación de demostración mediante Supabase y sincronización de intentos. Cada intento completo conserva respuestas, aciertos, competencias y tiempos. Se guarda primero en IndexedDB y se sincroniza con Supabase mediante un identificador único. El resumen de competencias, los XP y la exportación CSV usan los intentos consolidados. El sitio está preparado para servirse en GitHub Pages.

El investigador verificó manualmente la autenticación, el almacenamiento remoto, la recuperación en otro navegador, la persistencia sin Internet, la sincronización al reconectar y la ausencia de duplicados en la prueba realizada con la cuenta demo. Pasaron las 37 pruebas de Node.js. Quedan pendientes la prueba automatizada opcional de navegador en el entorno de preparación y la verificación de seguridad entre cuentas diferentes. Véase el [registro de pruebas](PRUEBAS.md).

**Alcance pedagógico:** los tres ítems se crearon únicamente para demostrar el funcionamiento técnico, no son instrumentos validados ni evidencia. Los otros cuatro módulos son espacios reservados; sus títulos y contenidos definitivos dependen de TILG. El diseño visual y la regla XP son decisiones técnicas provisionales.

**Pendientes prioritarios:** confirmar contenidos y propósito de cada una de las cinco sesiones de 50 minutos; definir indicadores y procedimiento de medición de las competencias y del aprendizaje autónomo; implementar objetivos, autorreflexión, prompts externos, checkpoints, panel local de seguimiento y consolidación de resultados; habilitar los códigos seudónimos solo tras revisión de privacidad y validación técnica. Confirmar autorización institucional y condiciones aplicables antes de aplicar a estudiantes.

Supabase es la fuente principal de los intentos y el navegador conserva un respaldo en IndexedDB. Los intentos de demostración corresponden a la verificación técnica. Las exportaciones y la información identificable se mantienen fuera de GitHub.

La versión v0.2.0 se destina a demostración técnica. La intervención con estudiantes y la evaluación de impacto requieren validaciones adicionales.
