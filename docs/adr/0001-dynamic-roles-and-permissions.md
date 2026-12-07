# ADR 0001 · Roles y permisos dinámicos

**Estado de la decisión** · Aprobada para SIGMA v0.3.0  
**Estado de implementación** · Identidad y lectura propia preparadas y verificadas localmente en el Paso 44

## Contexto

SIGMA v0.2.0 usa Supabase Auth, RLS e IndexedDB. El acceso de demostración verifica el perfil activo de una cuenta. El piloto requiere distinguir quién puede operar sobre los datos de cada estudiante, grupo e institución y conservar la integridad de la evidencia de investigación.

## Decisión

### Identidad, acceso y administración

- Una cuenta puede tener múltiples roles. Los roles iniciales serán superadministrador, docente, tutor, estudiante e investigador. El rol tutor comprende padres de familia, acudientes y acompañantes educativos.
- Combinar RBAC dinámico con control contextual por estudiante, grupo e institución. Las decisiones de autorización deberán evaluar el permiso de la operación y el contexto correspondiente del lado servidor. Los nombres de rol servirán como etiquetas y sus comprobaciones aisladas serán insuficientes para autorizar.
- El administrador autorizado podrá crear, editar, clonar, desactivar y archivar roles, y asignar permisos dinámicamente desde la interfaz administrativa. El catálogo corresponderá a operaciones implementadas y protegidas. Las acciones administrativas serán auditables y la eliminación o desactivación del último superadministrador activo quedará impedida.
- La creación administrativa de usuarios se realizará mediante operaciones seguras del lado servidor. Las relaciones entre tutores y estudiantes serán de varios a varios, requerirán autorización y serán revocables.

### Evidencia, versionado y evolución

- Los intentos originales de investigación serán inmutables mediante las operaciones ordinarias. Las correcciones e invalidaciones se justificarán y registrarán por separado, vinculadas al intento original.
- Las preguntas y retos publicados conservarán sus versiones. Cada intento conservará la referencia a la versión que se aplicó.
- La arquitectura admitirá múltiples instituciones, grupos y áreas de conocimiento. La implementación será incremental y priorizará el piloto de cinco estudiantes.

## Riesgos y validaciones pendientes

- Revisar las políticas RLS actuales antes de ampliar la visibilidad de los datos de estudiantes a otros roles.
- Validar la seguridad entre cuentas diferentes, incluidos los límites de grupo e institución y la revocación del acceso de un tutor.
- La evaluación actual del frontend se destina a práctica autónoma. Una evaluación controlada resistente a manipulaciones requiere validación y controles adicionales.
- La administración de usuarios, roles y permisos, la protección del último superadministrador efectivo y la auditoría operativa de los flujos administrativos quedan pendientes.

## Primer incremento

La migración `supabase/migrations/20261206000100_create_authorization_catalog.sql` define un esquema privado con catálogos de roles y permisos y sus asignaciones. Incluye los cinco roles iniciales y deja vacíos el catálogo de permisos y las asignaciones. Una asignación registra pertenencia a un rol. La autorización efectiva por operación, recurso y contexto se incorporará del lado servidor antes de exponer el catálogo a cualquier flujo de la aplicación.

La preparación se limita al repositorio. La migración solo agrega objetos del esquema `sigma_authz`, usa `auth.users` como referencia y conserva las tablas y políticas actuales de estudiantes e intentos. Las pruebas SQL del catálogo se ejecutan de forma transaccional con cuentas sintéticas en una base local desechable.

## Segundo incremento · Paso 44

El perfil general conserva el UUID de Auth y `students` sigue siendo la extensión académica. Se eligió el relleno mediante igualdad de UUID y validación del código existente. Una discrepancia detiene la transacción y queda para conciliación revisada. El catálogo previo se amplía conservando los UUID de sus roles. Las asignaciones `own` y `global` se distinguen mediante un ámbito explícito. Las relaciones con estudiantes, grupos, instituciones y proyectos requerirán claves foráneas tipadas al implementarse.

La única operación habilitada por el catálogo es `profiles.read` sobre el perfil general propio. El evaluador consulta vigencia y revocación en PostgreSQL y une el permiso al ámbito de la misma asignación. El Paso 39 conserva su propia autorización sobre intentos y sesiones. El [registro del Paso 44](../identidad-paso-44.md) documenta alcance, verificación y reconciliación de migraciones.

## Tercer incremento · Administración

Las migraciones 00400 y 00500, preparadas localmente, habilitan operaciones administrativas con permisos globales y segundo factor verificado. El catálogo permanece privado. Las operaciones académicas sobre intentos exigen permisos propios además de las políticas de propiedad del Paso 39. Las escrituras administrativas se serializan y reevalúan los permisos y la existencia de un superadministrador efectivo antes de confirmar. El aprovisionamiento y el restablecimiento en Auth usan una solicitud registrada y un marcador para recuperar confirmaciones parciales. Los ámbitos de tutoría, grupo, institución e investigación quedan pendientes. Consulta la [guía de administración](../administracion-v0.3.0.md) para el procedimiento de despliegue y verificación.
