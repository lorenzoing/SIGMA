# SIGMA App Shell — Contrato estructural v2 (prototipo 04 aprobado)

Este documento define la estructura protegida de las pantallas de SIGMA. Los módulos de contenido deben ocupar los espacios existentes y no redefinir la distribución global.

## Regiones

~~~text
┌─────────────────────────────────────────────────────┐
│ header · marca, regreso, estado y cuenta            │
├────────────┬─────────────────────────┬──────────────┤
│ navigation │ main · vista y su scroll │ context      │
│            │ actions · cuando aplica  │              │
└────────────┴─────────────────────────┴──────────────┘
~~~

### Encabezado
- Una sola fila de altura controlada por `--shell-header-height`.
- Marca SIGMA a la izquierda; estado de sincronización y mensajes a la derecha.
- En escritorio, el botón de tres líneas está junto al logotipo y expande/contrae la barra lateral.
- En móvil, el encabezado muestra la marca, sincronización y mensajes; el acceso a cuenta pasa a la navegación inferior.
- Durante un reto, la flecha junto al logotipo vuelve a la ruta.

### Espacio de aprendizaje
- Escritorio desde 1280 px: navegación completa a la izquierda, ruta centrada con ancho máximo de 660 px e indicadores con nombre en una columna a la derecha. El menú puede ocultar completamente la navegación.
- Por debajo de 1280 px: los mismos indicadores ocupan una fila fija bajo el encabezado, sin modal; la navegación de PC/tableta se oculta y se abre con el menú. El panel de detalle continúa disponible desde 861 px.
- Móvil: navegación inferior de cuatro destinos (ruta, progreso, estadísticas y cuenta); no hay botones de navegación duplicados en el encabezado.
- En móvil, estadísticas enfoca los indicadores visibles; la cuenta sigue como menú sobre la navegación. El detalle del nivel aparece junto al nodo.
- La ruta desplaza únicamente `.route-map-scroll` y presenta niveles serpenteantes desde abajo hacia arriba; las descripciones se abren al activar cada nodo. La barra de scroll se oculta y las flechas permiten recorrer verticalmente el mapa, además de rueda, teclado y gesto táctil.
- El progreso desplaza únicamente `#progress-view`, siempre en vertical.

### Espacio de reto
- Oculta navegación general y panel contextual.
- Encabezado de reto y progreso permanecen fijos.
- `.challenge-scroll` es la única región desplazable.
- `.challenge-footer` permanece anclado en la región inferior.
- La guía futura se abrirá como panel superpuesto y no cambiará el grid principal.

### Acceso
- Ocupa el viewport disponible bajo el encabezado.
- El documento queda fijo y sin footer. Si el teclado, el zoom o el cambio de contraseña reducen el espacio, el formulario puede desplazarse dentro de su región.
- Escritorio: ilustración y formulario en dos columnas.
- Móvil: ilustración compacta y formulario en una sola columna.

### Administración

- Conserva el menú y las operaciones existentes. La navegación administrativa usa el mismo botón de apertura que aprendizaje cuando está plegada. El contenido central tiene su propio scroll.

## Breakpoints de shell
- Móvil: hasta 46rem.
- PC/tableta compacta: más de 46rem y menos de 1280 px.
- Escritorio amplio: desde 1280 px.
- Panel de detalle: desde 861 px. Administración conserva su umbral de 72rem.

Los breakpoints son parte del contrato y no deben cambiarse desde un parche de contenido. En móvil, la navegación inferior utiliza `--shell-mobile-nav-height` y se oculta durante un reto.

## Archivos estructurales protegidos
- `index.html` (solo las regiones del shell y sus puntos de montaje).
- `css/shell.css`.
- `js/ui/shell.js`.
- Transiciones de estado de shell en `js/app.js`.

Los parches de contenido deben preferir `css/views/*` y `js/views/*`. Si una función necesita modificar una región protegida, debe proponerse primero una nueva versión del contrato UX.

## Reglas de scroll
- `body` y `main` no se desplazan durante acceso ni sesión de aprendizaje.
- Ruta: `.route-map-scroll`.
- Reto: `.challenge-scroll`.
- Progreso: `#progress-view`.
- Administración: `.admin-workspace`.
- Ruta: navegación e indicadores no se desplazan. El contenido central queda inactivo al abrir el menú lateral compacto. Administración mantiene su desplazamiento independiente.

## Montar una vista

1. En el espacio central añade una sección oculta con un `data-shell-view` único. Marca el contenedor desplazable con `data-shell-scroll` y dale un nombre accesible si recibe foco.
2. El módulo de la vista renderiza en su sección. Desde el controlador llama a `showShellView(nombre)` para activarla. La función devuelve la sección seleccionada. `showShellMode(modo)` gestiona los cuatro modos estructurales desde `js/ui/shell.js`.
3. Sitúa el scroll entre el progreso y las acciones persistentes con `min-height: 0`. En el reto, los botones de la región inferior pueden usar el atributo `form` para enviar el formulario central.
4. Al navegar, enfoca el encabezado o el primer control pertinente. La guía tiene un punto de montaje reservado como panel superpuesto. Permanece oculto hasta que exista contenido.

## Reglas para parches futuros
1. No añadir un segundo header, sidebar o navegación inferior.
2. La navegación móvil existente es el único punto de entrada a ruta, progreso, estadísticas y cuenta.
3. No añadir bloques fuera del slot asignado.
4. No modificar los breakpoints del shell.
5. No asignar `overflow:auto` a `body`, `main` o `.workspace`.
6. Mantener la barra de acciones del reto dentro de su grid fijo.
7. Mantener la guía en un overlay.
8. No alterar autenticación, permisos, IndexedDB ni sincronización desde un parche visual.

### Temas (parche 006)
La vista `themes` ocupa el workspace existente; el panel contextual presenta la vista previa y, a 860 px o menos, se usa una vista previa integrada. La navegación móvil accede a Temas desde la cuenta. Solo el workspace admite desplazamiento cuando el contenido no cabe. La apariencia se aplica mediante `data-color-mode` y el escenario mediante `data-route-theme` en el elemento raíz. Los tres CSS de `css/themes/` separan apariencia, ruta y vista de selección. La interfaz consume exclusivamente la API de preferencias existente; no modifica la progresión ni el motor de retos.

### Reto y ruta (parche 007)
Los nodos muestran el número del módulo y conservan el estado por color y nombre accesible. Un globo se ancla al nodo dentro del mapa, eligiendo un lado con espacio disponible; se cierra al pulsar fuera, con Escape o al salir el nodo del área visible. No se utiliza el panel de estadísticas para detalles. El reto conserva el encabezado y la acción inferior fija; la guía es una referencia conceptual de todo el reto (no depende de la pregunta ni de su respuesta) y se abre bajo demanda en pantallas estrechas. La retroalimentación explicativa solo aparece tras comprobar.
