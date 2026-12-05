# Reporte técnico de avance para TILG

**Proyecto:** SIGMA · **Etapa:** 01 · **Versión:** v0.1.0

Se construyó el prototipo estático modular para educación media con acceso de demostración, ruta visual de cinco posiciones, un reto de tres preguntas de práctica (selección múltiple y respuesta numérica), retroalimentación explicativa, XP/nivel, resumen por las tres competencias, persistencia local implementada mediante IndexedDB y exportación individual CSV. Se separaron datos, presentación y lógica y se inicializó el control de versiones Git.

**Estado de verificación:** siete pruebas unitarias aprobadas. La prueba integral se preparó e intentó, pero la política de Chromium del entorno bloqueó la navegación local. La validación de interfaz, persistencia real, descarga y adaptación en dispositivos está pendiente en Windows. No hay intervención realizada ni datos empíricos.

**Alcance pedagógico:** los tres ítems se crearon únicamente para demostrar el funcionamiento técnico, no son instrumentos validados ni evidencia. Los otros cuatro módulos son espacios reservados; sus títulos y contenidos definitivos dependen de TILG. El diseño visual y la regla XP son decisiones técnicas provisionales.

**Pendientes prioritarios:** confirmar contenidos y propósito de cada una de las cinco sesiones de 50 minutos; definir indicadores y procedimiento de medición de las competencias y del aprendizaje autónomo; implementar objetivos, autorreflexión, prompts externos, checkpoints, panel local de seguimiento y consolidación de resultados; habilitar los códigos seudónimos solo tras revisión de privacidad y validación técnica. Confirmar autorización institucional y condiciones aplicables antes de aplicar a estudiantes.

**Datos:** separados por modo y origen; los registros demo no son datos de investigación. La app no envía registros a un servidor. No publicar exportaciones ni información identificable en GitHub. Para equipos distintos, cada exportación se recogerá mediante el procedimiento autorizado y se consolidará fuera del sitio público.

**Conclusión:** se dispone de código inicial y pruebas unitarias. Es un prototipo de demostración, aún no una versión apta para iniciar la intervención ni para afirmar resultados de impacto.
