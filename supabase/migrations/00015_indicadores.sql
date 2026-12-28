-- =============================================================================
-- 00015 · Indicadores institucionales
-- =============================================================================
-- Problema: los indicadores se llevan en SIMEG, donde registrar un periodo exige
--   entrar a cada variable, digitar fechas a mano, volver a «Resultado» a poner
--   meta y etiqueta y a «Análisis» a elegir de nuevo el periodo.
-- Decisión: dos tablas. La ficha (`indicadores`) y una sola fila por periodo
--   (`mediciones_indicador`) con los datos, la meta y el análisis.
--   - La etiqueta y las fechas del periodo salen de la frecuencia: nadie las digita.
--   - El resultado y el cumplimiento los calcula la base de datos.
--   - Cada medición guarda SU meta: cambiar la de la ficha no altera la historia.
--   - `cierres_indicadores` congela un semestre completo (p. ej. 2023-1).
--   - Un periodo puede quedar en «No aplica» (p. ej. la proporción de accidentes
--     mortales cuando no hubo accidentes): tiene análisis, pero no resultado.
-- Permisos (decisión de Rectoría, 2026-12-28): administran el módulo (fichas,
--   metas, responsables, importar, cierres) el Rector, el Admin General y el líder
--   de Gestión de Calidad. Datos y análisis: además, el responsable del indicador
--   y el líder de su proceso. Consultar, todos.
-- Carga desde archivo: `importar_indicadores`, todo o nada, se puede repetir.
-- Cómo ejecutarla: `npx supabase db push` o pegarla en el SQL Editor. Idempotente.
--   Debe aplicarse ANTES de publicar el frontend que la usa.

-- -----------------------------------------------------------------------------
-- 1. Funciones de cálculo (las usan los CHECK y los triggers)
-- -----------------------------------------------------------------------------
-- Las mismas fórmulas están en src/lib/indicadores.ts (vista previa del
-- formulario): si cambia una, cambiar la otra.
CREATE OR REPLACE FUNCTION public.periodos_por_frecuencia(p_frecuencia text)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE p_frecuencia
    WHEN 'mensual' THEN 12 WHEN 'bimestral' THEN 6 WHEN 'trimestral' THEN 4
    WHEN 'cuatrimestral' THEN 3 WHEN 'semestral' THEN 2 WHEN 'anual' THEN 1 END;
$$;

CREATE OR REPLACE FUNCTION public.calcular_resultado_indicador(p_formula text, p_valores numeric[])
RETURNS numeric LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
BEGIN
  IF p_formula IN ('porcentaje', 'razon', 'variacion') AND p_valores[2] = 0 THEN
    RAISE EXCEPTION 'El segundo dato no puede ser 0: es el divisor de la fórmula';
  END IF;
  RETURN round(CASE p_formula
    WHEN 'valor'      THEN p_valores[1]
    WHEN 'porcentaje' THEN p_valores[1] * 100 / p_valores[2]
    WHEN 'razon'      THEN p_valores[1] / p_valores[2]
    WHEN 'variacion'  THEN (p_valores[1] - p_valores[2]) * 100 / p_valores[2]
    WHEN 'diferencia' THEN p_valores[1] - p_valores[2]
    WHEN 'suma'       THEN (SELECT sum(v) FROM unnest(p_valores) AS v)
    WHEN 'promedio'   THEN (SELECT avg(v) FROM unnest(p_valores) AS v)
  END, 4);
END;
$$;

-- Tope 100: superar una meta no debe tapar, en el promedio, el atraso de otra.
CREATE OR REPLACE FUNCTION public.cumplimiento_indicador(p_sentido text, p_meta numeric, p_resultado numeric)
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE
    WHEN p_sentido = 'mayor' AND p_resultado >= p_meta THEN 100
    WHEN p_sentido = 'menor' AND p_resultado <= p_meta THEN 100
    WHEN p_meta <= 0 OR p_resultado <= 0 THEN 0
    WHEN p_sentido = 'mayor' THEN round(100 * p_resultado / p_meta, 1)
    ELSE round(100 * p_meta / p_resultado, 1)
  END;
$$;

-- -----------------------------------------------------------------------------
-- 2. Tablas
-- -----------------------------------------------------------------------------
-- El líder de este proceso administra los indicadores. Es una marca y no una
-- comparación con el nombre, porque el nombre se edita en Configuración.
ALTER TABLE public.procesos ADD COLUMN IF NOT EXISTS administra_indicadores boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.procesos.administra_indicadores IS 'El líder de este proceso administra el módulo Indicadores.';
UPDATE public.procesos SET administra_indicadores = true
WHERE nombre LIKE '% - Gestión de Calidad'
  AND NOT EXISTS (SELECT 1 FROM public.procesos WHERE administra_indicadores);

CREATE SEQUENCE IF NOT EXISTS public.indicadores_codigo_seq;

CREATE TABLE IF NOT EXISTS public.indicadores (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Une la ficha con sus mediciones en el archivo de carga; si falta, IND-001…
  codigo          text NOT NULL UNIQUE CHECK (codigo <> ''),
  proceso_id      uuid NOT NULL REFERENCES public.procesos(id) ON DELETE RESTRICT,
  nombre          text NOT NULL CHECK (btrim(nombre) <> ''),
  descripcion     text,
  proposito       text,
  formula         text NOT NULL CHECK (formula IN
                    ('valor', 'porcentaje', 'razon', 'variacion', 'diferencia', 'suma', 'promedio')),
  variables       text[] NOT NULL,
  unidad          text NOT NULL DEFAULT '%',
  sentido         text NOT NULL DEFAULT 'mayor' CHECK (sentido IN ('mayor', 'menor')),
  frecuencia      text NOT NULL CHECK (public.periodos_por_frecuencia(frecuencia) IS NOT NULL),
  meta            numeric NOT NULL CHECK (meta NOT IN ('NaN', 'Infinity', '-Infinity')),
  -- NULL si se elimina la cuenta o si, al importar, la persona aún no tiene cuenta.
  responsable_id  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  vigencia_inicio date NOT NULL,
  vigencia_fin    date CHECK (vigencia_fin >= vigencia_inicio),
  activo          boolean NOT NULL DEFAULT true,
  created_by      uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT indicadores_variables_formula CHECK (CASE
    WHEN formula = 'valor' THEN cardinality(variables) = 1
    WHEN formula IN ('suma', 'promedio') THEN cardinality(variables) BETWEEN 2 AND 6
    ELSE cardinality(variables) = 2 END)
);
COMMENT ON COLUMN public.indicadores.variables IS 'Nombres de los datos, en el orden de la fórmula (el divisor es el segundo).';
COMMENT ON COLUMN public.indicadores.meta IS 'Meta de las mediciones NUEVAS; cada medición conserva la suya.';

CREATE TABLE IF NOT EXISTS public.mediciones_indicador (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  indicador_id   uuid NOT NULL REFERENCES public.indicadores(id) ON DELETE CASCADE,
  año            integer NOT NULL CHECK (año BETWEEN 2000 AND 2100),
  periodo        integer NOT NULL CHECK (periodo BETWEEN 1 AND 12),
  -- Semestre en que termina el periodo; lo pone el trigger y decide el cierre.
  semestre       integer NOT NULL CHECK (semestre IN (1, 2)),
  valores        numeric[] NOT NULL,
  meta           numeric NOT NULL CHECK (meta NOT IN ('NaN', 'Infinity', '-Infinity')),
  -- «No aplica»: no hubo qué medir. Sin datos ni resultado; no cuenta en el semáforo.
  no_aplica      boolean NOT NULL DEFAULT false,
  resultado      numeric,
  cumplimiento   numeric,
  interpretacion text,
  observaciones  text,
  acciones       text,
  -- Texto y no llave: el histórico trae responsables que no tienen cuenta.
  analista       text,
  -- Solo http(s): se muestra como <a href> y no debe admitir `javascript:`
  soporte        text CHECK (soporte ~* '^https?://'),
  created_by     uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (indicador_id, año, periodo),
  CHECK (no_aplica = (resultado IS NULL) AND no_aplica = (cumplimiento IS NULL))
);

CREATE TABLE IF NOT EXISTS public.cierres_indicadores (
  año         integer NOT NULL CHECK (año BETWEEN 2000 AND 2100),
  semestre    integer NOT NULL CHECK (semestre IN (1, 2)),
  cerrado_por uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  cerrado_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (año, semestre)
);

CREATE INDEX IF NOT EXISTS indicadores_proceso_idx     ON public.indicadores (proceso_id);
CREATE INDEX IF NOT EXISTS indicadores_responsable_idx ON public.indicadores (responsable_id);
CREATE INDEX IF NOT EXISTS mediciones_indicador_año_idx ON public.mediciones_indicador (año, semestre);

-- -----------------------------------------------------------------------------
-- 3. Autorización
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.es_admin_indicadores()
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT public.es_acceso_total()
      OR (public.tiene_rol(ARRAY['lider'])
          AND EXISTS (SELECT 1 FROM public.procesos WHERE id = public.mi_proceso_id() AND administra_indicadores));
$$;

CREATE OR REPLACE FUNCTION public.puede_registrar_medicion(p_indicador_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.usuario_activo() AND EXISTS (
    SELECT 1 FROM public.indicadores i
    WHERE i.id = p_indicador_id
      AND (i.responsable_id = auth.uid()
           OR public.es_admin_indicadores()
           OR (public.tiene_rol(ARRAY['lider']) AND i.proceso_id = public.mi_proceso_id()))
  );
$$;

-- -----------------------------------------------------------------------------
-- 4. Triggers
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.indicadores_validar()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.codigo := upper(btrim(coalesce(NEW.codigo, '')));
  -- Un código importado puede coincidir con el consecutivo: se salta.
  WHILE NEW.codigo = '' LOOP
    NEW.codigo := 'IND-' || lpad(nextval('public.indicadores_codigo_seq')::text, 3, '0');
    IF EXISTS (SELECT 1 FROM public.indicadores WHERE codigo = NEW.codigo) THEN
      NEW.codigo := '';
    END IF;
  END LOOP;

  NEW.variables := ARRAY(SELECT btrim(coalesce(v, '')) FROM unnest(NEW.variables) WITH ORDINALITY AS t(v, n) ORDER BY n);
  IF '' = ANY (NEW.variables) THEN
    RAISE EXCEPTION 'Escribe el nombre de todos los datos de la fórmula';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL THEN NEW.created_by := auth.uid(); END IF;
    RETURN NEW;
  END IF;

  IF auth.uid() IS NOT NULL THEN NEW.created_by := OLD.created_by; END IF;
  -- El número del periodo y los valores guardados dependen de estos dos datos.
  IF (NEW.frecuencia <> OLD.frecuencia OR cardinality(NEW.variables) <> cardinality(OLD.variables))
     AND EXISTS (SELECT 1 FROM public.mediciones_indicador WHERE indicador_id = NEW.id) THEN
    RAISE EXCEPTION 'El indicador ya tiene mediciones: no se puede cambiar la frecuencia ni el número de datos. Desactívalo y crea uno nuevo';
  END IF;
  IF (NEW.formula <> OLD.formula OR NEW.sentido <> OLD.sentido)
     AND EXISTS (SELECT 1 FROM public.mediciones_indicador m
                 JOIN public.cierres_indicadores c USING (año, semestre) WHERE m.indicador_id = NEW.id) THEN
    RAISE EXCEPTION 'El indicador tiene mediciones en semestres cerrados: no se puede cambiar la fórmula ni el sentido';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS indicadores_validar ON public.indicadores;
CREATE TRIGGER indicadores_validar
  BEFORE INSERT OR UPDATE ON public.indicadores
  FOR EACH ROW EXECUTE FUNCTION public.indicadores_validar();

DROP TRIGGER IF EXISTS indicadores_updated_at ON public.indicadores;
CREATE TRIGGER indicadores_updated_at
  BEFORE UPDATE ON public.indicadores
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Tras corregir la fórmula o el sentido, vuelve a calcular lo ya registrado.
CREATE OR REPLACE FUNCTION public.indicadores_recalcular()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.mediciones_indicador SET valores = valores WHERE indicador_id = NEW.id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS indicadores_recalcular ON public.indicadores;
CREATE TRIGGER indicadores_recalcular
  AFTER UPDATE ON public.indicadores
  FOR EACH ROW WHEN (NEW.formula <> OLD.formula OR NEW.sentido <> OLD.sentido)
  EXECUTE FUNCTION public.indicadores_recalcular();

CREATE OR REPLACE FUNCTION public.notificar_indicador_asignado()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.responsable_id IS NULL OR NEW.responsable_id IS NOT DISTINCT FROM auth.uid()
     OR (TG_OP = 'UPDATE' AND NEW.responsable_id IS NOT DISTINCT FROM OLD.responsable_id)
     -- La carga masiva no debe llenar la campana de avisos.
     OR current_setting('gestinova.importando', true) = '1' THEN
    RETURN NEW;
  END IF;
  INSERT INTO public.notificaciones (user_id, tipo, titulo, mensaje, link)
  VALUES (NEW.responsable_id, 'indicador_asignado', 'Nuevo indicador a tu cargo',
          format('Eres responsable de registrar el indicador "%s" (%s).', left(NEW.nombre, 140), NEW.frecuencia),
          '/panel/indicadores/' || NEW.id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS indicadores_notificar ON public.indicadores;
CREATE TRIGGER indicadores_notificar
  AFTER INSERT OR UPDATE OF responsable_id ON public.indicadores
  FOR EACH ROW EXECUTE FUNCTION public.notificar_indicador_asignado();

CREATE OR REPLACE FUNCTION public.mediciones_indicador_validar()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  ind     public.indicadores;
  n       integer;
  inicio  date;
  fin     date;
  importa boolean := coalesce(current_setting('gestinova.importando', true), '') = '1';
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT * INTO ind FROM public.indicadores WHERE id = NEW.indicador_id;
    n := public.periodos_por_frecuencia(ind.frecuencia);
    IF NEW.periodo > n THEN
      RAISE EXCEPTION 'El periodo % no existe: un indicador % tiene % por año', NEW.periodo, ind.frecuencia, n;
    END IF;
    inicio := make_date(NEW.año, (NEW.periodo - 1) * 12 / n + 1, 1);
    fin := (inicio + make_interval(months => 12 / n))::date - 1;
    IF inicio > (now() AT TIME ZONE 'America/Bogota')::date THEN
      RAISE EXCEPTION 'Ese periodo aún no ha comenzado';
    END IF;
    IF fin < ind.vigencia_inicio OR inicio > ind.vigencia_fin THEN
      RAISE EXCEPTION 'Ese periodo está fuera de la vigencia del indicador';
    END IF;
    NEW.semestre := CASE WHEN extract(month FROM fin) <= 6 THEN 1 ELSE 2 END;
  END IF;

  -- Con sesión de usuario, un semestre cerrado no se toca (tampoco al eliminar
  -- el indicador). Sin sesión es el servidor: p. ej. al borrar la cuenta del autor.
  IF auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.cierres_indicadores c
    WHERE (TG_OP <> 'DELETE' AND (c.año, c.semestre) = (NEW.año, NEW.semestre))
       OR (TG_OP <> 'INSERT' AND (c.año, c.semestre) = (OLD.año, OLD.semestre))
  ) THEN
    RAISE EXCEPTION 'El semestre está cerrado; quien administra los indicadores debe reabrirlo para cambiar sus datos';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF (NEW.indicador_id, NEW.año, NEW.periodo) IS DISTINCT FROM (OLD.indicador_id, OLD.año, OLD.periodo) THEN
      RAISE EXCEPTION 'No se puede cambiar el indicador ni el periodo de una medición';
    END IF;
    SELECT * INTO ind FROM public.indicadores WHERE id = NEW.indicador_id;
    NEW.semestre := OLD.semestre;
  END IF;

  IF NEW.no_aplica THEN
    NEW.valores := '{}';
  ELSIF cardinality(NEW.valores) <> cardinality(ind.variables) OR array_position(NEW.valores, NULL) IS NOT NULL
     OR NEW.valores && ARRAY['NaN', 'Infinity', '-Infinity']::numeric[] THEN
    RAISE EXCEPTION 'Escribe un número en cada uno de los % datos del indicador', cardinality(ind.variables);
  END IF;

  -- La meta la fija quien administra el módulo: quien registra el dato no se la ajusta.
  IF TG_OP = 'INSERT' THEN
    IF NEW.meta IS NULL OR (auth.uid() IS NOT NULL AND NOT public.es_admin_indicadores()) THEN
      NEW.meta := ind.meta;
    END IF;
  ELSIF auth.uid() IS NOT NULL AND NOT public.es_admin_indicadores() THEN
    NEW.meta := OLD.meta;
  END IF;

  IF auth.uid() IS NOT NULL THEN
    NEW.created_by := CASE WHEN TG_OP = 'INSERT' THEN auth.uid() ELSE OLD.created_by END;
    IF NOT importa THEN
      IF TG_OP = 'UPDATE' AND (NEW.interpretacion, NEW.observaciones, NEW.acciones)
           IS NOT DISTINCT FROM (OLD.interpretacion, OLD.observaciones, OLD.acciones) THEN
        NEW.analista := OLD.analista;
      ELSIF coalesce(NEW.interpretacion, NEW.observaciones, NEW.acciones) IS NULL THEN
        NEW.analista := NULL;
      ELSE
        NEW.analista := (SELECT nombre_completo FROM public.profiles WHERE id = auth.uid());
      END IF;
    END IF;
  END IF;

  IF NEW.no_aplica THEN
    NEW.resultado := NULL;
    NEW.cumplimiento := NULL;
    RETURN NEW;
  END IF;
  NEW.resultado := public.calcular_resultado_indicador(ind.formula, NEW.valores);
  NEW.cumplimiento := public.cumplimiento_indicador(ind.sentido, NEW.meta, NEW.resultado);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS mediciones_indicador_validar ON public.mediciones_indicador;
CREATE TRIGGER mediciones_indicador_validar
  BEFORE INSERT OR UPDATE OR DELETE ON public.mediciones_indicador
  FOR EACH ROW EXECUTE FUNCTION public.mediciones_indicador_validar();

DROP TRIGGER IF EXISTS mediciones_indicador_updated_at ON public.mediciones_indicador;
CREATE TRIGGER mediciones_indicador_updated_at
  BEFORE UPDATE ON public.mediciones_indicador
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 5. Carga desde archivo
-- -----------------------------------------------------------------------------
-- El navegador lee el archivo y envía filas ya interpretadas. Todo en una
-- transacción: si una fila falla no se guarda ninguna. Lo existente se actualiza
-- por código (ficha) y por código + año + periodo (medición); una celda vacía no
-- borra el responsable, la meta del periodo, el análisis ni el soporte guardados.
-- SECURITY INVOKER: rigen las mismas políticas y triggers que en las pantallas.
CREATE OR REPLACE FUNCTION public.importar_indicadores(p_indicadores jsonb, p_mediciones jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  f        jsonb;
  v_id     uuid;
  n_ind    integer := 0;
  n_med    integer := 0;
BEGIN
  IF NOT public.es_admin_indicadores() THEN
    RAISE EXCEPTION 'Solo quien administra los indicadores puede importarlos';
  END IF;
  PERFORM set_config('gestinova.importando', '1', true);

  FOR f IN SELECT * FROM jsonb_array_elements(coalesce(p_indicadores, '[]'::jsonb)) LOOP
    BEGIN
      INSERT INTO public.indicadores AS i (codigo, proceso_id, nombre, descripcion, proposito, formula, variables,
        unidad, sentido, frecuencia, meta, responsable_id, vigencia_inicio, vigencia_fin, activo)
      VALUES (upper(btrim(f->>'codigo')), (f->>'proceso_id')::uuid, f->>'nombre', f->>'descripcion', f->>'proposito',
        f->>'formula', ARRAY(SELECT v FROM jsonb_array_elements_text(f->'variables') WITH ORDINALITY AS t(v, n) ORDER BY n),
        f->>'unidad', f->>'sentido', f->>'frecuencia', (f->>'meta')::numeric, (f->>'responsable_id')::uuid,
        (f->>'vigencia_inicio')::date, (f->>'vigencia_fin')::date, (f->>'activo')::boolean)
      ON CONFLICT (codigo) DO UPDATE SET
        proceso_id = EXCLUDED.proceso_id, nombre = EXCLUDED.nombre, descripcion = EXCLUDED.descripcion,
        proposito = EXCLUDED.proposito, formula = EXCLUDED.formula, variables = EXCLUDED.variables,
        unidad = EXCLUDED.unidad, sentido = EXCLUDED.sentido, frecuencia = EXCLUDED.frecuencia,
        meta = EXCLUDED.meta, responsable_id = coalesce(EXCLUDED.responsable_id, i.responsable_id),
        vigencia_inicio = EXCLUDED.vigencia_inicio, vigencia_fin = EXCLUDED.vigencia_fin, activo = EXCLUDED.activo;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Indicadores, fila % (%): %', f->>'fila', f->>'codigo', SQLERRM;
    END;
    n_ind := n_ind + 1;
  END LOOP;

  FOR f IN SELECT * FROM jsonb_array_elements(coalesce(p_mediciones, '[]'::jsonb)) LOOP
    BEGIN
      SELECT id INTO v_id FROM public.indicadores WHERE codigo = upper(btrim(f->>'codigo'));
      IF v_id IS NULL THEN
        RAISE EXCEPTION 'no existe un indicador con ese código';
      END IF;
      INSERT INTO public.mediciones_indicador AS m (indicador_id, año, periodo, valores, no_aplica, meta,
        interpretacion, observaciones, acciones, analista, soporte)
      VALUES (v_id, (f->>'año')::integer, (f->>'periodo')::integer,
        ARRAY(SELECT v::numeric FROM jsonb_array_elements_text(f->'valores') WITH ORDINALITY AS t(v, n) ORDER BY n),
        coalesce((f->>'no_aplica')::boolean, false),
        (f->>'meta')::numeric, f->>'interpretacion', f->>'observaciones', f->>'acciones', f->>'analista', f->>'soporte')
      ON CONFLICT (indicador_id, año, periodo) DO UPDATE SET
        valores = EXCLUDED.valores, no_aplica = EXCLUDED.no_aplica, meta = coalesce((f->>'meta')::numeric, m.meta),
        interpretacion = coalesce(EXCLUDED.interpretacion, m.interpretacion),
        observaciones = coalesce(EXCLUDED.observaciones, m.observaciones),
        acciones = coalesce(EXCLUDED.acciones, m.acciones),
        analista = coalesce(EXCLUDED.analista, m.analista), soporte = coalesce(EXCLUDED.soporte, m.soporte);
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Mediciones, fila % (%): %', f->>'fila', f->>'codigo', SQLERRM;
    END;
    n_med := n_med + 1;
  END LOOP;

  PERFORM set_config('gestinova.importando', '', true);
  RETURN jsonb_build_object('indicadores', n_ind, 'mediciones', n_med);
END;
$$;

-- Asignar en bloque: un solo aviso a la persona, no uno por indicador.
-- SECURITY DEFINER porque los clientes no pueden crear notificaciones.
CREATE OR REPLACE FUNCTION public.asignar_indicadores(p_ids uuid[], p_responsable_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n integer;
BEGIN
  IF NOT public.es_admin_indicadores() THEN
    RAISE EXCEPTION 'Solo quien administra los indicadores puede asignarlos';
  END IF;
  IF p_responsable_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_responsable_id AND activo) THEN
    RAISE EXCEPTION 'La persona no existe o su cuenta no está activa';
  END IF;

  PERFORM set_config('gestinova.importando', '1', true);
  UPDATE public.indicadores SET responsable_id = p_responsable_id
  WHERE id = ANY (p_ids) AND responsable_id IS DISTINCT FROM p_responsable_id;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM set_config('gestinova.importando', '', true);

  IF n > 0 AND p_responsable_id IS NOT NULL AND p_responsable_id <> auth.uid() THEN
    INSERT INTO public.notificaciones (user_id, tipo, titulo, mensaje, link)
    VALUES (p_responsable_id, 'indicador_asignado', 'Nuevos indicadores a tu cargo',
            format('Te asignaron %s para registrar sus datos y su análisis.',
                   CASE n WHEN 1 THEN '1 indicador' ELSE n || ' indicadores' END),
            '/panel/indicadores');
  END IF;
  RETURN n;
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. RLS
-- -----------------------------------------------------------------------------
ALTER TABLE public.indicadores          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mediciones_indicador ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cierres_indicadores  ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS indicadores_select ON public.indicadores;
CREATE POLICY indicadores_select ON public.indicadores
  FOR SELECT TO authenticated USING (public.usuario_activo());
DROP POLICY IF EXISTS indicadores_insert ON public.indicadores;
CREATE POLICY indicadores_insert ON public.indicadores
  FOR INSERT TO authenticated WITH CHECK (public.es_admin_indicadores());
DROP POLICY IF EXISTS indicadores_update ON public.indicadores;
CREATE POLICY indicadores_update ON public.indicadores
  FOR UPDATE TO authenticated
  USING (public.es_admin_indicadores()) WITH CHECK (public.es_admin_indicadores());
DROP POLICY IF EXISTS indicadores_delete ON public.indicadores;
CREATE POLICY indicadores_delete ON public.indicadores
  FOR DELETE TO authenticated
  USING (public.es_admin_indicadores());

DROP POLICY IF EXISTS mediciones_indicador_select ON public.mediciones_indicador;
CREATE POLICY mediciones_indicador_select ON public.mediciones_indicador
  FOR SELECT TO authenticated USING (public.usuario_activo());
DROP POLICY IF EXISTS mediciones_indicador_insert ON public.mediciones_indicador;
CREATE POLICY mediciones_indicador_insert ON public.mediciones_indicador
  FOR INSERT TO authenticated WITH CHECK (public.puede_registrar_medicion(indicador_id));
DROP POLICY IF EXISTS mediciones_indicador_update ON public.mediciones_indicador;
CREATE POLICY mediciones_indicador_update ON public.mediciones_indicador
  FOR UPDATE TO authenticated
  USING (public.puede_registrar_medicion(indicador_id)) WITH CHECK (public.puede_registrar_medicion(indicador_id));
DROP POLICY IF EXISTS mediciones_indicador_delete ON public.mediciones_indicador;
CREATE POLICY mediciones_indicador_delete ON public.mediciones_indicador
  FOR DELETE TO authenticated USING (public.puede_registrar_medicion(indicador_id));

-- Cerrar = crear la fila; reabrir = borrarla.
DROP POLICY IF EXISTS cierres_indicadores_select ON public.cierres_indicadores;
CREATE POLICY cierres_indicadores_select ON public.cierres_indicadores
  FOR SELECT TO authenticated USING (public.usuario_activo());
DROP POLICY IF EXISTS cierres_indicadores_insert ON public.cierres_indicadores;
CREATE POLICY cierres_indicadores_insert ON public.cierres_indicadores
  FOR INSERT TO authenticated WITH CHECK (public.es_admin_indicadores() AND cerrado_por = auth.uid());
DROP POLICY IF EXISTS cierres_indicadores_delete ON public.cierres_indicadores;
CREATE POLICY cierres_indicadores_delete ON public.cierres_indicadores
  FOR DELETE TO authenticated USING (public.es_admin_indicadores());

-- -----------------------------------------------------------------------------
-- 7. Permisos
-- -----------------------------------------------------------------------------
REVOKE ALL ON public.indicadores, public.mediciones_indicador, public.cierres_indicadores
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.indicadores, public.mediciones_indicador
  TO authenticated, service_role;
GRANT SELECT, INSERT, DELETE ON public.cierres_indicadores TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cierres_indicadores TO service_role;
REVOKE ALL ON SEQUENCE public.indicadores_codigo_seq FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.indicadores_validar(), public.indicadores_recalcular(),
  public.notificar_indicador_asignado(), public.mediciones_indicador_validar()
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.periodos_por_frecuencia(text),
  public.calcular_resultado_indicador(text, numeric[]), public.cumplimiento_indicador(text, numeric, numeric),
  public.es_admin_indicadores(), public.puede_registrar_medicion(uuid),
  public.importar_indicadores(jsonb, jsonb), public.asignar_indicadores(uuid[], uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.periodos_por_frecuencia(text),
  public.calcular_resultado_indicador(text, numeric[]), public.cumplimiento_indicador(text, numeric, numeric),
  public.es_admin_indicadores(), public.puede_registrar_medicion(uuid),
  public.importar_indicadores(jsonb, jsonb), public.asignar_indicadores(uuid[], uuid)
  TO authenticated, service_role;
