-- =============================================================================
-- GestiNOVA — 00005 Notificaciones dentro de la aplicación
-- =============================================================================
-- Solo notificaciones en la app (sin correo). Las generan triggers del servidor:
--   - Tarea asignada a un responsable (al crearla o al añadirlo).
--   - Revisión de dirección registrada en un avance (al autor del avance).
--   - Cuenta activada por el administrador.
--   - Tareas a 7 días de vencer sin completar (tarea diaria con pg_cron).
-- =============================================================================

CREATE TABLE public.notificaciones (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  tipo       text NOT NULL,
  titulo     text NOT NULL,
  mensaje    text NOT NULL,
  link       text,
  leida      boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX notificaciones_user_idx ON public.notificaciones (user_id, leida, created_at DESC);

ALTER TABLE public.notificaciones ENABLE ROW LEVEL SECURITY;

-- Cada usuario ve, marca como leídas y borra solo las suyas. No hay política de
-- INSERT: solo las crean las funciones del servidor.
CREATE POLICY notificaciones_select ON public.notificaciones
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY notificaciones_update ON public.notificaciones
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY notificaciones_delete ON public.notificaciones
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- Tarea asignada
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.notificar_tarea_asignada()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  nuevos uuid[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    nuevos := NEW.responsables_ids;
  ELSE
    nuevos := ARRAY(
      SELECT unnest(NEW.responsables_ids)
      EXCEPT SELECT unnest(OLD.responsables_ids)
    );
  END IF;

  INSERT INTO public.notificaciones (user_id, tipo, titulo, mensaje, link)
  SELECT r, 'tarea_asignada', 'Nueva tarea asignada',
         format('Se te asignó la tarea "%s" (del %s al %s).',
                left(NEW.descripcion, 140),
                to_char(NEW.fecha_inicio, 'DD/MM/YYYY'),
                to_char(NEW.fecha_fin, 'DD/MM/YYYY')),
         '/panel/tareas'
  FROM unnest(nuevos) AS r
  WHERE r IS DISTINCT FROM auth.uid();

  RETURN NEW;
END;
$$;

CREATE TRIGGER tareas_notificar_asignacion
  AFTER INSERT OR UPDATE OF responsables_ids ON public.tareas_planeacion
  FOR EACH ROW EXECUTE FUNCTION public.notificar_tarea_asignada();

-- -----------------------------------------------------------------------------
-- Revisión de dirección
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.notificar_revision_direccion()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tarea text;
BEGIN
  IF NEW.revision_direccion IS NOT DISTINCT FROM OLD.revision_direccion
     OR NEW.created_by IS NULL OR NEW.created_by = auth.uid() THEN
    RETURN NEW;
  END IF;

  SELECT descripcion INTO v_tarea FROM public.tareas_planeacion WHERE id = NEW.tarea_id;

  INSERT INTO public.notificaciones (user_id, tipo, titulo, mensaje, link)
  VALUES (
    NEW.created_by, 'revision_direccion', 'Revisión de dirección',
    format('Tu avance del %s en "%s" fue revisado: %s',
           to_char(NEW.fecha_avance, 'DD/MM/YYYY'), left(coalesce(v_tarea, ''), 120),
           left(NEW.revision_direccion, 200)),
    '/panel/tareas'
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER seguimiento_notificar_revision
  AFTER UPDATE OF revision_direccion ON public.seguimiento_tareas
  FOR EACH ROW EXECUTE FUNCTION public.notificar_revision_direccion();

-- -----------------------------------------------------------------------------
-- Cuenta activada
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.notificar_cuenta_activada()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.activo AND NOT OLD.activo THEN
    INSERT INTO public.notificaciones (user_id, tipo, titulo, mensaje, link)
    VALUES (NEW.id, 'cuenta_activada', 'Bienvenido a GestiNOVA',
            'Tu cuenta fue activada. Ya puedes consultar los planes de acción y registrar tus avances.',
            '/panel');
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_notificar_activacion
  AFTER UPDATE OF activo ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.notificar_cuenta_activada();

-- -----------------------------------------------------------------------------
-- Tareas por vencer (se ejecuta a diario)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.generar_alertas_vencimiento()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  hoy date := (now() AT TIME ZONE 'America/Bogota')::date;
  n integer;
BEGIN
  INSERT INTO public.notificaciones (user_id, tipo, titulo, mensaje, link)
  SELECT r, 'tarea_por_vencer', 'Tarea próxima a vencer',
         format('La tarea "%s" vence el %s y lleva %s%% de ejecución.',
                left(t.descripcion, 140), to_char(t.fecha_fin, 'DD/MM/YYYY'),
                (SELECT LEAST(100, coalesce(sum(s.medicion_avance), 0))
                   FROM public.seguimiento_tareas s
                  WHERE s.tarea_id = t.id AND s.año = extract(year FROM t.fecha_fin))),
         '/panel/tareas'
  FROM public.tareas_planeacion t
  CROSS JOIN LATERAL unnest(t.responsables_ids) AS r
  WHERE t.fecha_fin BETWEEN hoy AND hoy + 7
    AND (SELECT coalesce(sum(s.medicion_avance), 0)
           FROM public.seguimiento_tareas s
          WHERE s.tarea_id = t.id AND s.año = extract(year FROM t.fecha_fin)) < 100
    -- una sola alerta por tarea y responsable
    AND NOT EXISTS (
      SELECT 1 FROM public.notificaciones n
      WHERE n.user_id = r AND n.tipo = 'tarea_por_vencer'
        AND n.mensaje LIKE format('La tarea "%s" vence el %s%%', left(t.descripcion, 140), to_char(t.fecha_fin, 'DD/MM/YYYY'))
    );
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.notificar_tarea_asignada(), public.notificar_revision_direccion(),
  public.notificar_cuenta_activada(), public.generar_alertas_vencimiento()
  FROM PUBLIC, anon, authenticated;

-- Programación diaria (6:15 a. m. hora Colombia = 11:15 UTC) si pg_cron existe.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'gestinova-alertas-vencimiento';
    PERFORM cron.schedule('gestinova-alertas-vencimiento', '15 11 * * *',
                          'SELECT public.generar_alertas_vencimiento();');
  ELSE
    RAISE NOTICE 'pg_cron no disponible: las alertas de vencimiento no se programaron.';
  END IF;
END $$;
