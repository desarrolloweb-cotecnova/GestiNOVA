-- =============================================================================
-- GestiNOVA — 00002 Planes de acción
-- Jerarquía: Periodo (proceso + año) → Proyecto → Estrategia → Actividad → Tarea
-- =============================================================================

CREATE TABLE public.periodos_planeacion (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proceso_id  uuid NOT NULL REFERENCES public.procesos(id) ON DELETE RESTRICT,
  -- Nombre del proceso, copiado automáticamente desde `procesos` (trigger) para
  -- reportes y filtros rápidos. No se edita a mano.
  proceso     text NOT NULL DEFAULT '',
  año         integer NOT NULL CHECK (año BETWEEN 2020 AND 2100),
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  UNIQUE (proceso_id, año)
);

CREATE TABLE public.proyectos_planeacion (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  periodo_id  uuid NOT NULL REFERENCES public.periodos_planeacion(id) ON DELETE CASCADE,
  nombre      text NOT NULL,
  ponderacion numeric(5,2) NOT NULL CHECK (ponderacion BETWEEN 0 AND 100),
  bloqueada   boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.estrategias_planeacion (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proyecto_id        uuid NOT NULL REFERENCES public.proyectos_planeacion(id) ON DELETE CASCADE,
  nombre             text NOT NULL,
  ponderacion        numeric(5,2) NOT NULL CHECK (ponderacion BETWEEN 0 AND 100),
  resultado_esperado text NOT NULL DEFAULT '',
  bloqueada          boolean NOT NULL DEFAULT false,
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.actividades_planeacion (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  estrategia_id uuid NOT NULL REFERENCES public.estrategias_planeacion(id) ON DELETE CASCADE,
  descripcion   text NOT NULL,
  meta          text NOT NULL DEFAULT '',
  ponderacion   numeric(5,2) NOT NULL CHECK (ponderacion BETWEEN 0 AND 100),
  bloqueada     boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.tareas_planeacion (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actividad_id     uuid NOT NULL REFERENCES public.actividades_planeacion(id) ON DELETE CASCADE,
  descripcion      text NOT NULL,
  objetivo         text NOT NULL DEFAULT '',
  meta             text NOT NULL DEFAULT '',
  responsables_ids uuid[] NOT NULL DEFAULT '{}'
                   CHECK (cardinality(responsables_ids) > 0),
  recursos         text,
  fecha_inicio     date NOT NULL,
  fecha_fin        date NOT NULL,
  bloqueada        boolean NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (fecha_fin >= fecha_inicio)
);

CREATE INDEX periodos_año_idx           ON public.periodos_planeacion (año);
CREATE INDEX proyectos_periodo_idx      ON public.proyectos_planeacion (periodo_id);
CREATE INDEX estrategias_proyecto_idx   ON public.estrategias_planeacion (proyecto_id);
CREATE INDEX actividades_estrategia_idx ON public.actividades_planeacion (estrategia_id);
CREATE INDEX tareas_actividad_idx       ON public.tareas_planeacion (actividad_id);
CREATE INDEX tareas_responsables_idx    ON public.tareas_planeacion USING gin (responsables_ids);

-- -----------------------------------------------------------------------------
-- Nombre del proceso sincronizado en los periodos
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.periodo_set_proceso()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  SELECT nombre INTO NEW.proceso FROM public.procesos WHERE id = NEW.proceso_id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER periodos_set_proceso
  BEFORE INSERT OR UPDATE OF proceso_id ON public.periodos_planeacion
  FOR EACH ROW EXECUTE FUNCTION public.periodo_set_proceso();

CREATE OR REPLACE FUNCTION public.procesos_propagar_nombre()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.periodos_planeacion SET proceso = NEW.nombre WHERE proceso_id = NEW.id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER procesos_propagar_nombre
  AFTER UPDATE OF nombre ON public.procesos
  FOR EACH ROW EXECUTE FUNCTION public.procesos_propagar_nombre();

-- -----------------------------------------------------------------------------
-- Proceso al que pertenece una actividad (para permisos del líder de proceso)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.proceso_de_actividad(p_actividad_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT pe.proceso_id
  FROM public.actividades_planeacion a
  JOIN public.estrategias_planeacion e ON e.id = a.estrategia_id
  JOIN public.proyectos_planeacion  pr ON pr.id = e.proyecto_id
  JOIN public.periodos_planeacion   pe ON pe.id = pr.periodo_id
  WHERE a.id = p_actividad_id;
$$;

-- Planeadores (Rector, Admin General, Admin DI) gestionan cualquier tarea; el
-- Líder de proceso, las tareas de los planes de su propio proceso.
CREATE OR REPLACE FUNCTION public.puede_gestionar_tareas(p_actividad_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.es_planeador()
      OR (public.tiene_rol(ARRAY['lider'])
          AND public.mi_proceso_id() IS NOT NULL
          AND public.proceso_de_actividad(p_actividad_id) = public.mi_proceso_id());
$$;

-- -----------------------------------------------------------------------------
-- Bloqueo: solo Rector / Admin General pueden bloquear o desbloquear
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.proteger_bloqueo()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR public.es_acceso_total() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.bloqueada := false;
  ELSIF NEW.bloqueada IS DISTINCT FROM OLD.bloqueada THEN
    RAISE EXCEPTION 'Solo el Rector o el Admin General pueden bloquear o desbloquear';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER proyectos_proteger_bloqueo BEFORE INSERT OR UPDATE ON public.proyectos_planeacion
  FOR EACH ROW EXECUTE FUNCTION public.proteger_bloqueo();
CREATE TRIGGER estrategias_proteger_bloqueo BEFORE INSERT OR UPDATE ON public.estrategias_planeacion
  FOR EACH ROW EXECUTE FUNCTION public.proteger_bloqueo();
CREATE TRIGGER actividades_proteger_bloqueo BEFORE INSERT OR UPDATE ON public.actividades_planeacion
  FOR EACH ROW EXECUTE FUNCTION public.proteger_bloqueo();
CREATE TRIGGER tareas_proteger_bloqueo BEFORE INSERT OR UPDATE ON public.tareas_planeacion
  FOR EACH ROW EXECUTE FUNCTION public.proteger_bloqueo();

-- Responsables válidos: deben existir como usuarios de la plataforma.
CREATE OR REPLACE FUNCTION public.validar_responsables()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM unnest(NEW.responsables_ids) AS r(id)
    WHERE NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = r.id)
  ) THEN
    RAISE EXCEPTION 'Uno o más responsables no existen en la plataforma';
  END IF;
  NEW.responsables_ids := ARRAY(SELECT DISTINCT unnest(NEW.responsables_ids));
  RETURN NEW;
END;
$$;

CREATE TRIGGER tareas_validar_responsables
  BEFORE INSERT OR UPDATE OF responsables_ids ON public.tareas_planeacion
  FOR EACH ROW EXECUTE FUNCTION public.validar_responsables();

-- RPC de bloqueo (se mantienen por compatibilidad con la interfaz)
CREATE OR REPLACE FUNCTION public.toggle_bloqueo_proyecto(p_proyecto_id uuid, p_bloqueada boolean)
RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT public.es_acceso_total() THEN
    RAISE EXCEPTION 'Solo el Rector o el Admin General pueden bloquear/desbloquear proyectos';
  END IF;
  UPDATE public.proyectos_planeacion SET bloqueada = p_bloqueada WHERE id = p_proyecto_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_bloqueo_estrategia(p_estrategia_id uuid, p_bloqueada boolean)
RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT public.es_acceso_total() THEN
    RAISE EXCEPTION 'Solo el Rector o el Admin General pueden bloquear/desbloquear estrategias';
  END IF;
  UPDATE public.estrategias_planeacion SET bloqueada = p_bloqueada WHERE id = p_estrategia_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_bloqueo_actividad(p_actividad_id uuid, p_bloqueada boolean)
RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT public.es_acceso_total() THEN
    RAISE EXCEPTION 'Solo el Rector o el Admin General pueden bloquear/desbloquear actividades';
  END IF;
  UPDATE public.actividades_planeacion SET bloqueada = p_bloqueada WHERE id = p_actividad_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_bloqueo_tarea(p_tarea_id uuid, p_bloqueada boolean)
RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT public.es_acceso_total() THEN
    RAISE EXCEPTION 'Solo el Rector o el Admin General pueden bloquear/desbloquear tareas';
  END IF;
  UPDATE public.tareas_planeacion SET bloqueada = p_bloqueada WHERE id = p_tarea_id;
END;
$$;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
-- Lectura: todos los usuarios activos (transparencia institucional).
-- Escritura de la estructura: Rector, Admin General y Admin DI.
-- Elementos bloqueados: solo Rector / Admin General los modifican o eliminan.
ALTER TABLE public.periodos_planeacion    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.proyectos_planeacion   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.estrategias_planeacion ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.actividades_planeacion ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tareas_planeacion      ENABLE ROW LEVEL SECURITY;

-- Periodos
CREATE POLICY periodos_select ON public.periodos_planeacion
  FOR SELECT TO authenticated USING (public.usuario_activo());
CREATE POLICY periodos_insert ON public.periodos_planeacion
  FOR INSERT TO authenticated WITH CHECK (public.es_planeador());
CREATE POLICY periodos_update ON public.periodos_planeacion
  FOR UPDATE TO authenticated USING (public.es_planeador()) WITH CHECK (public.es_planeador());
CREATE POLICY periodos_delete ON public.periodos_planeacion
  FOR DELETE TO authenticated USING (public.es_planeador());

-- Proyectos
CREATE POLICY proyectos_select ON public.proyectos_planeacion
  FOR SELECT TO authenticated USING (public.usuario_activo());
CREATE POLICY proyectos_insert ON public.proyectos_planeacion
  FOR INSERT TO authenticated WITH CHECK (public.es_planeador());
CREATE POLICY proyectos_update ON public.proyectos_planeacion
  FOR UPDATE TO authenticated
  USING (public.es_planeador() AND (NOT bloqueada OR public.es_acceso_total()))
  WITH CHECK (public.es_planeador());
CREATE POLICY proyectos_delete ON public.proyectos_planeacion
  FOR DELETE TO authenticated
  USING (public.es_planeador() AND (NOT bloqueada OR public.es_acceso_total()));

-- Estrategias
CREATE POLICY estrategias_select ON public.estrategias_planeacion
  FOR SELECT TO authenticated USING (public.usuario_activo());
CREATE POLICY estrategias_insert ON public.estrategias_planeacion
  FOR INSERT TO authenticated WITH CHECK (public.es_planeador());
CREATE POLICY estrategias_update ON public.estrategias_planeacion
  FOR UPDATE TO authenticated
  USING (public.es_planeador() AND (NOT bloqueada OR public.es_acceso_total()))
  WITH CHECK (public.es_planeador());
CREATE POLICY estrategias_delete ON public.estrategias_planeacion
  FOR DELETE TO authenticated
  USING (public.es_planeador() AND (NOT bloqueada OR public.es_acceso_total()));

-- Actividades
CREATE POLICY actividades_select ON public.actividades_planeacion
  FOR SELECT TO authenticated USING (public.usuario_activo());
CREATE POLICY actividades_insert ON public.actividades_planeacion
  FOR INSERT TO authenticated WITH CHECK (public.es_planeador());
CREATE POLICY actividades_update ON public.actividades_planeacion
  FOR UPDATE TO authenticated
  USING (public.es_planeador() AND (NOT bloqueada OR public.es_acceso_total()))
  WITH CHECK (public.es_planeador());
CREATE POLICY actividades_delete ON public.actividades_planeacion
  FOR DELETE TO authenticated
  USING (public.es_planeador() AND (NOT bloqueada OR public.es_acceso_total()));

-- Tareas (planeadores + líder del proceso dueño del plan)
CREATE POLICY tareas_select ON public.tareas_planeacion
  FOR SELECT TO authenticated USING (public.usuario_activo());
CREATE POLICY tareas_insert ON public.tareas_planeacion
  FOR INSERT TO authenticated WITH CHECK (public.puede_gestionar_tareas(actividad_id));
CREATE POLICY tareas_update ON public.tareas_planeacion
  FOR UPDATE TO authenticated
  USING (public.puede_gestionar_tareas(actividad_id) AND (NOT bloqueada OR public.es_acceso_total()))
  WITH CHECK (public.puede_gestionar_tareas(actividad_id));
CREATE POLICY tareas_delete ON public.tareas_planeacion
  FOR DELETE TO authenticated
  USING (public.puede_gestionar_tareas(actividad_id) AND (NOT bloqueada OR public.es_acceso_total()));

-- -----------------------------------------------------------------------------
-- Permisos de ejecución
-- -----------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.periodo_set_proceso(), public.procesos_propagar_nombre(),
  public.proteger_bloqueo(), public.validar_responsables()
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.proceso_de_actividad(uuid), public.puede_gestionar_tareas(uuid),
  public.toggle_bloqueo_proyecto(uuid, boolean), public.toggle_bloqueo_estrategia(uuid, boolean),
  public.toggle_bloqueo_actividad(uuid, boolean), public.toggle_bloqueo_tarea(uuid, boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.proceso_de_actividad(uuid), public.puede_gestionar_tareas(uuid),
  public.toggle_bloqueo_proyecto(uuid, boolean), public.toggle_bloqueo_estrategia(uuid, boolean),
  public.toggle_bloqueo_actividad(uuid, boolean), public.toggle_bloqueo_tarea(uuid, boolean)
  TO authenticated;
