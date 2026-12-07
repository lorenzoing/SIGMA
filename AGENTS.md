# SIGMA · Instrucciones del repositorio

SIGMA es una aplicación educativa del trabajo de grado UDES. Consulta `README.md`, `docs/ARQUITECTURA.md` y `docs/PRUEBAS.md` para comprobar el estado actual. Los ADR en `docs/adr/` registran decisiones y su estado de implementación.

## Arquitectura

- Mantén HTML, CSS y JavaScript modular compatibles con GitHub Pages. Usa rutas relativas y conserva la ejecución estática sin compilación obligatoria.
- Separa interfaz, dominio, servicios y persistencia. Mantén responsabilidades cohesionadas, contratos explícitos y dependencias acotadas.
- Supabase es la fuente principal e IndexedDB es el respaldo local por cuenta. Conserva la identidad de los intentos y la recuperación ante interrupciones. Diseña migraciones incrementales compatibles con los registros existentes.

## Calidad

- Prefiere funciones pequeñas, nombres descriptivos y contratos claros. Aplica SOLID, DRY, KISS y YAGNI cuando reduzcan complejidad o riesgo. Retira código muerto y evita duplicaciones y abstracciones prematuras.
- Usa JavaScript moderno compatible con los navegadores objetivo. Emplea JSDoc y validación de tipos cuando aclaren contratos, especialmente en fronteras entre módulos. Justifica cualquier framework o dependencia y mide antes de optimizar.

## Seguridad y datos

- Aplica mínimo privilegio y denegación por defecto. Valida autorización en Supabase o en otro servicio del lado servidor, con RLS para las filas. Trata roles, permisos e identificadores procedentes del cliente como datos no confiables.
- Valida entradas y salidas según sus límites. Usa consultas parametrizadas y APIs seguras de DOM para prevenir inyección SQL y XSS. Comprueba pertenencia al recurso para prevenir IDOR y escalamiento de privilegios.
- Mantén las credenciales privadas fuera del navegador, el repositorio, los registros y las pruebas. Minimiza la exposición de datos de menores y conserva la separación entre demostración e investigación.

## Pruebas y flujo de trabajo

- Inspecciona el código, las instrucciones locales, la documentación y el estado de Git antes de modificar. Trabaja en cambios pequeños y verificables y usa las skills pertinentes de `.agents/skills/`.
- Ejecuta `npm test` para detectar regresiones. Añade pruebas unitarias, de integración o de navegador según el cambio. En flujos críticos, aplica TDD cuando sea viable e incluye casos negativos de seguridad con datos sintéticos.
- Distingue las pruebas ejecutadas, los resultados informados por terceros y las verificaciones pendientes. Registra limitaciones del entorno, riesgos, errores relevantes y decisiones.
- Actualiza la documentación si cambia el comportamiento y usa un ADR para decisiones arquitectónicas importantes.
- Requiere autorización expresa para commits, push, despliegues, migraciones remotas y el inicio de otra etapa. Una decisión aprobada en un ADR orienta el diseño y requiere autorización para implementarse.
