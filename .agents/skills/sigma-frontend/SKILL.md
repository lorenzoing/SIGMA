---
name: sigma-frontend
description: "Implementa o revisa pantallas, interacción y accesibilidad de SIGMA cuando la tarea afecta HTML, CSS, componentes JavaScript o experiencia de uso."
---

# sigma-frontend

## Procedimiento

1. Revisa `index.html`, `css/styles.css` y los módulos en `js/ui/`. Reutiliza componentes y estilos que encajen con el flujo. Mantén la evaluación y el acceso a datos en sus módulos de dominio y servicio.
2. Parte de la pantalla estrecha y adapta según el contenido. Usa HTML semántico, nombres accesibles y controles nativos. Para adolescentes, emplea instrucciones breves, feedback específico y una ruta clara de recuperación.
3. Define estados inicial, de carga, vacío, éxito y error para las operaciones asíncronas. Mantén foco visible, navegación por teclado y anuncios accesibles de cambios relevantes.
4. Si el cambio afecta el arranque o la interacción, mide el impacto relevante en la carga o respuesta y conserva rutas relativas para el alojamiento estático.

## Criterios de aceptación

- El flujo es usable con teclado, zoom y tamaños representativos, sin desbordamiento que impida operar.
- Los controles tienen nombre accesible y el estado se entiende sin depender del color. Usa WCAG 2.2 AA como objetivo y documenta las comprobaciones realizadas.
- Los estados asíncronos permiten recuperar la operación, y la aplicación conserva su funcionamiento desde una URL con subruta.
