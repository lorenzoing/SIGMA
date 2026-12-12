# ADR 0002 · Estructura del App Shell

**Estado** · Implementado en el árbol de trabajo.

Las futuras vistas de SIGMA necesitan conservar la navegación y definir quién controla el scroll. Un layout completo por vista duplicaría encabezados y gestión del teclado. SIGMA adopta regiones HTML estables, CSS Grid y un controlador ES modular compartido.

Las vistas montan su contenido y poseen su región desplazable. El shell controla transiciones y paneles plegables. Los datos, las sesiones y los permisos siguen bajo sus módulos actuales. El [contrato UX](../UX-STRUCTURE.md) define los puntos de montaje y el alcance de los cambios visuales.
