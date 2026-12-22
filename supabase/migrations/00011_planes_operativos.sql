-- =============================================================================
-- 00011 · Planes operativos (formato único)
-- =============================================================================
-- Problema: cada fuente (relacionamiento con grupos de interés, fortalecimiento
--   del SGC, tratamiento de riesgos…) tenía su propio Excel con hasta 45
--   columnas, aunque los tres hacen lo mismo: seguir unas tareas mes a mes.
-- Decisión: un solo formato. Lo que cambia entre fuentes se reduce a tres datos
--   de la tarea (origen, detalle y clasificación) cuyos títulos define el TIPO de
--   plan, de modo que una fuente nueva es una fila y no otra pantalla ni otra tabla.
--   - `meses` reemplaza a fecha inicio, fecha fin y las 12 columnas con "X".
--   - El % esperado, el cumplimiento y el estado se calculan; nadie los digita.
--   - Un avance por tarea y mes. La ejecución de la tarea es la SUMA de sus
--     avances (tope 100 %) y la del plan, el promedio simple de sus tareas,
--     igual que en los Excel.
-- Permisos: crear, planeadores y el líder para su proceso; editar, además, el
--   responsable del plan; registrar avances, además, los responsables de la
--   tarea. Eliminar y bloquear, SOLO el Rector (aquí el Admin General no lo
--   equipara, por decisión de Rectoría). Un plan bloqueado queda congelado para
--   todos hasta que el Rector lo desbloquee.
-- Cómo ejecutarla: `npx supabase db push --remote` o pegarla en el SQL Editor.
--   Idempotente. Debe aplicarse ANTES de publicar el frontend que la usa.

-- -----------------------------------------------------------------------------
-- 1. Tablas
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tipos_plan_operativo (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre           text NOT NULL UNIQUE CHECK (btrim(nombre) <> ''),
  etiqueta_origen  text NOT NULL DEFAULT 'Origen' CHECK (btrim(etiqueta_origen) <> ''),
  etiqueta_detalle text NOT NULL DEFAULT 'Detalle' CHECK (btrim(etiqueta_detalle) <> ''),
  clasificaciones  text[] NOT NULL DEFAULT '{}',
  activo           boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN public.tipos_plan_operativo.etiqueta_origen IS 'Título del origen de la tarea en este tipo de plan (Riesgo, Grupo de interés…).';
COMMENT ON COLUMN public.tipos_plan_operativo.clasificaciones IS 'Opciones de clasificación de la tarea; vacío = el campo no se muestra.';

CREATE TABLE IF NOT EXISTS public.planes_operativos (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo_id        uuid NOT NULL REFERENCES public.tipos_plan_operativo(id) ON DELETE RESTRICT,
  proceso_id     uuid NOT NULL REFERENCES public.procesos(id) ON DELETE RESTRICT,
  nombre         text NOT NULL CHECK (btrim(nombre) <> ''),
  objetivo       text,
  año            integer NOT NULL CHECK (año BETWEEN 2020 AND 2100),
  -- Queda en NULL si se elimina la cuenta; al crear el plan es obligatorio (trigger).
  responsable_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  bloqueado      boolean NOT NULL DEFAULT false,
  created_by     uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tareas_operativas (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id          uuid NOT NULL REFERENCES public.planes_operativos(id) ON DELETE CASCADE,
  origen           text NOT NULL CHECK (btrim(origen) <> ''),
  clasificacion    text,
  detalle          text,
  descripcion      text NOT NULL CHECK (btrim(descripcion) <> ''),
  meta             text NOT NULL CHECK (btrim(meta) <> ''),
  indicador        text,
  recursos         text,
  responsables_ids uuid[] NOT NULL CHECK (cardinality(responsables_ids) > 0),
  meses            integer[] NOT NULL
                   CHECK (cardinality(meses) > 0 AND meses <@ ARRAY[1,2,3,4,5,6,7,8,9,10,11,12]),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN public.tareas_operativas.meses IS 'Meses programados (1-12) del año del plan; de aquí sale el % esperado.';

CREATE TABLE IF NOT EXISTS public.avances_operativos (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tarea_id      uuid NOT NULL REFERENCES public.tareas_operativas(id) ON DELETE CASCADE,
  mes           integer NOT NULL CHECK (mes BETWEEN 1 AND 12),
  -- Lo ejecutado EN el mes (no el acumulado). 0 deja constancia de un mes sin avance.
  porcentaje    numeric(5,2) NOT NULL CHECK (porcentaje BETWEEN 0 AND 100),
  descripcion   text NOT NULL CHECK (btrim(descripcion) <> ''),
  -- Solo http(s): el enlace se muestra como <a href> y no debe admitir `javascript:`
  evidencia     text CHECK (evidencia ~* '^https?://'),
  observaciones text,
  created_by    uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tarea_id, mes)
);

CREATE INDEX IF NOT EXISTS planes_operativos_año_idx     ON public.planes_operativos (año);
CREATE INDEX IF NOT EXISTS planes_operativos_proceso_idx ON public.planes_operativos (proceso_id);
CREATE INDEX IF NOT EXISTS tareas_operativas_plan_idx    ON public.tareas_operativas (plan_id);
CREATE INDEX IF NOT EXISTS tareas_operativas_resp_idx    ON public.tareas_operativas USING gin (responsables_ids);

-- Tipos iniciales, tomados de los formatos vigentes
INSERT INTO public.tipos_plan_operativo (nombre, etiqueta_origen, etiqueta_detalle, clasificaciones) VALUES
  ('Plan de Relacionamiento Grupos de Interés', 'Grupo de interés',
   'Necesidades y estrategia de relacionamiento', '{}'),
  ('Plan de Fortalecimiento SGC', 'Oportunidad de mejora / No conformidad',
   'Origen del hallazgo', ARRAY['No conformidad', 'Oportunidad de mejora']),
  ('Plan de Gestión y Tratamiento de Riesgos', 'Riesgo', 'Controles a intervenir',
   ARRAY['Fortalecer los controles', 'Definir nuevos controles', 'Mantener los controles (monitorear)'])
ON CONFLICT (nombre) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. Autorización
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.es_rector()
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT public.tiene_rol(ARRAY['rector']);
$$;

-- Recibe el proceso y no el plan: también se usa al crear, cuando aún no existe.
CREATE OR REPLACE FUNCTION public.puede_crear_plan_operativo(p_proceso_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT public.es_planeador()
      OR (public.tiene_rol(ARRAY['lider']) AND coalesce(p_proceso_id = public.mi_proceso_id(), false));
$$;

CREATE OR REPLACE FUNCTION public.puede_gestionar_plan_operativo(p_proceso_id uuid, p_responsable_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT public.puede_crear_plan_operativo(p_proceso_id)
      OR (public.usuario_activo() AND coalesce(p_responsable_id = auth.uid(), false));
$$;

-- Tareas del plan: quien gestiona el plan, mientras no esté bloqueado.
CREATE OR REPLACE FUNCTION public.puede_editar_tareas_operativas(p_plan_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.planes_operativos p
    WHERE p.id = p_plan_id AND NOT p.bloqueado
      AND public.puede_gestionar_plan_operativo(p.proceso_id, p.responsable_id)
  );
$$;

-- Avances: además, los responsables de la tarea.
CREATE OR REPLACE FUNCTION public.puede_registrar_avance_operativo(p_tarea_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.usuario_activo() AND EXISTS (
    SELECT 1 FROM public.tareas_operativas t
    JOIN public.planes_operativos p ON p.id = t.plan_id
    WHERE t.id = p_tarea_id AND NOT p.bloqueado
      AND (auth.uid() = ANY (t.responsables_ids)
           OR public.puede_gestionar_plan_operativo(p.proceso_id, p.responsable_id))
  );
$$;

-- -----------------------------------------------------------------------------
-- 3. Triggers
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.planes_operativos_proteger()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  -- Backend (service_role / SQL directo): p. ej. ON DELETE SET NULL al borrar una cuenta.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.responsable_id IS NULL THEN
      RAISE EXCEPTION 'El plan operativo debe tener un responsable';
    END IF;
    NEW.created_by := auth.uid();
    IF NOT public.es_rector() THEN
      NEW.bloqueado := false;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.bloqueado IS DISTINCT FROM OLD.bloqueado AND NOT public.es_rector() THEN
    RAISE EXCEPTION 'Solo el Rector puede bloquear o desbloquear planes operativos';
  END IF;
  IF OLD.bloqueado AND NEW.bloqueado THEN
    RAISE EXCEPTION 'El plan operativo está bloqueado; el Rector debe desbloquearlo para modificarlo';
  END IF;
  -- Sin esto, el responsable podría pasar el plan a un proceso ajeno.
  IF NEW.proceso_id IS DISTINCT FROM OLD.proceso_id AND NOT public.es_planeador() THEN
    RAISE EXCEPTION 'No tienes permisos para cambiar el proceso del plan operativo';
  END IF;
  NEW.created_by := OLD.created_by;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS planes_operativos_proteger ON public.planes_operativos;
CREATE TRIGGER planes_operativos_proteger
  BEFORE INSERT OR UPDATE ON public.planes_operativos
  FOR EACH ROW EXECUTE FUNCTION public.planes_operativos_proteger();

DROP TRIGGER IF EXISTS planes_operativos_updated_at ON public.planes_operativos;
CREATE TRIGGER planes_operativos_updated_at
  BEFORE UPDATE ON public.planes_operativos
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Meses sin repetir y ordenados: un mes duplicado alteraría el % esperado.
CREATE OR REPLACE FUNCTION public.tareas_operativas_normalizar()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.meses := ARRAY(SELECT DISTINCT m FROM unnest(NEW.meses) AS m WHERE m IS NOT NULL ORDER BY m);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tareas_operativas_normalizar ON public.tareas_operativas;
CREATE TRIGGER tareas_operativas_normalizar
  BEFORE INSERT OR UPDATE OF meses ON public.tareas_operativas
  FOR EACH ROW EXECUTE FUNCTION public.tareas_operativas_normalizar();

DROP TRIGGER IF EXISTS tareas_operativas_updated_at ON public.tareas_operativas;
CREATE TRIGGER tareas_operativas_updated_at
  BEFORE UPDATE ON public.tareas_operativas
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Misma validación de responsables que las tareas de los planes de acción (00009)
DROP TRIGGER IF EXISTS tareas_operativas_validar_responsables ON public.tareas_operativas;
CREATE TRIGGER tareas_operativas_validar_responsables
  BEFORE INSERT OR UPDATE OF responsables_ids ON public.tareas_operativas
  FOR EACH ROW EXECUTE FUNCTION public.validar_responsables();

CREATE OR REPLACE FUNCTION public.avances_operativos_validar()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  otros numeric;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.tarea_id IS DISTINCT FROM OLD.tarea_id THEN
      RAISE EXCEPTION 'No se puede cambiar la tarea de un avance';
    END IF;
    -- Al borrar una cuenta, ON DELETE SET NULL sí debe poder vaciar el autor.
    IF auth.uid() IS NOT NULL THEN
      NEW.created_by := OLD.created_by;
    END IF;
  ELSIF auth.uid() IS NOT NULL THEN
    NEW.created_by := auth.uid();
  END IF;

  -- Bloquea la tarea: dos registros simultáneos no pueden sumar más de 100 %.
  PERFORM 1 FROM public.tareas_operativas WHERE id = NEW.tarea_id FOR UPDATE;
  SELECT coalesce(sum(porcentaje), 0) INTO otros
  FROM public.avances_operativos WHERE tarea_id = NEW.tarea_id AND id <> NEW.id;
  IF otros + NEW.porcentaje > 100 THEN
    RAISE EXCEPTION 'Con este avance la tarea superaría el 100 %% (los demás meses ya suman % %%)', round(otros, 1);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS avances_operativos_validar ON public.avances_operativos;
CREATE TRIGGER avances_operativos_validar
  BEFORE INSERT OR UPDATE ON public.avances_operativos
  FOR EACH ROW EXECUTE FUNCTION public.avances_operativos_validar();

DROP TRIGGER IF EXISTS avances_operativos_updated_at ON public.avances_operativos;
CREATE TRIGGER avances_operativos_updated_at
  BEFORE UPDATE ON public.avances_operativos
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Aviso a los responsables nuevos, con enlace directo al plan
CREATE OR REPLACE FUNCTION public.notificar_tarea_operativa()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  previos uuid[] := '{}';
BEGIN
  IF TG_OP = 'UPDATE' THEN
    previos := OLD.responsables_ids;
  END IF;
  INSERT INTO public.notificaciones (user_id, tipo, titulo, mensaje, link)
  SELECT r, 'tarea_asignada', 'Nueva tarea en un plan operativo',
         format('Se te asignó la tarea "%s" del plan "%s" (%s).',
                left(NEW.descripcion, 140), left(p.nombre, 100), p.año),
         '/panel/planes-operativos/' || p.id
  FROM unnest(NEW.responsables_ids) AS r
  JOIN public.planes_operativos p ON p.id = NEW.plan_id
  WHERE NOT (r = ANY (previos)) AND r IS DISTINCT FROM auth.uid();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tareas_operativas_notificar ON public.tareas_operativas;
CREATE TRIGGER tareas_operativas_notificar
  AFTER INSERT OR UPDATE OF responsables_ids ON public.tareas_operativas
  FOR EACH ROW EXECUTE FUNCTION public.notificar_tarea_operativa();

-- Al borrar una cuenta, quitarla también de las tareas operativas compartidas
CREATE OR REPLACE FUNCTION public.quitar_responsable_eliminado()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.tareas_planeacion t
  SET responsables_ids = array_remove(t.responsables_ids, OLD.id)
  WHERE t.responsables_ids @> ARRAY[OLD.id]
    AND EXISTS (
      SELECT 1 FROM unnest(t.responsables_ids) AS r(id)
      JOIN public.profiles p ON p.id = r.id
      WHERE r.id <> OLD.id
    );
  UPDATE public.tareas_operativas t
  SET responsables_ids = array_remove(t.responsables_ids, OLD.id)
  WHERE t.responsables_ids @> ARRAY[OLD.id]
    AND EXISTS (
      SELECT 1 FROM unnest(t.responsables_ids) AS r(id)
      JOIN public.profiles p ON p.id = r.id
      WHERE r.id <> OLD.id
    );
  RETURN OLD;
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Cálculos
-- -----------------------------------------------------------------------------
-- % que debería llevar la tarea al cierre del mes: meses programados ya
-- cumplidos / total de meses programados (la fórmula de los Excel).
CREATE OR REPLACE FUNCTION public.esperado_tarea_operativa(p_meses integer[], p_mes integer)
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT coalesce(100.0 * count(*) FILTER (WHERE m <= p_mes) / nullif(count(*), 0), 0)
  FROM unnest(p_meses) AS m;
$$;

-- Resumen de los planes de un año al corte de un mes (0 = el año no ha empezado).
-- Umbrales de los Excel: por debajo del 50 % de cumplimiento se debe justificar.
CREATE OR REPLACE FUNCTION public.get_resumen_planes_operativos(p_año integer, p_mes integer DEFAULT 12)
RETURNS TABLE (
  plan_id uuid, total_tareas integer, tareas_cumplidas integer, tareas_atrasadas integer,
  porcentaje_ejecucion numeric, porcentaje_esperado numeric
) LANGUAGE sql STABLE SET search_path = public AS $$
  WITH tareas AS (
    SELECT t.plan_id,
           public.esperado_tarea_operativa(t.meses, p_mes) AS esperado,
           coalesce((SELECT sum(a.porcentaje) FROM public.avances_operativos a
                     WHERE a.tarea_id = t.id AND a.mes <= p_mes), 0) AS ejecutado
    FROM public.tareas_operativas t
    JOIN public.planes_operativos p ON p.id = t.plan_id
    WHERE p.año = p_año
  )
  SELECT p.id,
         count(t.plan_id)::integer,
         (count(*) FILTER (WHERE t.ejecutado >= 100))::integer,
         (count(*) FILTER (WHERE t.esperado > 0 AND t.ejecutado < 0.5 * t.esperado))::integer,
         round(coalesce(avg(t.ejecutado), 0), 1),
         round(coalesce(avg(t.esperado), 0), 1)
  FROM public.planes_operativos p
  LEFT JOIN tareas t ON t.plan_id = p.id
  WHERE p.año = p_año
  GROUP BY p.id;
$$;

-- -----------------------------------------------------------------------------
-- 5. RLS
-- -----------------------------------------------------------------------------
ALTER TABLE public.tipos_plan_operativo ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planes_operativos    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tareas_operativas    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.avances_operativos   ENABLE ROW LEVEL SECURITY;

-- Tipos: los administran Rector y Admin General, como la estructura organizacional
DROP POLICY IF EXISTS tipos_plan_operativo_select ON public.tipos_plan_operativo;
CREATE POLICY tipos_plan_operativo_select ON public.tipos_plan_operativo
  FOR SELECT TO authenticated USING (public.usuario_activo());
DROP POLICY IF EXISTS tipos_plan_operativo_insert ON public.tipos_plan_operativo;
CREATE POLICY tipos_plan_operativo_insert ON public.tipos_plan_operativo
  FOR INSERT TO authenticated WITH CHECK (public.es_acceso_total());
DROP POLICY IF EXISTS tipos_plan_operativo_update ON public.tipos_plan_operativo;
CREATE POLICY tipos_plan_operativo_update ON public.tipos_plan_operativo
  FOR UPDATE TO authenticated USING (public.es_acceso_total()) WITH CHECK (public.es_acceso_total());
DROP POLICY IF EXISTS tipos_plan_operativo_delete ON public.tipos_plan_operativo;
CREATE POLICY tipos_plan_operativo_delete ON public.tipos_plan_operativo
  FOR DELETE TO authenticated USING (public.es_acceso_total());

DROP POLICY IF EXISTS planes_operativos_select ON public.planes_operativos;
CREATE POLICY planes_operativos_select ON public.planes_operativos
  FOR SELECT TO authenticated USING (public.usuario_activo());
DROP POLICY IF EXISTS planes_operativos_insert ON public.planes_operativos;
CREATE POLICY planes_operativos_insert ON public.planes_operativos
  FOR INSERT TO authenticated WITH CHECK (public.puede_crear_plan_operativo(proceso_id));
DROP POLICY IF EXISTS planes_operativos_update ON public.planes_operativos;
CREATE POLICY planes_operativos_update ON public.planes_operativos
  FOR UPDATE TO authenticated
  USING (public.puede_gestionar_plan_operativo(proceso_id, responsable_id))
  WITH CHECK (public.puede_gestionar_plan_operativo(proceso_id, responsable_id));
DROP POLICY IF EXISTS planes_operativos_delete ON public.planes_operativos;
CREATE POLICY planes_operativos_delete ON public.planes_operativos
  FOR DELETE TO authenticated USING (public.es_rector() AND NOT bloqueado);

DROP POLICY IF EXISTS tareas_operativas_select ON public.tareas_operativas;
CREATE POLICY tareas_operativas_select ON public.tareas_operativas
  FOR SELECT TO authenticated USING (public.usuario_activo());
DROP POLICY IF EXISTS tareas_operativas_insert ON public.tareas_operativas;
CREATE POLICY tareas_operativas_insert ON public.tareas_operativas
  FOR INSERT TO authenticated WITH CHECK (public.puede_editar_tareas_operativas(plan_id));
DROP POLICY IF EXISTS tareas_operativas_update ON public.tareas_operativas;
CREATE POLICY tareas_operativas_update ON public.tareas_operativas
  FOR UPDATE TO authenticated
  USING (public.puede_editar_tareas_operativas(plan_id))
  WITH CHECK (public.puede_editar_tareas_operativas(plan_id));
-- Una tarea con avances solo la elimina el Rector: se perdería lo reportado.
DROP POLICY IF EXISTS tareas_operativas_delete ON public.tareas_operativas;
CREATE POLICY tareas_operativas_delete ON public.tareas_operativas
  FOR DELETE TO authenticated
  USING (public.puede_editar_tareas_operativas(plan_id)
         AND (public.es_rector()
              OR NOT EXISTS (SELECT 1 FROM public.avances_operativos a WHERE a.tarea_id = tareas_operativas.id)));

DROP POLICY IF EXISTS avances_operativos_select ON public.avances_operativos;
CREATE POLICY avances_operativos_select ON public.avances_operativos
  FOR SELECT TO authenticated USING (public.usuario_activo());
DROP POLICY IF EXISTS avances_operativos_insert ON public.avances_operativos;
CREATE POLICY avances_operativos_insert ON public.avances_operativos
  FOR INSERT TO authenticated WITH CHECK (public.puede_registrar_avance_operativo(tarea_id));
DROP POLICY IF EXISTS avances_operativos_update ON public.avances_operativos;
CREATE POLICY avances_operativos_update ON public.avances_operativos
  FOR UPDATE TO authenticated
  USING (public.puede_registrar_avance_operativo(tarea_id))
  WITH CHECK (public.puede_registrar_avance_operativo(tarea_id));
DROP POLICY IF EXISTS avances_operativos_delete ON public.avances_operativos;
CREATE POLICY avances_operativos_delete ON public.avances_operativos
  FOR DELETE TO authenticated USING (public.puede_registrar_avance_operativo(tarea_id));

-- -----------------------------------------------------------------------------
-- 6. Permisos
-- -----------------------------------------------------------------------------
REVOKE ALL ON public.tipos_plan_operativo, public.planes_operativos,
  public.tareas_operativas, public.avances_operativos FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tipos_plan_operativo, public.planes_operativos,
  public.tareas_operativas, public.avances_operativos TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.planes_operativos_proteger(), public.tareas_operativas_normalizar(),
  public.avances_operativos_validar(), public.notificar_tarea_operativa(),
  public.quitar_responsable_eliminado()
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.es_rector(), public.puede_crear_plan_operativo(uuid),
  public.puede_gestionar_plan_operativo(uuid, uuid), public.puede_editar_tareas_operativas(uuid),
  public.puede_registrar_avance_operativo(uuid), public.esperado_tarea_operativa(integer[], integer),
  public.get_resumen_planes_operativos(integer, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.es_rector(), public.puede_crear_plan_operativo(uuid),
  public.puede_gestionar_plan_operativo(uuid, uuid), public.puede_editar_tareas_operativas(uuid),
  public.puede_registrar_avance_operativo(uuid), public.esperado_tarea_operativa(integer[], integer),
  public.get_resumen_planes_operativos(integer, integer)
  TO authenticated;
