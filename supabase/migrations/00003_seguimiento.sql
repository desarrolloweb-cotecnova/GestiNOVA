-- =============================================================================
-- GestiNOVA — 00003 Seguimiento mensual de tareas (avances)
-- =============================================================================

CREATE TABLE public.seguimiento_tareas (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tarea_id           uuid NOT NULL REFERENCES public.tareas_planeacion(id) ON DELETE CASCADE,
  mes                integer NOT NULL CHECK (mes BETWEEN 1 AND 12),
  año                integer NOT NULL CHECK (año BETWEEN 2020 AND 2100),
  fecha_avance       date NOT NULL,
  descripcion_avance text NOT NULL,
  medicion_avance    numeric(5,2) NOT NULL CHECK (medicion_avance BETWEEN 0 AND 100),
  soporte_avance     text,
  alertas            text NOT NULL DEFAULT 'Ninguna',
  revision_direccion text NOT NULL DEFAULT 'Pendiente revisión',
  bloqueado          boolean NOT NULL DEFAULT false,
  created_by         uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

COMMENT ON COLUMN public.seguimiento_tareas.soporte_avance IS 'URL del soporte/evidencia del avance (enlace externo).';

CREATE INDEX seguimiento_tarea_idx ON public.seguimiento_tareas (tarea_id, año, mes);

CREATE TRIGGER seguimiento_updated_at
  BEFORE UPDATE ON public.seguimiento_tareas
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Mes y año SIEMPRE derivados de la fecha del avance, en el servidor.
-- Corrige el error del sistema anterior: el navegador calculaba el mes con
-- `new Date('AAAA-MM-DD')`, que en Colombia (UTC-5) convierte el día 1 en el
-- último día del mes anterior (y el 1 de enero en diciembre del año anterior).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.seguimiento_derivar_periodo()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.mes := extract(month FROM NEW.fecha_avance)::integer;
  NEW.año := extract(year FROM NEW.fecha_avance)::integer;
  RETURN NEW;
END;
$$;

CREATE TRIGGER seguimiento_derivar_periodo
  BEFORE INSERT OR UPDATE OF fecha_avance ON public.seguimiento_tareas
  FOR EACH ROW EXECUTE FUNCTION public.seguimiento_derivar_periodo();

-- -----------------------------------------------------------------------------
-- ¿Puede el usuario registrar avances en esta tarea?
--   - Responsable de la tarea
--   - Planeadores (Rector, Admin General, Admin DI)
--   - Líder del proceso dueño del plan
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.puede_registrar_avance(p_tarea_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.usuario_activo() AND (
    EXISTS (
      SELECT 1 FROM public.tareas_planeacion t
      WHERE t.id = p_tarea_id
        AND (auth.uid() = ANY (t.responsables_ids) OR public.puede_gestionar_tareas(t.actividad_id))
    )
  );
$$;

-- -----------------------------------------------------------------------------
-- Campos reservados a Rector / Admin General:
--   - revision_direccion (la revisión de dirección)
--   - bloqueado
-- Además, una tarea bloqueada no admite avances nuevos salvo de ellos.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.seguimiento_proteger_campos()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR public.es_acceso_total() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.revision_direccion := 'Pendiente revisión';
    NEW.bloqueado := false;
    NEW.created_by := auth.uid();
    IF EXISTS (SELECT 1 FROM public.tareas_planeacion WHERE id = NEW.tarea_id AND bloqueada) THEN
      RAISE EXCEPTION 'La tarea está bloqueada; no se pueden registrar avances';
    END IF;
  ELSE
    IF NEW.revision_direccion IS DISTINCT FROM OLD.revision_direccion THEN
      RAISE EXCEPTION 'Solo el Rector o el Admin General registran la revisión de dirección';
    END IF;
    IF NEW.bloqueado IS DISTINCT FROM OLD.bloqueado THEN
      RAISE EXCEPTION 'Solo el Rector o el Admin General pueden bloquear o desbloquear avances';
    END IF;
    IF NEW.tarea_id IS DISTINCT FROM OLD.tarea_id OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
      RAISE EXCEPTION 'No se puede cambiar la tarea ni el autor de un avance';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER seguimiento_proteger_campos
  BEFORE INSERT OR UPDATE ON public.seguimiento_tareas
  FOR EACH ROW EXECUTE FUNCTION public.seguimiento_proteger_campos();

-- Bloqueo de un avance (registro de seguimiento)
CREATE OR REPLACE FUNCTION public.toggle_bloqueo_seguimiento(p_seguimiento_id uuid, p_bloqueado boolean)
RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT public.es_acceso_total() THEN
    RAISE EXCEPTION 'Solo el Rector o el Admin General pueden bloquear/desbloquear avances';
  END IF;
  UPDATE public.seguimiento_tareas SET bloqueado = p_bloqueado WHERE id = p_seguimiento_id;
END;
$$;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
ALTER TABLE public.seguimiento_tareas ENABLE ROW LEVEL SECURITY;

CREATE POLICY seguimiento_select ON public.seguimiento_tareas
  FOR SELECT TO authenticated USING (public.usuario_activo());

CREATE POLICY seguimiento_insert ON public.seguimiento_tareas
  FOR INSERT TO authenticated WITH CHECK (public.puede_registrar_avance(tarea_id));

CREATE POLICY seguimiento_update ON public.seguimiento_tareas
  FOR UPDATE TO authenticated
  USING (
    public.es_acceso_total()
    OR (NOT bloqueado AND public.puede_registrar_avance(tarea_id))
  )
  WITH CHECK (public.es_acceso_total() OR public.puede_registrar_avance(tarea_id));

CREATE POLICY seguimiento_delete ON public.seguimiento_tareas
  FOR DELETE TO authenticated
  USING (
    public.es_acceso_total()
    OR (NOT bloqueado AND public.puede_registrar_avance(tarea_id))
  );

REVOKE EXECUTE ON FUNCTION public.seguimiento_derivar_periodo(), public.seguimiento_proteger_campos()
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.puede_registrar_avance(uuid), public.toggle_bloqueo_seguimiento(uuid, boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.puede_registrar_avance(uuid), public.toggle_bloqueo_seguimiento(uuid, boolean)
  TO authenticated;
