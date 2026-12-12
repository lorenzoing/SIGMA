# Incremento 021 · Administración SIGMA

El ancho de administración ahora usa una variable propia, independiente del ancho de la ruta del estudiante. El botón de menú alterna el panel completo y la columna de iconos en escritorio. Bajo 72 rem reutiliza el drawer existente. Encabezado y documento quedan fijos; el área de trabajo y, cuando sea necesario, la navegación tienen scroll vertical independiente. Se conservan las vistas educativas y sus breakpoints.

## Funcionalidades

- Inicio: identidad, roles, permisos efectivos y participantes activos según la RPC existente (hasta 40 en la primera página; no pretende ser un conteo global si hay más).
- Usuarios: filtros, alta, fichas y operaciones autorizadas bajo demanda, paginación.
- Roles y permisos: fichas, permisos agrupados, estados y acciones existentes.
- Banco de preguntas: búsqueda en el catálogo público DEMO; importación de un borrador pedagógico JSON local, revisión de claves, edición de variantes y descarga de una nueva versión de borrador validada estructuralmente. No publica ni escribe en la base. Revisar matemáticamente los cambios antes del piloto. El borrador vive en memoria mientras permanezca en la vista.
- Módulos: niveles y versiones de la demostración; metadatos del piloto aún no publicado.
- Resultados: importación local de CSV individuales de intentos SIGMA, con filtro obligatorio demo/pilot y opcional por participante/módulo, deduplicación por intento/pregunta y resumen por competencia. Los archivos importados no se transmiten ni se conservan al salir de la vista; no se verifican contra Supabase. No se infiere dominio ni impacto. Incluye reintentos; la interpretación de investigación requiere reglas metodológicas. No incorpora todavía los CSV de autonomía.
- Auditoría: registros reales paginados. Configuración: perfil y preferencias personales con el servicio ya existente.

## Contrato y seguridad

Los permisos y las RPC del incremento 020 siguen intactos. Las vistas nuevas requieren sesión administrativa autorizada y permiso global existente de consulta: roles.read para catálogo/módulos, users.read para resultados locales. Las operaciones del backend siguen revalidándose. No se añadieron consultas a datos académicos ajenos, endpoints ficticios, dependencias ni credenciales. La edición centralizada de preguntas y módulos, activación piloto y consulta remota de resultados requieren nuevas migraciones y servicios autorizados.

## Validación

Cinco pruebas nuevas para contratos, CSV y edición de borrador; ejecutar npm test después de aplicar. Comprobación de navegador real pendiente: ancho escritorio/colapsado, apertura de drawer móvil, modos claro y oscuro, alta de cuenta demo y consultas autorizadas. No se requiere ninguna migración remota para este parche.
