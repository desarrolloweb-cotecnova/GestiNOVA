-- =============================================================================
-- GestiNOVA — 00006 Monitoreo de Supabase, keepalive y realtime
-- =============================================================================
-- Las funciones de monitoreo solo las usa la Edge Function `supabase-monitor`
-- (con service_role, tras verificar que quien llama es Rector/Admin General).
-- Por eso NO se conceden a `authenticated` ni a `anon`.
-- =============================================================================

-- Tamaño total de la base de datos
CREATE OR REPLACE FUNCTION monitor_get_db_size()
RETURNS json LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT json_build_object(
    'size_bytes', pg_database_size(current_database()),
    'size_pretty', pg_size_pretty(pg_database_size(current_database()))
  );
$$;

-- Top 10 tablas más pesadas
CREATE OR REPLACE FUNCTION monitor_get_table_sizes()
RETURNS json LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT json_agg(t) FROM (
    SELECT
      schemaname, tablename,
      pg_total_relation_size(quote_ident(schemaname)||'.'||quote_ident(tablename)) AS size_bytes,
      pg_size_pretty(pg_total_relation_size(quote_ident(schemaname)||'.'||quote_ident(tablename))) AS size_pretty,
      pg_relation_size(quote_ident(schemaname)||'.'||quote_ident(tablename)) AS data_size_bytes,
      pg_size_pretty(pg_relation_size(quote_ident(schemaname)||'.'||quote_ident(tablename))) AS data_size_pretty
    FROM pg_tables
    WHERE schemaname NOT IN ('pg_catalog','information_schema','pg_toast')
    ORDER BY size_bytes DESC LIMIT 10
  ) t;
$$;

-- Conexiones activas/idle/total
CREATE OR REPLACE FUNCTION monitor_get_active_connections()
RETURNS json LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT json_build_object(
    'active_count', COUNT(*) FILTER (WHERE state = 'active'),
    'idle_count',   COUNT(*) FILTER (WHERE state = 'idle'),
    'total_count',  COUNT(*)
  ) FROM pg_stat_activity WHERE datname = current_database();
$$;

-- Conteo de usuarios en auth.users
CREATE OR REPLACE FUNCTION monitor_get_auth_users_count()
RETURNS json LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT json_build_object(
    'total_users',       COUNT(*),
    'confirmed_users',   COUNT(*) FILTER (WHERE email_confirmed_at IS NOT NULL),
    'unconfirmed_users', COUNT(*) FILTER (WHERE email_confirmed_at IS NULL)
  ) FROM auth.users;
$$;

-- Estadísticas de storage
CREATE OR REPLACE FUNCTION monitor_get_storage_stats()
RETURNS json LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT json_build_object(
    'total_files',       COUNT(*),
    'total_size_bytes',  COALESCE(SUM((metadata->>'size')::bigint), 0),
    'total_size_pretty', pg_size_pretty(COALESCE(SUM((metadata->>'size')::bigint), 0))
  ) FROM storage.objects WHERE bucket_id IS NOT NULL;
$$;

-- Lista de buckets
CREATE OR REPLACE FUNCTION monitor_get_buckets()
RETURNS json LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(json_agg(json_build_object('name', name, 'public', public)), '[]'::json)
  FROM storage.buckets;
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['monitor_get_db_size()','monitor_get_table_sizes()',
    'monitor_get_active_connections()','monitor_get_auth_users_count()',
    'monitor_get_storage_stats()','monitor_get_buckets()'] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- Keepalive: función pública mínima que consultan Vercel Cron (/api/keepalive)
-- y GitHub Actions para que Supabase no pause el proyecto por inactividad.
-- No expone ningún dato.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.keepalive()
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT true;
$$;

REVOKE EXECUTE ON FUNCTION public.keepalive() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.keepalive() TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- Realtime para la campana de notificaciones
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notificaciones;
  END IF;
END $$;
