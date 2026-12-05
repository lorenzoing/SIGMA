# SIGMA · v0.1.0

Prototipo educativo de matemáticas para educación media. Desarrollo técnico PILG; dirección académica TILG, trabajo de grado UDES.

**Estado: demostración técnica; no habilitado para intervención real.** El código DEMO-01 y el banco de tres preguntas se usan exclusivamente para pruebas. No contiene registros de estudiantes.

## Inicio rápido en Windows

1. Extraer la carpeta SIGMA completa del ZIP, incluyendo `.git` si se desea conservar el historial.
2. En VS Code: Archivo > Abrir carpeta > SIGMA. Abrir una terminal integrada (PowerShell).
3. Comprobar el repositorio con `git status` y `git log --oneline -1`.
4. Si Python está instalado, iniciar `py -m http.server 8000 --bind 127.0.0.1`. Alternativamente, usar la extensión Live Server de VS Code, abrir `index.html` con ella y utilizar siempre la misma URL/puerto.
5. Abrir `http://127.0.0.1:8000` en Chrome o Edge (o la URL de Live Server). No abrir mediante doble clic (`file://`).
6. Introducir `DEMO-01`, completar el reto, volver a la ruta, consultar Mi progreso y exportar CSV.
7. Detener servidor con Ctrl+C.

No se requiere npm install ni conexión a internet para ejecutar la app. Python es solo un servidor estático opcional; Node.js 22+ es opcional para pruebas. En equipos Windows sin Python se puede usar Live Server.

## Estructura

- `index.html`: estructura y pantallas.
- `css/styles.css`: diseño responsive e identidad visual provisional.
- `js/app.js`: controlador de vistas y ciclo del reto.
- `js/core/engine.js`: validación de banco, evaluación y resumen.
- `js/core/storage.js`: IndexedDB, transacciones, separación de modos.
- `js/core/session.js`: validación de códigos (solo demo por ahora).
- `js/core/csv.js`: exportación de respuestas por pregunta.
- `js/ui/dom.js`: helpers de interfaz.
- `data/modules.json`, `data/challenges.json`: contenidos separados de la lógica.
- `tests/`: pruebas automatizadas.
- `docs/`: arquitectura, plan de verificación y reporte para TILG.
- `.vscode/`: configuración y tarea de servidor local.

## Pruebas

`npm test` (Node.js instalado): siete casos unitarios sin dependencias.

Prueba integral opcional, solo para desarrollo: `py -m pip install playwright`, `py -m playwright install chromium`, `py tests/browser_test.py`. Utiliza un navegador temporal y datos de demostración. No requiere las dependencias para usar SIGMA. Consulte `docs/PRUEBAS.md` para pruebas manuales y estado real de verificación.

## Versionamiento

El ZIP incluye un repositorio Git local con un commit inicial y la etiqueta `v0.1.0`. No se creó ni conectó un repositorio remoto. Para continuar:

```powershell
git status
git switch -c feature/etapa-02
# editar archivos y ejecutar pruebas
git add .
git commit -m "feat: preparar etapa 02"
```

Para publicar más adelante, crear un repositorio GitHub propio, configurar su URL con `git remote add origin <URL>` y revisar los archivos versionados antes de subirlos. GitHub Pages puede servir los archivos estáticos desde la raíz de main. No subir CSV, capturas con respuestas, perfiles de navegador ni códigos asociados a identidades. `.gitignore` es una protección auxiliar, no una garantía.

## Límites de la etapa

Acceso local por código, no autenticación segura; cualquier persona con acceso al navegador puede inspeccionar los datos. Las respuestas correctas son visibles en el JSON, por tanto esta versión no es apropiada para evaluación supervisada de alto impacto. IndexedDB se aísla por origen, navegador y perfil: cambiar URL, puerto, equipo o perfil no traslada datos. No usar incógnito, no borrar datos del sitio; exportar después de cada sesión real cuando se habilite el piloto. No existe sincronización. Los intentos incompletos no se guardan en esta etapa; el usuario debe finalizar y guardar. La intervención necesita checkpoint por respuesta y procedimiento de respaldo antes del uso real.
