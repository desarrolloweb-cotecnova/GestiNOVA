-- =============================================================================
-- 00010 · Permisos explícitos sobre tablas y vistas
-- =============================================================================
-- Problema: al entrar salía "permission denied for view perfiles_detalle"
-- (42501). Las migraciones anteriores daban por hecho que Supabase concede por
-- defecto acceso a las tablas de `public`; los proyectos nuevos ya no lo hacen,
-- así que ningún usuario podía leer ni escribir nada.
-- Decisión: conceder aquí, tabla por tabla, solo las operaciones que tienen una
-- política RLS. El GRANT abre la puerta de la tabla; QUÉ filas ve o cambia cada
-- persona lo siguen decidiendo las políticas (perfil activo + doble factor).
-- `anon` (sin sesión) no recibe nada: solo conserva la función keepalive().
-- Se parte de REVOKE para que los proyectos viejos y nuevos queden iguales.
-- Idempotente. Ejecutar con: npx supabase db push --remote

REVOKE ALL ON
  public.procesos, public.profiles, public.perfiles_detalle,
  public.periodos_planeacion, public.proyectos_planeacion, public.estrategias_planeacion,
  public.actividades_planeacion, public.tareas_planeacion, public.seguimiento_tareas,
  public.notificaciones
FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.procesos,
  public.periodos_planeacion, public.proyectos_planeacion, public.estrategias_planeacion,
  public.actividades_planeacion, public.tareas_planeacion, public.seguimiento_tareas
TO authenticated;

-- Los perfiles los crea el trigger de alta y los borra la función delete-user
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
-- Vista con security_invoker: además exige permiso sobre profiles y procesos
GRANT SELECT ON public.perfiles_detalle TO authenticated;
-- Las notificaciones solo las crean funciones del servidor
GRANT SELECT, UPDATE, DELETE ON public.notificaciones TO authenticated;

-- Edge Functions (la clave service_role nunca sale del servidor)
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.procesos, public.profiles,
  public.periodos_planeacion, public.proyectos_planeacion, public.estrategias_planeacion,
  public.actividades_planeacion, public.tareas_planeacion, public.seguimiento_tareas,
  public.notificaciones
TO service_role;
GRANT SELECT ON public.perfiles_detalle TO service_role;
