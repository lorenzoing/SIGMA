# Incremento 022 · Resultados académicos

Administración → Resultados consulta Supabase. El modo es obligatorio y separa demostración y piloto. El código exacto del participante convierte la consulta y los CSV en individuales. Sin código, se incluye toda la cohorte del modo elegido, incluso los participantes sin intentos. La importación de CSV individuales permanece disponible en una sección separada. El reporte vive en memoria y se descarta al salir o cambiar de cuenta.

## Autorización

La migración 01100 añade el ámbito global para `progress.read` y habilita `reports.export` global. El superadministrador recibe el acceso inicial. La migración se detiene si un rol personalizado heredaría acceso global al ampliar el catálogo. El permiso propio de los estudiantes y la RLS de las tablas académicas siguen vigentes.

Cada página de `sigma_report_page` verifica el perfil activo, las credenciales, la sesión real y el permiso global vigente mediante `require_admin`. Cada página de exportación exige ambos permisos y registra el actor, el modo y el conjunto consultado. Una descarga cancelada puede dejar eventos. Una persona autorizada a leer puede copiar manualmente la información visible.

Para delegar, el superadministrador crea un rol personalizado, añade los permisos necesarios en **Roles y permisos** y lo asigna en ámbito Global a la cuenta autorizada. El ámbito global abarca toda la cohorte. Los ámbitos de institución, grupo o vínculos con estudiantes requieren una decisión posterior.

## Filtros y medición

- El universo de participantes se determina por modo y código. Módulo y fecha filtran actividad. El intervalo UTC incluye la fecha final indicada en pantalla. Usa la fecha de finalización para intentos, inicio para sesiones, ocurrencia para eventos y presentación para microinteracciones. El resumen de sesión usa las declaraciones y los eventos que caen dentro de ese intervalo.
- Competencia, dificultad y tipo de intento se aplican a la evidencia matemática. El nivel usa los límites de la versión exacta del reto y se aplica también a las microinteracciones por su nivel asociado. Los ejercicios históricos sin niveles identificables y la transferencia carecen de un nivel inferible. Los filtros matemáticos carecen de equivalencia para sesiones y eventos.
- La finalización de módulos reutiliza la regla de la Ruta SIGMA y excluye la transferencia. Los niveles completados se cuentan en recorridos completos con una publicación trazable. Los checkpoints de recorridos interrumpidos que existen solo en el navegador quedan fuera del reporte.
- Los porcentajes usan respuestas evaluadas como denominador. Los XP corresponden a los aciertos seleccionados, con 10 XP por acierto. El tiempo matemático suma las latencias válidas e indica el número de observaciones. La duración de sesión es el intervalo observado entre inicio y fin. El panel distingue cero de evidencia ausente.
- Las metas, la planificación, la autoevaluación, la reflexión y las opciones de microinteracción son declaraciones. Las marcas temporales, consultas y tipos de evento describen actividad. Una omisión conserva su estado y carece de puntuación. Los indicadores son descriptivos y requieren interpretación investigativa.
- Los intentos históricos y las sesiones sin modo almacenado se clasifican por el modo vigente del perfil académico. Los registros con modo propio exigen que coincida con el del perfil. El historial de intentos carece de una columna de modo inmutable.

## Exportación

La vista usa páginas de hasta 100 registros con cursor estable. Las descargas recorren todas las páginas del conjunto solicitado y deduplican por UUID o por clave de microinteracción. Hay siete archivos con encabezados estables, UTF-8 con BOM y protección frente a fórmulas. En el CSV de competencias, `group` identifica la agregación y el código vacío identifica el consolidado. Usa un solo grupo de agregación para evitar contar la misma respuesta dos veces.

Los CSV excluyen atributos de Auth, nombres y correos del perfil. Las metas y reflexiones conservan el texto declarado, que podría incluir identificadores escritos por el participante. Controla la custodia de los archivos y revisa ese texto antes de compartirlo. La lectura paginada usa varias transacciones y puede observar cambios concurrentes. Para un corte reproducible, coordina el fin de la captura y fija el intervalo antes de exportar.

## Activación posterior

1. Confirma que la instancia tenga aplicadas las migraciones hasta 01000. Si existen roles personalizados, comprueba si tienen `progress.read` con capacidad global. Ante un bloqueo de 01100, revisa la delegación existente con el responsable antes de reintentar.
2. En el SQL Editor de Supabase, abre una consulta nueva, pega el archivo completo `supabase/migrations/20261212001100_academic_reports.sql` y ejecútalo como una sola transacción.
3. Sirve la versión local con el mecanismo estático habitual, vuelve a iniciar sesión como superadministrador y abre Resultados. Consulta Demostración con y sin código, verifica el resumen y descarga los siete CSV. Comprueba en Auditoría los eventos `reports.export`. Consulta Piloto por separado.
4. Verifica con una cuenta de prueba que el permiso propio no habilite el panel global. Con una cuenta autorizada para pruebas, comprueba lectura delegada, rechazo de exportación sin permiso y rechazo de nuevas consultas tras revocar el rol.
5. Si es necesario suspender el acceso en el servidor, ejecuta `revoke execute on function public.sigma_report_page(text,text,text,text,timestamptz,timestamptz,text,integer,boolean) from authenticated;`. La auditoría, las tablas académicas y los permisos propios se conservan.

## Validación local

`npm test` verifica cálculo descriptivo, deduplicación, paginación, cancelación y CSV. `supabase/tests/academic_reports.sql` requiere una base desechable con los fixtures del repositorio y las migraciones hasta 01100. Comprueba AAL1, ámbito propio, denegación anónima, delegación, revocación, aislamiento de modos y auditoría. Las pruebas SQL se ejecutaron en PostgreSQL 17.5 mediante PGlite. Queda pendiente la comprobación del panel contra Supabase.
