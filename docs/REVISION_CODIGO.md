# Revisión del código original (Medo.dev) y correcciones en GestiNOVA

Se revisó el aplicativo `app-94fhyzwii2o1` (Talento Humano + Financiera +
Desarrollo Institucional + Configuración). GestiNOVA conserva solo Desarrollo
Institucional. Abajo, cada hallazgo y qué se hizo.

## Seguridad (críticos)

| # | Hallazgo en el original | Corrección en GestiNOVA |
| --- | --- | --- |
| 1 | `reset_user_password` era `SECURITY DEFINER` **sin verificar quién llama** y ejecutable por cualquiera (incluso sin sesión): permitía cambiar la contraseña de cualquier usuario, también la del Rector. | No existe: el acceso es solo con Google + TOTP. El restablecimiento de 2FA va por la Edge Function `reset-user-mfa`, que exige Rector/Admin General activo con AAL2. |
| 2 | Políticas "Users can update/delete … no bloqueadas" en proyectos, estrategias y actividades sin rol ni `TO authenticated`: al ser permisivas anulaban la regla "solo Admin DI", y cualquiera (incluso `anon`) podía editar o borrar planes no bloqueados. | Políticas nuevas: escribir exige rol planeador; los elementos bloqueados solo los tocan Rector/Admin General. |
| 3 | `tareas_planeacion`: cualquier usuario autenticado podía crear, editar o borrar cualquier tarea (`USING (true)`). | Solo planeadores o el Líder del proceso dueño del plan. |
| 4 | `seguimiento_tareas`: cualquiera podía editar/borrar avances ajenos y ponerse la "revisión de dirección". | Solo responsables de la tarea, planeadores o el líder; `revision_direccion` y `bloqueado` reservados a Rector/Admin General (trigger). |
| 5 | Funciones de cálculo y reportes `SECURITY DEFINER` ejecutables por `anon`. | `SECURITY INVOKER` + `REVOKE` a `anon`: respetan RLS. |
| 6 | El doble factor solo se exigía en el navegador. | Todas las políticas usan `usuario_activo()`, que exige sesión **AAL2** en la base de datos. |
| 7 | El usuario podía cambiar campos sensibles de su perfil vía API. | Trigger `proteger_campos_perfil`: rol, estado, proceso y correo solo los cambia Rector/Admin General. |
| 8 | El monitoreo de Supabase lo podía consultar cualquier usuario activo. | `supabase-monitor` exige Rector/Admin General; las RPC solo las ejecuta `service_role`. |

## Errores funcionales

| # | Hallazgo | Corrección |
| --- | --- | --- |
| 9 | El mes del avance se calculaba con `new Date('AAAA-MM-DD')`: en Colombia (UTC-5) un avance del **día 1** quedaba en el mes anterior, y uno del 1 de enero en **diciembre del año anterior** (Seguimiento). Alteraba la ejecución mensual. | La base de datos deriva `mes` y `año` de `fecha_avance` (trigger) y el navegador usa `periodoDeFecha()` sin `Date`. Mismo arreglo en el Gantt. |
| 10 | `PlaneacionPage` y `SeguimientoPage` hacían `return` antes de declarar todos sus hooks: React fallaba ("Rendered more hooks…") al cargar el perfil. | La validación de acceso va después de todos los hooks. |
| 11 | El periodo de planeación se creaba siempre con el proceso **del usuario**: el Admin DI o el Rector no podían crear planes de otros procesos. | El diálogo pide el proceso; un plan por proceso y año (`UNIQUE`). |
| 12 | La ejecución de tareas en Planes de Acción usaba el **año actual** del navegador: un plan 2027 consultado en 2026 mostraba 0 %. | Se usa el año del periodo. |
| 13 | El registro de avances enviaba `alertas: null` y no validaba que el acumulado no pasara de 100 %. | `alertas` por defecto "Ninguna"; validación de 100 % en la interfaz y tope en el cálculo. |
| 14 | `uploadSoporteAvance` subía a un bucket `documentos` inexistente. | Eliminado (el soporte es un enlace). |
| 15 | `get_proyecto_ejecucion_reporte` consultaba una tabla `procesos` que no existía. | Reescrito sobre la nueva tabla `procesos`. |
| 16 | La fecha "hoy" en Seguimiento usaba `toISOString()` (UTC): después de las 7 p. m. proponía el día siguiente. | `getTodayInColombia()`. |
| 17 | Estilos de impresión con selectores inválidos (`:hidden`, `:block`, `:grid-cols-5`). | No se trasladaron (CSS del sistema de diseño NOVA). |
| 18 | Ejes, macroprocesos y procesos escritos a mano en dos pantallas distintas; el Mapa de Procesos los deducía de los perfiles. | Tabla `procesos` editable en Configuración → Estructura organizacional. |
| 19 | Mapa de Procesos solo visible para Admin DI (ni el Rector lo veía). | Visible para todos los usuarios activos. |
| 20 | Consultas N+1 (un perfil por tarea). | Responsables en una sola consulta. |

## Deuda técnica eliminada

- Dependencias de Medo (`miaoda-*`), logos alojados en su CDN y scripts de build deshabilitados.
- 62 migraciones no reproducibles (números duplicados, `execute_sql`, correcciones de datos de personas concretas) → 6 migraciones consolidadas y probadas (`supabase/tests`).
- 9 tablas huérfanas (`planeacion_vigencia`, `planeacion_*`, `seguimiento_alertas/avances/mediciones/revisiones`).
- Archivos con datos internos en el repositorio (Excel de caja menor, JSON, scripts Python) y más de 25 notas `.md` de Medo.
- Paquete único de 2,3 MB → carga por ruta (code-splitting).

## Pendiente / a validar con datos reales

- Logos oficiales de GestiNOVA (los actuales son provisionales).
- Las pantallas heredadas (Planes, Tareas, Seguimiento, Reportes) conservan su
  diseño interno; se ajustaron permisos, fechas y errores, no se rediseñaron.
- Probar el flujo completo con el Supabase real (Google + TOTP) tras la puesta en marcha.
