# Incremento 011 · Mi aprendizaje

Vista voluntaria e independiente del reto. Menú lateral en escritorio y menú de cuenta en móvil (sin modificar los cuatro destinos inferiores). Usa el App Shell existente, tokens de apariencia y desplazamiento restringido al contenido de la vista.

- Mi plan registra la meta y minutos de práctica/revisión mediante `begin`. Los valores inicialmente sugeridos son los del prototipo (32, 33, 32, 32, 30 minutos); no son mediciones.
- Mi reflexión permite autoevaluar y cerrar un plan existente mediante `finish`. El plan guardado es inmutable y se puede recuperar o consultar al cerrar. Un nuevo plan crea otra sesión. No se fabrican metas para reflexiones sin plan.
- Solo aparecen módulos que tienen retos publicados en el catálogo del modo autenticado. Los borradores piloto conservan su estado y la vista muestra un estado vacío si no hay publicaciones.
- Si hay un plan abierto del módulo, el inicio del reto, apertura de guía y intento guardado se vinculan en segundo plano. Si no hay plan, el reto funciona normalmente. No se modifica la calificación, el diseño ni el guardado académico. Los fallos de registro autónomo no impiden guardar el intento.
- La sesión de autonomía se cierra al cambiar de cuenta; IndexedDB conserva los pendientes por UUID y modo. Se solicita sincronización al abrir la vista, al recuperar conectividad y cuando se confirman intentos. El indicador de esta vista informa el estado autónomo, separado del indicador de resultados.
- No se modifica SQL ni se aplica la migración 00700. Su despliegue y la prueba autenticada real son requisitos para confirmar la sincronización remota. La exportación autónoma existente en el servicio no se expone todavía en esta vista.

Validación: 76 pruebas Node.js aprobadas (71 anteriores + 5 nuevas). Para la copia de trabajo se restauró el banco pedagógico original 009, ausente del ZIP frontend y requerido por las pruebas existentes; no forma parte del parche. No se ejecutó el recorrido visual porque el binario Chromium no está instalado. Pendiente prueba manual en escritorio/móvil y con Supabase real. Sin publicación, push ni cambios al proyecto remoto.
