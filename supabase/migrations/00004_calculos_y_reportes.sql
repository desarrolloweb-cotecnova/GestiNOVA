-- =============================================================================
-- GestiNOVA — 00004 Cálculo de ejecución / proyectado y funciones de reportes
-- =============================================================================
-- Ejecución:
--   Tarea      = suma de las mediciones de avance del año hasta el mes de corte
--                (tope 100 %).
--   Actividad  = promedio simple de sus tareas.
--   Estrategia = promedio ponderado de sus actividades.
--   Proyecto   = promedio ponderado de sus estrategias.
--   Proceso    = promedio ponderado de sus proyectos (periodo del proceso).
-- Proyectado: % de días transcurridos entre la primera fecha de inicio y la
--   última fecha de fin de las tareas, al último día del mes de corte.
--
-- Son SECURITY INVOKER: respetan RLS, así que solo devuelven datos a usuarios
-- activos con doble factor (en el sistema anterior eran SECURITY DEFINER y
-- ejecutables por cualquiera).
-- =============================================================================

CREATE OR REPLACE FUNCTION public.calcular_ejecucion_tarea(p_tarea_id uuid, p_año integer, p_mes integer DEFAULT 12)
RETURNS numeric LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT LEAST(100, coalesce(sum(medicion_avance), 0))::numeric(5,2)
  FROM public.seguimiento_tareas
  WHERE tarea_id = p_tarea_id AND año = p_año AND mes <= p_mes;
$$;

CREATE OR REPLACE FUNCTION public.calcular_ejecucion_actividad(p_actividad_id uuid, p_año integer, p_mes integer DEFAULT 12)
RETURNS numeric LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(avg(public.calcular_ejecucion_tarea(t.id, p_año, p_mes)), 0)::numeric(5,2)
  FROM public.tareas_planeacion t
  WHERE t.actividad_id = p_actividad_id;
$$;

CREATE OR REPLACE FUNCTION public.calcular_ejecucion_estrategia(p_estrategia_id uuid, p_año integer, p_mes integer DEFAULT 12)
RETURNS numeric LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE WHEN coalesce(sum(a.ponderacion), 0) = 0 THEN 0
    ELSE sum(public.calcular_ejecucion_actividad(a.id, p_año, p_mes) * a.ponderacion) / sum(a.ponderacion)
  END::numeric(5,2)
  FROM public.actividades_planeacion a
  WHERE a.estrategia_id = p_estrategia_id;
$$;

CREATE OR REPLACE FUNCTION public.calcular_ejecucion_proyecto(p_proyecto_id uuid, p_año integer, p_mes integer DEFAULT 12)
RETURNS numeric LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE WHEN coalesce(sum(e.ponderacion), 0) = 0 THEN 0
    ELSE sum(public.calcular_ejecucion_estrategia(e.id, p_año, p_mes) * e.ponderacion) / sum(e.ponderacion)
  END::numeric(5,2)
  FROM public.estrategias_planeacion e
  WHERE e.proyecto_id = p_proyecto_id;
$$;

CREATE OR REPLACE FUNCTION public.calcular_ejecucion_proceso(p_periodo_id uuid, p_año integer, p_mes integer DEFAULT 12)
RETURNS numeric LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE WHEN coalesce(sum(p.ponderacion), 0) = 0 THEN 0
    ELSE sum(public.calcular_ejecucion_proyecto(p.id, p_año, p_mes) * p.ponderacion) / sum(p.ponderacion)
  END::numeric(5,2)
  FROM public.proyectos_planeacion p
  WHERE p.periodo_id = p_periodo_id;
$$;

-- Total registrado en un mes concreto
CREATE OR REPLACE FUNCTION public.calcular_total_mensual_tarea(p_tarea_id uuid, p_mes integer, p_año integer)
RETURNS numeric LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(sum(medicion_avance), 0)::numeric(5,2)
  FROM public.seguimiento_tareas
  WHERE tarea_id = p_tarea_id AND mes = p_mes AND año = p_año;
$$;

CREATE OR REPLACE FUNCTION public.calcular_total_mensual(p_actividad_id uuid, p_mes integer, p_año integer)
RETURNS numeric LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(sum(s.medicion_avance), 0)::numeric(5,2)
  FROM public.seguimiento_tareas s
  JOIN public.tareas_planeacion t ON t.id = s.tarea_id
  WHERE t.actividad_id = p_actividad_id AND s.mes = p_mes AND s.año = p_año;
$$;

-- -----------------------------------------------------------------------------
-- Proyectado (avance esperado según el calendario de las tareas)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.porcentaje_proyectado(p_inicio date, p_fin date, p_año integer, p_mes integer)
RETURNS numeric LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  corte date := (make_date(p_año, p_mes, 1) + interval '1 month' - interval '1 day')::date;
BEGIN
  IF p_inicio IS NULL OR p_fin IS NULL OR corte < p_inicio THEN
    RETURN 0;
  END IF;
  IF corte >= p_fin THEN
    RETURN 100;
  END IF;
  RETURN round(((corte - p_inicio + 1)::numeric / (p_fin - p_inicio + 1)::numeric) * 100, 2);
END;
$$;

CREATE OR REPLACE FUNCTION public.calcular_proyectado_estrategia(p_estrategia_id uuid, p_año integer, p_mes integer DEFAULT 12)
RETURNS numeric LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT public.porcentaje_proyectado(min(t.fecha_inicio), max(t.fecha_fin), p_año, p_mes)
  FROM public.actividades_planeacion a
  JOIN public.tareas_planeacion t ON t.actividad_id = a.id
  WHERE a.estrategia_id = p_estrategia_id;
$$;

CREATE OR REPLACE FUNCTION public.calcular_proyectado_proyecto(p_proyecto_id uuid, p_año integer, p_mes integer DEFAULT 12)
RETURNS numeric LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT public.porcentaje_proyectado(min(t.fecha_inicio), max(t.fecha_fin), p_año, p_mes)
  FROM public.estrategias_planeacion e
  JOIN public.actividades_planeacion a ON a.estrategia_id = e.id
  JOIN public.tareas_planeacion t ON t.actividad_id = a.id
  WHERE e.proyecto_id = p_proyecto_id;
$$;

CREATE OR REPLACE FUNCTION public.calcular_proyectado_proceso(p_periodo_id uuid, p_año integer, p_mes integer DEFAULT 12)
RETURNS numeric LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT public.porcentaje_proyectado(min(t.fecha_inicio), max(t.fecha_fin), p_año, p_mes)
  FROM public.proyectos_planeacion p
  JOIN public.estrategias_planeacion e ON e.proyecto_id = p.id
  JOIN public.actividades_planeacion a ON a.estrategia_id = e.id
  JOIN public.tareas_planeacion t ON t.actividad_id = a.id
  WHERE p.periodo_id = p_periodo_id;
$$;

-- -----------------------------------------------------------------------------
-- Reportes
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_proceso_ejecucion_reporte(p_año integer, p_mes integer DEFAULT 12)
RETURNS TABLE (
  periodo_id uuid, proceso_nombre text, eje text, macroproceso text,
  porcentaje_ejecucion numeric, porcentaje_proyectado numeric
) LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT
    pe.id,
    pr.nombre,
    pr.eje,
    pr.macroproceso,
    public.calcular_ejecucion_proceso(pe.id, p_año, p_mes),
    public.calcular_proyectado_proceso(pe.id, p_año, p_mes)
  FROM public.periodos_planeacion pe
  JOIN public.procesos pr ON pr.id = pe.proceso_id
  WHERE pe.año = p_año
  ORDER BY pr.orden, pr.nombre;
$$;

CREATE OR REPLACE FUNCTION public.get_proyectos_by_proceso(p_proceso_nombre text, p_año integer, p_mes integer DEFAULT 12)
RETURNS TABLE (
  proyecto_id uuid, proyecto_nombre text, ponderacion numeric,
  porcentaje_ejecucion numeric, porcentaje_proyectado numeric
) LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT
    pp.id, pp.nombre, pp.ponderacion,
    public.calcular_ejecucion_proyecto(pp.id, p_año, p_mes),
    public.calcular_proyectado_proyecto(pp.id, p_año, p_mes)
  FROM public.periodos_planeacion pe
  JOIN public.proyectos_planeacion pp ON pp.periodo_id = pe.id
  WHERE pe.proceso = p_proceso_nombre AND pe.año = p_año
  ORDER BY pp.created_at, pp.nombre;
$$;

CREATE OR REPLACE FUNCTION public.get_estrategias_by_proyecto_reporte(p_proyecto_id uuid, p_año integer, p_mes integer DEFAULT 12)
RETURNS TABLE (
  estrategia_id uuid, estrategia_nombre text, ponderacion numeric, resultado_esperado text,
  porcentaje_ejecucion numeric, porcentaje_proyectado numeric
) LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT
    e.id, e.nombre, e.ponderacion, coalesce(e.resultado_esperado, ''),
    public.calcular_ejecucion_estrategia(e.id, p_año, p_mes),
    public.calcular_proyectado_estrategia(e.id, p_año, p_mes)
  FROM public.estrategias_planeacion e
  WHERE e.proyecto_id = p_proyecto_id
  ORDER BY e.created_at, e.nombre;
$$;

CREATE OR REPLACE FUNCTION public.get_seguimientos_completo_excel(p_año integer)
RETURNS TABLE (
  proceso text, proyecto text, ponderacion_proyecto numeric,
  estrategia text, ponderacion_estrategia numeric, resultado_esperado text,
  actividad text, meta_actividad text, ponderacion_actividad numeric,
  tarea text, objetivo_tarea text, meta_tarea text, recursos text,
  fecha_inicio date, fecha_fin date, responsables_ids uuid[],
  mes integer, fecha_avance date, descripcion_avance text, medicion_avance numeric,
  alertas text, revision_direccion text, seguimiento_id uuid, tarea_id uuid
) LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT
    pe.proceso, pp.nombre, pp.ponderacion,
    ep.nombre, ep.ponderacion, coalesce(ep.resultado_esperado, ''),
    ap.descripcion, coalesce(ap.meta, ''), ap.ponderacion,
    tp.descripcion, coalesce(tp.objetivo, ''), coalesce(tp.meta, ''), coalesce(tp.recursos, ''),
    tp.fecha_inicio, tp.fecha_fin, tp.responsables_ids,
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
-- Permisos: solo usuarios autenticados (RLS hace el resto)
-- -----------------------------------------------------------------------------
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'calcular_ejecucion_tarea(uuid,integer,integer)',
    'calcular_ejecucion_actividad(uuid,integer,integer)',
    'calcular_ejecucion_estrategia(uuid,integer,integer)',
    'calcular_ejecucion_proyecto(uuid,integer,integer)',
    'calcular_ejecucion_proceso(uuid,integer,integer)',
    'calcular_total_mensual_tarea(uuid,integer,integer)',
    'calcular_total_mensual(uuid,integer,integer)',
    'porcentaje_proyectado(date,date,integer,integer)',
    'calcular_proyectado_estrategia(uuid,integer,integer)',
    'calcular_proyectado_proyecto(uuid,integer,integer)',
    'calcular_proyectado_proceso(uuid,integer,integer)',
    'get_proceso_ejecucion_reporte(integer,integer)',
    'get_proyectos_by_proceso(text,integer,integer)',
    'get_estrategias_by_proyecto_reporte(uuid,integer,integer)',
    'get_seguimientos_completo_excel(integer)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;
