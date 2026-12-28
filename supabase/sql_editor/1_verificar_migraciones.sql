-- GestiNOVA · ¿Qué migraciones ya están en Supabase? SOLO LECTURA: no cambia nada.
-- Pegar en Supabase → SQL Editor → Run. Una fila por migración.
WITH f AS (
  SELECT p.proname AS nombre, pg_get_functiondef(p.oid) AS def
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f'
), revisar(migracion, que_incluye, aplicada) AS (
  VALUES
  ('00001', 'Perfiles y procesos', to_regclass('public.procesos') IS NOT NULL AND to_regclass('public.perfiles_detalle') IS NOT NULL),
  ('00002', 'Planes de acción', to_regclass('public.tareas_planeacion') IS NOT NULL AND EXISTS (SELECT 1 FROM f WHERE nombre = 'puede_gestionar_tareas')),
  ('00003', 'Seguimiento', to_regclass('public.seguimiento_tareas') IS NOT NULL),
  ('00004', 'Cálculos y reportes', EXISTS (SELECT 1 FROM f WHERE nombre = 'get_proceso_ejecucion_reporte')),
  ('00005', 'Notificaciones y alertas', to_regclass('public.notificaciones') IS NOT NULL AND EXISTS (SELECT 1 FROM f WHERE nombre = 'generar_alertas_vencimiento')),
  ('00006', 'Monitoreo y keepalive', EXISTS (SELECT 1 FROM f WHERE nombre = 'keepalive') AND EXISTS (SELECT 1 FROM f WHERE nombre = 'monitor_get_db_size')),
  ('00007', 'Primer administrador', EXISTS (SELECT 1 FROM f WHERE nombre = 'handle_new_user' AND def LIKE '%desarrolloweb@cotecnova.edu.co%')),
  ('00008', 'Cuenta gestinova como Admin', EXISTS (SELECT 1 FROM f WHERE nombre = 'handle_new_user' AND def LIKE '%gestinova@cotecnova.edu.co%')),
  ('00009', 'Cierre de sesiones y responsables', EXISTS (SELECT 1 FROM f WHERE nombre = 'admin_revoke_user_sessions') AND EXISTS (SELECT 1 FROM f WHERE nombre = 'quitar_responsable_eliminado')),
  ('00010', 'Permisos de las tablas', coalesce(has_table_privilege('authenticated', to_regclass('public.perfiles_detalle'), 'SELECT'), false)),
  ('00011', 'Planes operativos', to_regclass('public.avances_operativos') IS NOT NULL
     AND EXISTS (SELECT 1 FROM f WHERE nombre = 'get_resumen_planes_operativos')
     AND coalesce(has_table_privilege('authenticated', to_regclass('public.avances_operativos'), 'INSERT'), false)),
  ('00012', 'Proyectado por meses', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tareas_planeacion' AND column_name = 'meses')
     AND EXISTS (SELECT 1 FROM f WHERE nombre = 'calcular_proyectado_actividad' AND def LIKE '%esperado_tarea_operativa%')),
  ('00013', 'Actividades por plan operativo', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'actividades_planeacion' AND column_name = 'plan_operativo_id')
     AND EXISTS (SELECT 1 FROM f WHERE nombre = 'vincular_plan_operativo')
     AND EXISTS (SELECT 1 FROM f WHERE nombre = 'calcular_ejecucion_actividad' AND def LIKE '%calcular_plan_operativo%')
     AND EXISTS (SELECT 1 FROM f WHERE nombre = 'calcular_proyectado_actividad' AND def LIKE '%calcular_plan_operativo%')),
  ('00014', 'Evaluación de desempeño', to_regclass('public.evaluaciones_desempeno') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'perfiles_detalle' AND column_name = 'gestiona_desempeno')
     AND EXISTS (SELECT 1 FROM f WHERE nombre = 'accion_acta_desempeno')
     AND coalesce(has_table_privilege('authenticated', to_regclass('public.evaluaciones_desempeno'), 'SELECT'), false)),
  ('00015', 'Indicadores', to_regclass('public.cierres_indicadores') IS NOT NULL
     AND EXISTS (SELECT 1 FROM f WHERE nombre = 'importar_indicadores')
     AND coalesce(has_table_privilege('authenticated', to_regclass('public.mediciones_indicador'), 'INSERT'), false))
)
SELECT migracion, que_incluye, CASE WHEN aplicada THEN 'APLICADA' ELSE 'PENDIENTE' END AS estado
FROM revisar
UNION ALL
SELECT 'pg_cron', 'Extensión para la alerta diaria',
       CASE WHEN EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN 'ACTIVA' ELSE 'INACTIVA' END
ORDER BY 1;
