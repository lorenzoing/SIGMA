# ADR UX-002 · Navegación por contexto y áreas de desplazamiento

## Decisión

SIGMA separa la navegación global del flujo de resolución de retos. El shell del estudiante utiliza un encabezado persistente y regiones con dimensiones controladas. El documento no debe desplazarse globalmente durante el uso autenticado.

## Referencias de producto

- Duolingo presenta la ruta como pantalla principal, organiza destinos generales en pestañas y agrupa ajustes bajo el perfil. Durante una lección, la interfaz debe reducir distracciones y priorizar el progreso y la acción de respuesta. Referencias: [guía oficial de la ruta y pestañas](https://duolingotest.zendesk.com/hc/en-us/articles/6448984613773-Guide-to-understanding-Duolingo-s-learning-path) y [rediseño oficial de pestañas](https://blog.duolingo.com/core-tabs-redesign/).
- Khan Academy utiliza un espacio de aprendizaje con navegación lateral para clases, cursos, perfil y progreso, y permite regresar al inicio desde el logotipo o el menú de cuenta. Referencia: [Learner Home](https://support.khanacademy.org/hc/en-us/articles/360030629852-What-is-my-Learner-Home-page-and-what-can-I-do-there).

SIGMA adapta estos patrones a su arquitectura web; no replica visualmente ninguna aplicación.

## Reglas de layout

### Shell de ruta

- Encabezado global fijo.
- Escritorio: navegación lateral persistente.
- Móvil/tableta estrecha: navegación inferior persistente.
- Resumen y estadísticas en región superior estable.
- Únicamente `route-map-scroll` desplaza los nodos del mapa.

### Shell de reto

- Flecha de regreso junto al logotipo.
- Indicador de sincronización iconográfico con nombre accesible.
- Menú de cuenta desplegable.
- Progreso y metadatos del reto en región superior.
- `challenge-scroll` es la única región de contenido desplazable.
- Barra de acción anclada al borde inferior del área de aplicación.
- Navegación general oculta durante el reto.

### Contexto administrativo

Al abrir el espacio de cuenta/administración desde el shell del estudiante, se retiran las clases de layout del estudiante. Al volver a la ruta, se restauran. Los permisos y operaciones de servidor permanecen intactos.

## No objetivos

Este parche no incorpora todavía guía por reto, SVG de estímulo, variantes de preguntas ni editor de contenidos. Se implementarán como incrementos separados sobre esta estructura.
