-- =============================================================================
-- 00013 — Actividades cuya ejecución se mide con un plan operativo
-- =============================================================================
-- Problema: una actividad de un plan de acción puede ejecutarse mediante un plan
-- operativo (riesgos, SGC, grupos de interés…), pero su % solo salía de las
-- tareas propias, y había que registrar dos veces lo mismo.
--
-- Decisión: cada actividad elige UNA fuente, `plan_operativo_id`:
--   NULL  → sus tareas (como hasta ahora);
--   un id → ese plan operativo: ejecución y proyectado son los del plan.
-- El plan debe ser del mismo proceso y año. Las tareas que ya tuviera la
-- actividad se conservan, pero no cuentan mientras haya un plan vinculado (y
-- vuelven a contar al desvincularlo). Solo cambian las dos funciones de la
-- actividad: estrategia, proyecto, proceso y reportes se apoyan en ellas.
--
-- Quién elige: quien gestiona las tareas de la actividad (planeadores y líder del
-- proceso), con la RPC `vincular_plan_operativo`. El líder no puede editar la
-- actividad por RLS, por eso la RPC es SECURITY DEFINER y toca solo esa columna.
--
-- Ejecutar DESPUÉS de 00012 y ANTES de publicar el frontend que la usa. Es
-- idempotente: supabase db push, o pegarla en el SQL Editor.
-- =============================================================================

-- RESTRICT: borrar el plan cambiaría sin aviso la ejecución de la actividad.
ALTER TABLE public.actividades_planeacion
  ADD COLUMN IF NOT EXISTS plan_operativo_id uuid REFERENCES public.planes_operativos(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS actividades_plan_operativo_idx
  ON public.actividades_planeacion (plan_operativo_id) WHERE plan_operativo_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 1. Integridad: mismo proceso y mismo año, por los dos lados
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.actividad_validar_plan_operativo()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.plan_operativo_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.estrategias_planeacion e
    JOIN public.proyectos_planeacion pr ON pr.id = e.proyecto_id
    JOIN public.periodos_planeacion  pe ON pe.id = pr.periodo_id
    JOIN public.planes_operativos    po ON po.proceso_id = pe.proceso_id AND po.año = pe.año
    WHERE e.id = NEW.estrategia_id AND po.id = NEW.plan_operativo_id
  ) THEN
    RAISE EXCEPTION 'El plan operativo debe ser del mismo proceso y año que el plan de acción';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS actividades_validar_plan_operativo ON public.actividades_planeacion;
CREATE TRIGGER actividades_validar_plan_operativo
  BEFORE INSERT OR UPDATE OF plan_operativo_id, estrategia_id ON public.actividades_planeacion
  FOR EACH ROW EXECUTE FUNCTION public.actividad_validar_plan_operativo();

CREATE OR REPLACE FUNCTION public.plan_operativo_conservar_vinculo()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (NEW.proceso_id, NEW.año) IS DISTINCT FROM (OLD.proceso_id, OLD.año)
     AND EXISTS (SELECT 1 FROM public.actividades_planeacion WHERE plan_operativo_id = OLD.id) THEN
    RAISE EXCEPTION 'No se puede cambiar el proceso ni el año: este plan mide la ejecución de actividades de un plan de acción';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS planes_operativos_conservar_vinculo ON public.planes_operativos;
CREATE TRIGGER planes_operativos_conservar_vinculo
  BEFORE UPDATE OF proceso_id, año ON public.planes_operativos
  FOR EACH ROW EXECUTE FUNCTION public.plan_operativo_conservar_vinculo();

-- -----------------------------------------------------------------------------
-- 2. Elegir la fuente (p_plan_id NULL = volver a las tareas)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.vincular_plan_operativo(p_actividad_id uuid, p_plan_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- coalesce: un NULL (sin sesión) no debe pasar por permitido.
  IF NOT coalesce(public.puede_gestionar_tareas(p_actividad_id), false) THEN
    RAISE EXCEPTION 'No tienes permisos para cambiar cómo se mide esta actividad';
  END IF;
  UPDATE public.actividades_planeacion SET plan_operativo_id = p_plan_id
  WHERE id = p_actividad_id AND (NOT coalesce(bloqueada, false) OR public.es_acceso_total());
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La actividad no existe o está bloqueada';
  END IF;
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. Cálculos
-- -----------------------------------------------------------------------------
-- Ejecución y esperado de un plan operativo a un corte: promedio simple de sus
-- tareas, como en `get_resumen_planes_operativos`. Un año posterior al del plan
-- equivale a diciembre; uno anterior, a no haber empezado.
CREATE OR REPLACE FUNCTION public.calcular_plan_operativo(p_plan_id uuid, p_año integer, p_mes integer DEFAULT 12)
RETURNS TABLE (ejecucion numeric, esperado numeric) LANGUAGE sql STABLE SET search_path = public AS $$
  WITH plan AS (
    SELECT id, CASE WHEN p_año > año THEN 12 WHEN p_año < año THEN 0 ELSE p_mes END AS mes
    FROM public.planes_operativos WHERE id = p_plan_id
  )
  SELECT coalesce(avg(coalesce((SELECT sum(a.porcentaje) FROM public.avances_operativos a
                                WHERE a.tarea_id = t.id AND a.mes <= plan.mes), 0)), 0),
         coalesce(avg(public.esperado_tarea_operativa(t.meses, plan.mes)), 0)
  FROM plan JOIN public.tareas_operativas t ON t.plan_id = plan.id;
$$;

CREATE OR REPLACE FUNCTION public.calcular_ejecucion_actividad(p_actividad_id uuid, p_año integer, p_mes integer DEFAULT 12)
RETURNS numeric LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(CASE WHEN a.plan_operativo_id IS NULL
    THEN (SELECT avg(public.calcular_ejecucion_tarea(t.id, p_año, p_mes))
          FROM public.tareas_planeacion t WHERE t.actividad_id = a.id)
    ELSE (SELECT c.ejecucion FROM public.calcular_plan_operativo(a.plan_operativo_id, p_año, p_mes) c)
  END, 0)::numeric(5,2)
  FROM (SELECT p_actividad_id AS id) x
  LEFT JOIN public.actividades_planeacion a ON a.id = x.id;
$$;

CREATE OR REPLACE FUNCTION public.calcular_proyectado_actividad(p_actividad_id uuid, p_año integer, p_mes integer DEFAULT 12)
RETURNS numeric LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(CASE WHEN a.plan_operativo_id IS NULL
    THEN (SELECT avg(public.esperado_tarea_operativa(t.meses,
                   CASE WHEN p_año > pe.año THEN 12 WHEN p_año < pe.año THEN 0 ELSE p_mes END))
          FROM public.tareas_planeacion t
          JOIN public.estrategias_planeacion e ON e.id = a.estrategia_id
          JOIN public.proyectos_planeacion  pr ON pr.id = e.proyecto_id
          JOIN public.periodos_planeacion   pe ON pe.id = pr.periodo_id
          WHERE t.actividad_id = a.id)
    ELSE (SELECT c.esperado FROM public.calcular_plan_operativo(a.plan_operativo_id, p_año, p_mes) c)
  END, 0)::numeric(5,2)
  FROM (SELECT p_actividad_id AS id) x
  LEFT JOIN public.actividades_planeacion a ON a.id = x.id;
$$;

-- -----------------------------------------------------------------------------
-- 4. Alertas: una tarea que no cuenta no debe avisar que está por vencer
--    (idéntica a la de 00005, más el filtro de la actividad)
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
  JOIN public.actividades_planeacion a ON a.id = t.actividad_id AND a.plan_operativo_id IS NULL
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

-- -----------------------------------------------------------------------------
-- 5. Permisos de ejecución
-- -----------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.actividad_validar_plan_operativo(), public.plan_operativo_conservar_vinculo()
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.vincular_plan_operativo(uuid, uuid),
  public.calcular_plan_operativo(uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vincular_plan_operativo(uuid, uuid),
  public.calcular_plan_operativo(uuid, integer, integer) TO authenticated;
