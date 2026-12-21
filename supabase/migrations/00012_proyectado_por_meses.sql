-- =============================================================================
-- GestiNOVA — 00012 Proyectado de los planes de acción por meses programados
-- =============================================================================
-- Problema: el % proyectado se calculaba por días transcurridos entre la primera
-- fecha de inicio y la última fecha de fin. Una tarea de marzo y septiembre
-- "debía" avanzar todos los meses, y al subir de nivel se perdían las
-- ponderaciones, así que no era comparable con el % de ejecución.
--
-- Decisión: misma base que los planes operativos (00011). Cada tarea marca los
-- meses en que se ejecuta y el proyectado se reparte por igual entre ellos:
--   Tarea      = meses programados hasta el corte ÷ meses programados.
--   Actividad  = promedio simple de sus tareas.
--   Estrategia, proyecto y proceso = promedio ponderado (igual que la ejecución).
--
-- `fecha_inicio` y `fecha_fin` se conservan porque las usan los vencimientos, las
-- notificaciones y el orden de las tareas, pero ahora se derivan de los meses:
-- primer día del primer mes y último día del último. Las tareas que ya existen
-- conservan sus fechas y reciben los meses que estas abarcan.
--
-- Ejecutar DESPUÉS de 00011 y ANTES de publicar el frontend que la usa. El
-- frontend anterior sigue funcionando: si solo envía fechas, se deducen los meses.
-- Idempotente.
-- =============================================================================

ALTER TABLE public.tareas_planeacion ADD COLUMN IF NOT EXISTS meses integer[];
COMMENT ON COLUMN public.tareas_planeacion.meses IS
  'Meses programados (1-12) del año del plan; de aquí sale el % proyectado.';

-- Meses del año del plan que toca un rango de fechas. Si el rango queda por fuera
-- de ese año, el extremo más cercano (enero o diciembre).
CREATE OR REPLACE FUNCTION public.meses_de_fechas(p_inicio date, p_fin date, p_año integer)
RETURNS integer[] LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN p_inicio IS NULL OR p_fin IS NULL OR p_año IS NULL THEN NULL
    ELSE coalesce(
      (SELECT array_agg(m ORDER BY m) FROM generate_series(1, 12) AS m
        WHERE make_date(p_año, m, 1) <= p_fin
          AND make_date(p_año, m, 1) + interval '1 month' > p_inicio),
      CASE WHEN p_fin < make_date(p_año, 1, 1) THEN ARRAY[1] ELSE ARRAY[12] END)
  END;
$$;

UPDATE public.tareas_planeacion t
SET meses = public.meses_de_fechas(t.fecha_inicio, t.fecha_fin, pe.año)
FROM public.actividades_planeacion a
JOIN public.estrategias_planeacion e ON e.id = a.estrategia_id
JOIN public.proyectos_planeacion  pr ON pr.id = e.proyecto_id
JOIN public.periodos_planeacion   pe ON pe.id = pr.periodo_id
WHERE a.id = t.actividad_id AND t.meses IS NULL;

ALTER TABLE public.tareas_planeacion ALTER COLUMN meses SET NOT NULL;
ALTER TABLE public.tareas_planeacion DROP CONSTRAINT IF EXISTS tareas_planeacion_meses_check;
ALTER TABLE public.tareas_planeacion ADD CONSTRAINT tareas_planeacion_meses_check
  CHECK (cardinality(meses) > 0 AND meses <@ ARRAY[1,2,3,4,5,6,7,8,9,10,11,12]);

-- -----------------------------------------------------------------------------
-- Meses y fechas siempre de acuerdo. Mandan los meses, salvo que solo cambien
-- las fechas (frontend anterior).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tareas_sincronizar_meses()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_año integer;
  mandan_meses boolean;
BEGIN
  SELECT pe.año INTO v_año
  FROM public.actividades_planeacion a
  JOIN public.estrategias_planeacion e ON e.id = a.estrategia_id
  JOIN public.proyectos_planeacion  pr ON pr.id = e.proyecto_id
  JOIN public.periodos_planeacion   pe ON pe.id = pr.periodo_id
  WHERE a.id = NEW.actividad_id;

  IF TG_OP = 'INSERT' THEN
    mandan_meses := NEW.meses IS NOT NULL;
  ELSE
    mandan_meses := NEW.meses IS DISTINCT FROM OLD.meses;
    IF NOT mandan_meses AND NEW.fecha_inicio = OLD.fecha_inicio AND NEW.fecha_fin = OLD.fecha_fin THEN
      RETURN NEW;
    END IF;
  END IF;

  IF NOT mandan_meses THEN
    NEW.meses := public.meses_de_fechas(NEW.fecha_inicio, NEW.fecha_fin, v_año);
    RETURN NEW;
  END IF;

  -- Un valor inválido no se toca: lo rechaza el CHECK de la columna.
  IF cardinality(NEW.meses) > 0 AND NEW.meses <@ ARRAY[1,2,3,4,5,6,7,8,9,10,11,12] THEN
    NEW.meses := ARRAY(SELECT DISTINCT m FROM unnest(NEW.meses) AS m ORDER BY m);
    NEW.fecha_inicio := make_date(v_año, NEW.meses[1], 1);
    NEW.fecha_fin := (make_date(v_año, NEW.meses[cardinality(NEW.meses)], 1) + interval '1 month - 1 day')::date;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tareas_sincronizar_meses ON public.tareas_planeacion;
CREATE TRIGGER tareas_sincronizar_meses
  BEFORE INSERT OR UPDATE OF meses, fecha_inicio, fecha_fin ON public.tareas_planeacion
  FOR EACH ROW EXECUTE FUNCTION public.tareas_sincronizar_meses();

-- -----------------------------------------------------------------------------
-- Proyectado. `esperado_tarea_operativa` (00011) es la única fórmula.
-- p_mes = 0 significa que el año aún no empieza.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.calcular_proyectado_actividad(p_actividad_id uuid, p_año integer, p_mes integer DEFAULT 12)
RETURNS numeric LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(avg(public.esperado_tarea_operativa(t.meses,
           CASE WHEN p_año > pe.año THEN 12 WHEN p_año < pe.año THEN 0 ELSE p_mes END)), 0)::numeric(5,2)
  FROM public.tareas_planeacion t
  JOIN public.actividades_planeacion a ON a.id = t.actividad_id
  JOIN public.estrategias_planeacion e ON e.id = a.estrategia_id
  JOIN public.proyectos_planeacion  pr ON pr.id = e.proyecto_id
  JOIN public.periodos_planeacion   pe ON pe.id = pr.periodo_id
  WHERE t.actividad_id = p_actividad_id;
$$;

CREATE OR REPLACE FUNCTION public.calcular_proyectado_estrategia(p_estrategia_id uuid, p_año integer, p_mes integer DEFAULT 12)
RETURNS numeric LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE WHEN coalesce(sum(a.ponderacion), 0) = 0 THEN 0
    ELSE sum(public.calcular_proyectado_actividad(a.id, p_año, p_mes) * a.ponderacion) / sum(a.ponderacion)
  END::numeric(5,2)
  FROM public.actividades_planeacion a
  WHERE a.estrategia_id = p_estrategia_id;
$$;

CREATE OR REPLACE FUNCTION public.calcular_proyectado_proyecto(p_proyecto_id uuid, p_año integer, p_mes integer DEFAULT 12)
RETURNS numeric LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE WHEN coalesce(sum(e.ponderacion), 0) = 0 THEN 0
    ELSE sum(public.calcular_proyectado_estrategia(e.id, p_año, p_mes) * e.ponderacion) / sum(e.ponderacion)
  END::numeric(5,2)
  FROM public.estrategias_planeacion e
  WHERE e.proyecto_id = p_proyecto_id;
$$;

CREATE OR REPLACE FUNCTION public.calcular_proyectado_proceso(p_periodo_id uuid, p_año integer, p_mes integer DEFAULT 12)
RETURNS numeric LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE WHEN coalesce(sum(p.ponderacion), 0) = 0 THEN 0
    ELSE sum(public.calcular_proyectado_proyecto(p.id, p_año, p_mes) * p.ponderacion) / sum(p.ponderacion)
  END::numeric(5,2)
  FROM public.proyectos_planeacion p
  WHERE p.periodo_id = p_periodo_id;
$$;

-- El cálculo por días ya no lo usa nadie.
DROP FUNCTION IF EXISTS public.porcentaje_proyectado(date, date, integer, integer);

-- -----------------------------------------------------------------------------
-- Excel de seguimiento: se añade `meses` (cambiar las columnas exige recrearla)
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_seguimientos_completo_excel(integer);
CREATE FUNCTION public.get_seguimientos_completo_excel(p_año integer)
RETURNS TABLE (
  proceso text, proyecto text, ponderacion_proyecto numeric,
  estrategia text, ponderacion_estrategia numeric, resultado_esperado text,
  actividad text, meta_actividad text, ponderacion_actividad numeric,
  tarea text, objetivo_tarea text, meta_tarea text, recursos text,
  fecha_inicio date, fecha_fin date, meses integer[], responsables_ids uuid[],
  mes integer, fecha_avance date, descripcion_avance text, medicion_avance numeric,
  alertas text, revision_direccion text, seguimiento_id uuid, tarea_id uuid
) LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT
    pe.proceso, pp.nombre, pp.ponderacion,
    ep.nombre, ep.ponderacion, coalesce(ep.resultado_esperado, ''),
    ap.descripcion, coalesce(ap.meta, ''), ap.ponderacion,
    tp.descripcion, coalesce(tp.objetivo, ''), coalesce(tp.meta, ''), coalesce(tp.recursos, ''),
    tp.fecha_inicio, tp.fecha_fin, tp.meses, tp.responsables_ids,
    st.mes, st.fecha_avance, coalesce(st.descripcion_avance, ''), coalesce(st.medicion_avance, 0),
    coalesce(st.alertas, ''), coalesce(st.revision_direccion, ''), st.id, tp.id
  FROM public.periodos_planeacion pe
  JOIN public.proyectos_planeacion pp   ON pp.periodo_id    = pe.id
  JOIN public.estrategias_planeacion ep ON ep.proyecto_id   = pp.id
  JOIN public.actividades_planeacion ap ON ap.estrategia_id = ep.id
  JOIN public.tareas_planeacion tp      ON tp.actividad_id  = ap.id
  JOIN public.seguimiento_tareas st     ON st.tarea_id      = tp.id
  WHERE pe.año = p_año AND st.año = p_año
  ORDER BY pe.proceso, pp.nombre, ep.nombre, ap.descripcion, tp.descripcion, st.mes, st.fecha_avance;
$$;

-- -----------------------------------------------------------------------------
-- Permisos de ejecución
-- -----------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.tareas_sincronizar_meses(), public.meses_de_fechas(date, date, integer)
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.calcular_proyectado_actividad(uuid, integer, integer),
  public.get_seguimientos_completo_excel(integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.calcular_proyectado_actividad(uuid, integer, integer),
  public.get_seguimientos_completo_excel(integer)
  TO authenticated;
