# SIGMA · v0.3.0

Prototipo educativo de matemáticas para educación media. Desarrollo técnico PILG; dirección académica TILG, trabajo de grado UDES.

**Estado: demostración técnica; no habilitado para intervención real.** El código DEMO-01 y el banco de tres preguntas se usan exclusivamente para pruebas. No contiene registros de estudiantes.

El investigador confirmó el panel administrativo, MFA, la gestión de usuarios y roles y el acceso estudiantil. La prueba concurrente en Docker Desktop con PostgreSQL 17.12 confirmó que las operaciones simultáneas preservan al último superadministrador efectivo. [Reporte para TILG](docs/REPORTE_TILG.md)

## Inicio rápido en Windows

1. Extraer la carpeta SIGMA completa del ZIP, incluyendo `.git` si se desea conservar el historial.
2. En VS Code: Archivo > Abrir carpeta > SIGMA. Abrir una terminal integrada (PowerShell).
3. Comprobar el repositorio con `git status` y `git log --oneline -1`.
4. Si Python está instalado, iniciar `py -m http.server 8000 --bind 127.0.0.1`. Alternativamente, usar la extensión Live Server de VS Code, abrir `index.html` con ella y utilizar siempre la misma URL/puerto.
5. Abrir `http://127.0.0.1:8000` en Chrome o Edge (o la URL de Live Server). No abrir mediante doble clic (`file://`).
6. En un entorno con el backend de v0.3.0 habilitado, introducir el código individual y la contraseña en sus campos. Con DEMO-01 se puede completar el reto, consultar Mi progreso y exportar CSV.
7. Detener servidor con Ctrl+C.

La app se sirve como archivos estáticos y requiere conexión a internet para cargar el cliente y verificar la sesión con Supabase. Python es un servidor estático opcional y Node.js 22.15+ permite ejecutar las pruebas. En equipos Windows sin Python se puede usar Live Server.

## Estructura

- `index.html`: estructura y pantallas.
- `css/styles.css`: diseño responsive e identidad visual provisional.
- `js/app.js`: controlador de vistas y ciclo del reto.
- `js/core/engine.js`: validación de banco, evaluación y resumen.
- `js/core/storage.js`: IndexedDB, transacciones y separación por modo y cuenta.
- `js/core/sync.js`: envío con UUID, recuperación desde Supabase y reintentos.
- `js/core/identity.js`: acceso individual, verificación del perfil general y llamadas administrativas.
- `js/ui/admin.js` y `css/admin.css`: navegación de cuenta, segundo factor y panel administrativo.
- `js/core/supabase-client.js`, `js/core/supabase-config.js`: cliente web y configuración pública.
- `js/core/csv.js`: exportación de respuestas por pregunta.
- `js/ui/dom.js`: helpers de interfaz.
- `data/modules.json`, `data/challenges.json`: contenidos separados de la lógica.
- `tests/`: pruebas automatizadas.
- `docs/`: arquitectura, plan de verificación y reporte para TILG.
- `.vscode/`: configuración y tarea de servidor local.

## Pruebas

`npm test` ejecuta 42 casos automatizados de identidad, acceso, almacenamiento, sincronización, cliente Supabase y motor del reto, sin instalar dependencias.

El [registro de pruebas](docs/PRUEBAS.md) documenta la prueba opcional de navegador, las verificaciones históricas del investigador y el estado de validación del incremento administrativo.

## Publicación en GitHub Pages

La etiqueta `v0.2.0` identifica la versión publicada. En **Settings → Pages**, la fuente prevista es **Deploy from a branch**, rama `main` y carpeta `/(root)`. El sitio se sirve como archivos estáticos con rutas relativas y `.nojekyll`. Antes de publicar v0.3.0, sigue el [procedimiento de administración y despliegue](docs/administracion-v0.3.0.md).

El navegador carga `@supabase/supabase-js` 2.119.2 desde jsDelivr. `js/core/supabase-config.js` contiene la URL del proyecto y su clave publicable. Las contraseñas se gestionan en Supabase. Las exportaciones, perfiles de navegador, claves privadas y datos de estudiantes quedan fuera del repositorio público.

## Límites de la etapa

El banco habilitado se destina a demostración y práctica autónoma. Supabase es la fuente principal de resultados. IndexedDB conserva el respaldo y los envíos pendientes por origen, navegador y cuenta. Una sesión ya abierta permite terminar el reto al perder la conexión. El envío se reanuda cuando SIGMA está abierto con la misma cuenta y se recupera la conexión. Los intentos anteriores de `sigma-demo-v1` quedan en su base original. Los intentos incompletos se descartan. Las respuestas correctas son visibles en el JSON.
