-- =============================================================================
-- 00014 · Evaluación de Desempeño
-- =============================================================================
-- Problema: la evaluación del personal se llevaba en formatos de Excel impresos
--   y firmados (instructivo de Talento Humano, versión 3 de 2023).
-- Decisión (Rectoría, 2026-12): un módulo propio con tres actas por persona:
--   1. Compromisos: Plan Operativo de Desempeño (3 a 5 compromisos), KPI (solo
--      jefes de área o proceso) y 1 a 5 potencialidades a desarrollar.
--   2. Evaluación intermedia: avance de compromisos y KPI a mitad de periodo.
--   3. Evaluación final: jefe inmediato (90°) + autoevaluación del colaborador
--      (coevaluación, 180°), nivel de desempeño y conclusiones.
--   El Plan Operativo de Desempeño NO se relaciona con los planes de acción ni
--   con los planes operativos (00011).
--
-- Privacidad: al contrario que el resto de GestiNOVA, aquí NO ve todo el mundo.
--   Una evaluación la ven el colaborador, su jefe inmediato, el líder del
--   proceso, Talento Humano y el Rector. El Admin General no.
--   "Talento Humano" es un permiso (profiles.gestiona_desempeno) y no un rol,
--   porque quien lo tiene suele ser además líder de su proceso. Solo lo da el Rector.
--
-- Cada acta: borrador → la firma el jefe (por_aceptar, contenido congelado) → la
--   acepta el colaborador → se abre la siguiente. `etapa`, `estado` y `resultado`
--   solo los cambia la función accion_acta_desempeno(): los clientes no tienen
--   permiso de UPDATE sobre esas columnas.
--
-- Idempotente. Ejecutar con: npx supabase db push, o pegándola en el SQL Editor.

-- -----------------------------------------------------------------------------
-- 1. Permiso de Talento Humano
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS gestiona_desempeno boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.profiles.gestiona_desempeno IS
  'Permiso de Talento Humano: administra la Evaluación de Desempeño. Solo lo cambia el Rector.';

-- La columna nueva va al final: CREATE OR REPLACE VIEW no permite intercalarla.
CREATE OR REPLACE VIEW public.perfiles_detalle
WITH (security_invoker = true) AS
SELECT
  p.id, p.email, p.nombre_completo, p.cargo, p.proceso_id, p.avatar_url,
  p.role, p.activo, p.created_at, p.updated_at,
  pr.nombre       AS proceso,
  pr.macroproceso AS macroproceso,
  pr.eje          AS eje,
  p.gestiona_desempeno
FROM public.profiles p
LEFT JOIN public.procesos pr ON pr.id = p.proceso_id;

-- Igual que en 00001, más la protección de gestiona_desempeno: el propio usuario
-- puede actualizar su perfil y el Admin General el de todos.
CREATE OR REPLACE FUNCTION public.proteger_campos_perfil()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Operaciones del backend (service_role / SQL directo) no se restringen.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT public.es_acceso_total() THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.activo IS DISTINCT FROM OLD.activo
       OR NEW.proceso_id IS DISTINCT FROM OLD.proceso_id
       OR NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'No tienes permisos para cambiar rol, estado, proceso o correo';
    END IF;
  END IF;

  IF NEW.gestiona_desempeno IS DISTINCT FROM OLD.gestiona_desempeno AND NOT public.es_rector() THEN
    RAISE EXCEPTION 'Solo el Rector asigna el permiso de Talento Humano';
  END IF;

  -- Nadie se quita a sí mismo el acceso total por accidente.
  IF NEW.id = auth.uid() AND OLD.role IN ('rector', 'admin')
     AND (NEW.role NOT IN ('rector', 'admin') OR NOT NEW.activo) THEN
    RAISE EXCEPTION 'No puedes quitarte tu propio rol de administración ni desactivarte';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.es_gestor_desempeno()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.usuario_activo() AND EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND (p.role = 'rector' OR p.gestiona_desempeno)
  );
$$;

-- Talento Humano no administra su propia evaluación: la gestiona el Rector.
CREATE OR REPLACE FUNCTION public.gestiona_evaluacion_de(p_evaluado uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT public.es_gestor_desempeno() AND p_evaluado IS DISTINCT FROM auth.uid();
$$;

-- -----------------------------------------------------------------------------
-- 2. Tablas
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.periodos_desempeno (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre               text NOT NULL UNIQUE CHECK (length(trim(nombre)) > 0),
  fecha_inicio         date NOT NULL,
  fecha_fin            date NOT NULL,
  limite_compromisos   date NOT NULL,
  limite_intermedia    date NOT NULL,
  limite_final         date NOT NULL,
  -- Pesos de quien tiene KPI. Sin KPI, su peso se suma al de compromisos.
  peso_compromisos     integer NOT NULL DEFAULT 60 CHECK (peso_compromisos BETWEEN 1 AND 100),
  peso_kpi             integer NOT NULL DEFAULT 20 CHECK (peso_kpi BETWEEN 0 AND 100),
  peso_potencialidades integer NOT NULL DEFAULT 20 CHECK (peso_potencialidades BETWEEN 0 AND 100),
  -- Lo que pesa la autoevaluación (180°); el resto es del jefe inmediato.
  peso_coevaluacion    integer NOT NULL DEFAULT 20 CHECK (peso_coevaluacion BETWEEN 0 AND 50),
  created_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT periodos_desempeno_pesos CHECK (peso_compromisos + peso_kpi + peso_potencialidades = 100),
  CONSTRAINT periodos_desempeno_fechas CHECK (
    fecha_inicio <= limite_compromisos AND limite_compromisos <= limite_intermedia
    AND limite_intermedia <= limite_final AND fecha_inicio < fecha_fin)
);

CREATE TABLE IF NOT EXISTS public.conceptos_desempeno (
  codigo     text PRIMARY KEY,
  categoria  text NOT NULL CHECK (categoria IN ('Valores', 'Principios', 'Saberes', 'Habilidades', 'Aptitudes')),
  nombre     text NOT NULL,
  definicion text NOT NULL,
  orden      integer NOT NULL
);
COMMENT ON TABLE public.conceptos_desempeno IS
  'Potencialidades a desarrollar: los 35 conceptos de la actividad «Buscando al Colaborador Estrella» (diciembre de 2026).';

-- Los nombres y cargos se copian: el acta debe seguir siendo legible aunque la
-- persona cambie de cargo o se elimine su cuenta.
CREATE TABLE IF NOT EXISTS public.evaluaciones_desempeno (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  periodo_id               uuid NOT NULL REFERENCES public.periodos_desempeno(id) ON DELETE RESTRICT,
  evaluado_id              uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  jefe_id                  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  proceso_id               uuid REFERENCES public.procesos(id) ON DELETE SET NULL,
  evaluado_nombre          text NOT NULL,
  evaluado_cargo           text,
  jefe_nombre              text NOT NULL,
  jefe_cargo               text,
  proceso_nombre           text,
  aplica_kpi               boolean NOT NULL DEFAULT false,
  etapa                    smallint NOT NULL DEFAULT 1 CHECK (etapa BETWEEN 1 AND 3),
  estado                   text NOT NULL DEFAULT 'borrador'
                           CHECK (estado IN ('borrador', 'por_aceptar', 'cerrada', 'en_revision')),
  coevaluacion_omitida     boolean NOT NULL DEFAULT false,
  -- Acta 2
  conclusiones_intermedia  text,
  acuerdos_intermedia      text,
  -- Acta 3
  sintesis_resultados      text,
  fortalezas               text,
  aspectos_mejorar         text,
  necesidades_formacion    text,
  observaciones_finales    text,
  -- Se fijan cuando el jefe firma el acta final
  resultado                numeric(5,1),
  nivel                    text CHECK (nivel IN ('destacado', 'satisfactorio', 'no_satisfactorio')),
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT evaluaciones_desempeno_unica UNIQUE (periodo_id, evaluado_id),
  CONSTRAINT evaluaciones_desempeno_jefe_distinto CHECK (evaluado_id <> jefe_id)
);
CREATE INDEX IF NOT EXISTS evaluaciones_desempeno_evaluado_idx ON public.evaluaciones_desempeno (evaluado_id);
CREATE INDEX IF NOT EXISTS evaluaciones_desempeno_jefe_idx ON public.evaluaciones_desempeno (jefe_id);
CREATE INDEX IF NOT EXISTS evaluaciones_desempeno_proceso_idx ON public.evaluaciones_desempeno (proceso_id);

-- Plan Operativo de Desempeño
CREATE TABLE IF NOT EXISTS public.compromisos_desempeno (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  evaluacion_id          uuid NOT NULL REFERENCES public.evaluaciones_desempeno(id) ON DELETE CASCADE,
  descripcion            text NOT NULL CHECK (length(trim(descripcion)) > 0),
  meta                   text NOT NULL CHECK (length(trim(meta)) > 0),
  evidencia_esperada     text NOT NULL CHECK (length(trim(evidencia_esperada)) > 0),
  fecha_limite           date,
  peso                   integer NOT NULL CHECK (peso BETWEEN 1 AND 100),
  avance_intermedio      numeric(5,1) CHECK (avance_intermedio BETWEEN 0 AND 100),
  observacion_intermedia text,
  cumplimiento_jefe      numeric(5,1) CHECK (cumplimiento_jefe BETWEEN 0 AND 100),
  cumplimiento_auto      numeric(5,1) CHECK (cumplimiento_auto BETWEEN 0 AND 100),
  observacion_final      text,
  created_at             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, evaluacion_id)
);
CREATE INDEX IF NOT EXISTS compromisos_desempeno_evaluacion_idx ON public.compromisos_desempeno (evaluacion_id);

-- % de cumplimiento de un KPI frente a su meta (tope 100).
--   mayor: resultado ÷ meta. menor: 100 si no pasa de la meta; si pasa, meta ÷ resultado.
CREATE OR REPLACE FUNCTION public.cumplimiento_kpi(p_sentido text, p_meta numeric, p_resultado numeric)
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE
    WHEN p_resultado IS NULL THEN NULL
    WHEN p_sentido = 'menor' AND p_resultado <= p_meta THEN 100
    WHEN p_sentido = 'menor' THEN round(100 * p_meta / p_resultado, 1)
    ELSE least(100, round(100 * p_resultado / p_meta, 1))
  END;
$$;

CREATE TABLE IF NOT EXISTS public.kpi_desempeno (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  evaluacion_id           uuid NOT NULL REFERENCES public.evaluaciones_desempeno(id) ON DELETE CASCADE,
  nombre                  text NOT NULL CHECK (length(trim(nombre)) > 0),
  formula                 text NOT NULL CHECK (length(trim(formula)) > 0),
  unidad                  text NOT NULL CHECK (length(trim(unidad)) > 0),
  sentido                 text NOT NULL DEFAULT 'mayor' CHECK (sentido IN ('mayor', 'menor')),
  meta                    numeric NOT NULL CHECK (meta >= 0),
  peso                    integer NOT NULL CHECK (peso BETWEEN 1 AND 100),
  resultado_intermedio    numeric CHECK (resultado_intermedio >= 0),
  observacion_intermedia  text,
  resultado_final         numeric CHECK (resultado_final >= 0),
  observacion_final       text,
  cumplimiento_intermedio numeric GENERATED ALWAYS AS (public.cumplimiento_kpi(sentido, meta, resultado_intermedio)) STORED,
  cumplimiento_final      numeric GENERATED ALWAYS AS (public.cumplimiento_kpi(sentido, meta, resultado_final)) STORED,
  created_at              timestamptz NOT NULL DEFAULT now(),
  -- Con meta 0 y "mejor si sube" no hay contra qué medir (división por cero).
  CONSTRAINT kpi_desempeno_meta CHECK (sentido = 'menor' OR meta > 0)
);
CREATE INDEX IF NOT EXISTS kpi_desempeno_evaluacion_idx ON public.kpi_desempeno (evaluacion_id);

CREATE TABLE IF NOT EXISTS public.potencialidades_desempeno (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  evaluacion_id          uuid NOT NULL REFERENCES public.evaluaciones_desempeno(id) ON DELETE CASCADE,
  concepto_codigo        text NOT NULL REFERENCES public.conceptos_desempeno(codigo) ON DELETE RESTRICT,
  accion_mejora          text NOT NULL CHECK (length(trim(accion_mejora)) > 0),
  observacion_intermedia text,
  valor_jefe             smallint CHECK (valor_jefe BETWEEN 1 AND 5),
  valor_auto             smallint CHECK (valor_auto BETWEEN 1 AND 5),
  observacion_final      text,
  created_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT potencialidades_desempeno_unica UNIQUE (evaluacion_id, concepto_codigo)
);

CREATE TABLE IF NOT EXISTS public.evidencias_desempeno (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  evaluacion_id uuid NOT NULL REFERENCES public.evaluaciones_desempeno(id) ON DELETE CASCADE,
  compromiso_id uuid NOT NULL,
  descripcion   text NOT NULL CHECK (length(trim(descripcion)) > 0),
  enlace        text CHECK (enlace ~* '^https?://'),
  etapa         smallint NOT NULL,
  created_by    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  autor_nombre  text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  -- El compromiso debe ser de la misma evaluación, y no se borra si tiene evidencias.
  CONSTRAINT evidencias_desempeno_compromiso FOREIGN KEY (compromiso_id, evaluacion_id)
    REFERENCES public.compromisos_desempeno (id, evaluacion_id)
);
CREATE INDEX IF NOT EXISTS evidencias_desempeno_evaluacion_idx ON public.evidencias_desempeno (evaluacion_id);
CREATE INDEX IF NOT EXISTS evidencias_desempeno_compromiso_idx ON public.evidencias_desempeno (compromiso_id);

-- Bitácora de firmas: nadie la edita ni la borra. La firma vigente de un acta es
-- la última de esa etapa.
CREATE TABLE IF NOT EXISTS public.eventos_desempeno (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  evaluacion_id uuid NOT NULL REFERENCES public.evaluaciones_desempeno(id) ON DELETE CASCADE,
  etapa         smallint NOT NULL,
  accion        text NOT NULL,
  comentario    text,
  user_id       uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  nombre        text NOT NULL,
  cargo         text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS eventos_desempeno_evaluacion_idx ON public.eventos_desempeno (evaluacion_id, id);

-- -----------------------------------------------------------------------------
-- 3. Quién ve y quién participa
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ve_evaluacion_de(p_evaluado uuid, p_jefe uuid, p_proceso uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT public.usuario_activo() AND coalesce(
    p_evaluado = auth.uid() OR p_jefe = auth.uid() OR public.es_gestor_desempeno()
    OR (public.tiene_rol(ARRAY['lider']) AND p_proceso = public.mi_proceso_id()), false);
$$;

-- DEFINER: las tablas hijas consultan la evaluación sin repetir su política.
CREATE OR REPLACE FUNCTION public.puede_ver_evaluacion(p_evaluacion uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.evaluaciones_desempeno e
    WHERE e.id = p_evaluacion AND public.ve_evaluacion_de(e.evaluado_id, e.jefe_id, e.proceso_id)
  );
$$;

CREATE OR REPLACE FUNCTION public.participa_en_evaluacion(p_evaluacion uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.usuario_activo() AND EXISTS (
    SELECT 1 FROM public.evaluaciones_desempeno e
    WHERE e.id = p_evaluacion AND auth.uid() IN (e.evaluado_id, e.jefe_id)
  );
$$;

-- Etapa, estado y papel del usuario. FOR SHARE: si el jefe está firmando el
-- acta, quien edita espera y luego encuentra el contenido ya congelado.
CREATE OR REPLACE FUNCTION public.contexto_evaluacion(p_evaluacion uuid)
RETURNS TABLE (etapa smallint, estado text, aplica_kpi boolean, es_jefe boolean, es_evaluado boolean)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $$
  SELECT e.etapa, e.estado, e.aplica_kpi,
         coalesce(e.jefe_id = auth.uid(), false), coalesce(e.evaluado_id = auth.uid(), false)
  FROM public.evaluaciones_desempeno e
  WHERE e.id = p_evaluacion AND public.usuario_activo()
  FOR SHARE;
$$;

-- -----------------------------------------------------------------------------
-- 4. Triggers
-- -----------------------------------------------------------------------------
-- Estos triggers son INVOKER a propósito: `current_user = 'authenticated'` indica
-- que escribe un cliente. Las funciones DEFINER, las cascadas y el backend pasan.

CREATE OR REPLACE FUNCTION public.periodos_desempeno_proteger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (NEW.peso_compromisos, NEW.peso_kpi, NEW.peso_potencialidades, NEW.peso_coevaluacion)
     IS DISTINCT FROM (OLD.peso_compromisos, OLD.peso_kpi, OLD.peso_potencialidades, OLD.peso_coevaluacion)
     AND EXISTS (SELECT 1 FROM public.evaluaciones_desempeno e
                 WHERE e.periodo_id = OLD.id AND (e.etapa > 1 OR e.estado <> 'borrador')) THEN
    RAISE EXCEPTION 'Los pesos no se pueden cambiar: ya hay actas de compromisos firmadas en este periodo';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS periodos_desempeno_proteger ON public.periodos_desempeno;
CREATE TRIGGER periodos_desempeno_proteger
  BEFORE UPDATE ON public.periodos_desempeno
  FOR EACH ROW EXECUTE FUNCTION public.periodos_desempeno_proteger();

CREATE OR REPLACE FUNCTION public.evaluaciones_desempeno_proteger()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND current_user = 'authenticated' THEN
    IF (NEW.jefe_id, NEW.aplica_kpi) IS DISTINCT FROM (OLD.jefe_id, OLD.aplica_kpi) THEN
      IF NOT public.gestiona_evaluacion_de(OLD.evaluado_id) THEN
        RAISE EXCEPTION 'Solo Talento Humano o el Rector cambian el jefe inmediato o si aplican KPI';
      END IF;
      IF OLD.estado NOT IN ('borrador', 'por_aceptar') THEN
        RAISE EXCEPTION 'La evaluación ya está cerrada';
      END IF;
      IF NEW.jefe_id IS NULL THEN
        RAISE EXCEPTION 'Asigna un jefe inmediato';
      END IF;
    END IF;
    IF NEW.aplica_kpi IS DISTINCT FROM OLD.aplica_kpi THEN
      IF OLD.etapa <> 1 OR OLD.estado <> 'borrador' THEN
        RAISE EXCEPTION 'Los KPI solo se activan o desactivan mientras se definen los compromisos';
      END IF;
      IF NOT NEW.aplica_kpi AND EXISTS (SELECT 1 FROM public.kpi_desempeno k WHERE k.evaluacion_id = OLD.id) THEN
        RAISE EXCEPTION 'Elimina primero los KPI de esta evaluación';
      END IF;
    END IF;

    IF (NEW.conclusiones_intermedia, NEW.acuerdos_intermedia)
       IS DISTINCT FROM (OLD.conclusiones_intermedia, OLD.acuerdos_intermedia)
       AND (OLD.jefe_id IS DISTINCT FROM auth.uid() OR OLD.etapa <> 2 OR OLD.estado <> 'borrador') THEN
      RAISE EXCEPTION 'El acta intermedia solo la escribe el jefe inmediato mientras está abierta';
    END IF;
    IF (NEW.sintesis_resultados, NEW.fortalezas, NEW.aspectos_mejorar, NEW.necesidades_formacion, NEW.observaciones_finales)
       IS DISTINCT FROM (OLD.sintesis_resultados, OLD.fortalezas, OLD.aspectos_mejorar, OLD.necesidades_formacion, OLD.observaciones_finales)
       AND (OLD.jefe_id IS DISTINCT FROM auth.uid() OR OLD.etapa <> 3 OR OLD.estado <> 'borrador') THEN
      RAISE EXCEPTION 'El acta final solo la escribe el jefe inmediato mientras está abierta';
    END IF;
  END IF;

  -- Copia de nombres, cargos y proceso
  IF TG_OP = 'INSERT' THEN
    IF NEW.evaluado_id IS NULL OR NEW.jefe_id IS NULL THEN
      RAISE EXCEPTION 'Indica el colaborador y su jefe inmediato';
    END IF;
    SELECT p.nombre_completo, p.cargo, p.proceso_id, pr.nombre
      INTO NEW.evaluado_nombre, NEW.evaluado_cargo, NEW.proceso_id, NEW.proceso_nombre
    FROM public.profiles p LEFT JOIN public.procesos pr ON pr.id = p.proceso_id
    WHERE p.id = NEW.evaluado_id;
  END IF;
  IF NEW.jefe_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.jefe_id IS DISTINCT FROM OLD.jefe_id) THEN
    SELECT p.nombre_completo, p.cargo INTO NEW.jefe_nombre, NEW.jefe_cargo
    FROM public.profiles p WHERE p.id = NEW.jefe_id;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS evaluaciones_desempeno_proteger ON public.evaluaciones_desempeno;
CREATE TRIGGER evaluaciones_desempeno_proteger
  BEFORE INSERT OR UPDATE ON public.evaluaciones_desempeno
  FOR EACH ROW EXECUTE FUNCTION public.evaluaciones_desempeno_proteger();

-- Compromisos, KPI y potencialidades: qué columnas se escriben en cada etapa y
-- quién. Una sola función para las tres tablas porque la regla es la misma.
CREATE OR REPLACE FUNCTION public.desempeno_proteger_contenido()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  c record;
  v_id uuid := CASE WHEN TG_OP = 'INSERT' THEN NEW.evaluacion_id ELSE OLD.evaluacion_id END;
  v_col text;
BEGIN
  IF current_user <> 'authenticated' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  SELECT * INTO c FROM public.contexto_evaluacion(v_id);
  IF NOT FOUND OR NOT (c.es_jefe OR c.es_evaluado) THEN
    RAISE EXCEPTION 'Solo el colaborador y su jefe inmediato pueden modificar la evaluación';
  END IF;
  IF c.estado <> 'borrador' THEN
    RAISE EXCEPTION 'El acta ya fue firmada y no se puede modificar';
  END IF;

  IF TG_OP <> 'UPDATE' THEN
    IF c.etapa <> 1 THEN
      RAISE EXCEPTION 'Los compromisos ya fueron firmados: Talento Humano debe reabrir el acta para cambiarlos';
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    IF TG_TABLE_NAME = 'kpi_desempeno' AND NOT c.aplica_kpi THEN
      RAISE EXCEPTION 'Los KPI solo aplican a jefes de área o de proceso';
    END IF;
    RETURN NEW;
  END IF;

  FOR v_col IN
    SELECT n.key FROM jsonb_each(to_jsonb(NEW)) n JOIN jsonb_each(to_jsonb(OLD)) o USING (key)
    WHERE n.value IS DISTINCT FROM o.value
      -- Columnas calculadas: aún no tienen valor en un trigger BEFORE.
      AND n.key NOT IN ('cumplimiento_intermedio', 'cumplimiento_final')
  LOOP
    IF v_col IN ('avance_intermedio', 'resultado_intermedio', 'observacion_intermedia') THEN
      IF c.etapa <> 2 OR NOT c.es_jefe THEN
        RAISE EXCEPTION 'El avance intermedio lo registra el jefe inmediato en la evaluación intermedia';
      END IF;
    ELSIF v_col IN ('cumplimiento_jefe', 'valor_jefe', 'resultado_final', 'observacion_final') THEN
      IF c.etapa <> 3 OR NOT c.es_jefe THEN
        RAISE EXCEPTION 'La calificación final la registra el jefe inmediato en la evaluación final';
      END IF;
    ELSIF v_col IN ('cumplimiento_auto', 'valor_auto') THEN
      IF c.etapa <> 3 OR NOT c.es_evaluado THEN
        RAISE EXCEPTION 'La autoevaluación la registra el colaborador en la evaluación final';
      END IF;
    ELSIF v_col IN ('id', 'evaluacion_id', 'created_at') OR c.etapa <> 1 THEN
      RAISE EXCEPTION 'Lo pactado ya fue firmado: Talento Humano debe reabrir el acta para cambiarlo';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS compromisos_desempeno_proteger ON public.compromisos_desempeno;
CREATE TRIGGER compromisos_desempeno_proteger
  BEFORE INSERT OR UPDATE OR DELETE ON public.compromisos_desempeno
  FOR EACH ROW EXECUTE FUNCTION public.desempeno_proteger_contenido();
DROP TRIGGER IF EXISTS kpi_desempeno_proteger ON public.kpi_desempeno;
CREATE TRIGGER kpi_desempeno_proteger
  BEFORE INSERT OR UPDATE OR DELETE ON public.kpi_desempeno
  FOR EACH ROW EXECUTE FUNCTION public.desempeno_proteger_contenido();
DROP TRIGGER IF EXISTS potencialidades_desempeno_proteger ON public.potencialidades_desempeno;
CREATE TRIGGER potencialidades_desempeno_proteger
  BEFORE INSERT OR UPDATE OR DELETE ON public.potencialidades_desempeno
  FOR EACH ROW EXECUTE FUNCTION public.desempeno_proteger_contenido();

-- Evidencias: se agregan durante todo el seguimiento (etapas 2 y 3). Solo su
-- autor las quita, y no después de firmada el acta en que se aportaron.
CREATE OR REPLACE FUNCTION public.evidencias_desempeno_proteger()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE c record;
BEGIN
  IF current_user <> 'authenticated' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  SELECT * INTO c FROM public.contexto_evaluacion(
    CASE WHEN TG_OP = 'DELETE' THEN OLD.evaluacion_id ELSE NEW.evaluacion_id END);
  IF NOT FOUND OR NOT (c.es_jefe OR c.es_evaluado) THEN
    RAISE EXCEPTION 'Solo el colaborador y su jefe inmediato aportan evidencias';
  END IF;
  IF c.etapa = 1 OR c.estado <> 'borrador' THEN
    RAISE EXCEPTION 'Las evidencias se aportan con los compromisos firmados y mientras el acta esté abierta';
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF OLD.created_by IS DISTINCT FROM auth.uid() OR OLD.etapa <> c.etapa THEN
      RAISE EXCEPTION 'Solo puedes quitar las evidencias que aportaste en esta etapa';
    END IF;
    RETURN OLD;
  END IF;
  NEW.etapa := c.etapa;
  NEW.created_by := auth.uid();
  SELECT p.nombre_completo INTO NEW.autor_nombre FROM public.profiles p WHERE p.id = auth.uid();
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS evidencias_desempeno_proteger ON public.evidencias_desempeno;
CREATE TRIGGER evidencias_desempeno_proteger
  BEFORE INSERT OR DELETE ON public.evidencias_desempeno
  FOR EACH ROW EXECUTE FUNCTION public.evidencias_desempeno_proteger();

-- Avisos al crear la evaluación o cambiar de jefe
CREATE OR REPLACE FUNCTION public.notificar_evaluacion_desempeno()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_periodo text;
BEGIN
  SELECT nombre INTO v_periodo FROM public.periodos_desempeno WHERE id = NEW.periodo_id;
  IF TG_OP = 'INSERT' AND NEW.evaluado_id IS DISTINCT FROM auth.uid() THEN
    INSERT INTO public.notificaciones (user_id, tipo, titulo, mensaje, link)
    VALUES (NEW.evaluado_id, 'evaluacion_desempeno', 'Evaluación de desempeño',
            format('Se abrió tu evaluación %s. Define tus compromisos con %s.', v_periodo, NEW.jefe_nombre),
            '/panel/desempeno/' || NEW.id);
  END IF;
  IF NEW.jefe_id IS NOT NULL AND NEW.jefe_id IS DISTINCT FROM auth.uid()
     AND (TG_OP = 'INSERT' OR NEW.jefe_id IS DISTINCT FROM OLD.jefe_id) THEN
    INSERT INTO public.notificaciones (user_id, tipo, titulo, mensaje, link)
    VALUES (NEW.jefe_id, 'evaluacion_desempeno', 'Evaluación de desempeño a tu cargo',
            format('Eres el jefe inmediato de %s en la evaluación %s.', NEW.evaluado_nombre, v_periodo),
            '/panel/desempeno/' || NEW.id);
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS evaluaciones_desempeno_notificar ON public.evaluaciones_desempeno;
CREATE TRIGGER evaluaciones_desempeno_notificar
  AFTER INSERT OR UPDATE OF jefe_id ON public.evaluaciones_desempeno
  FOR EACH ROW EXECUTE FUNCTION public.notificar_evaluacion_desempeno();

-- -----------------------------------------------------------------------------
-- 5. Cálculo
-- -----------------------------------------------------------------------------
-- Todo en escala 0-100. Un dato sin calificar deja su total en NULL (no en 0).
--   compromisos y KPI = suma de peso × cumplimiento; potencialidades = promedio ÷ 5.
--   El resultado de un KPI es un dato medido: vale igual para jefe y colaborador.
-- Niveles del instructivo de 2023: destacado ≥ 90, satisfactorio ≥ 66.
CREATE OR REPLACE FUNCTION public.calcular_desempeno(p_evaluacion uuid)
RETURNS TABLE (
  compromisos_intermedio numeric, kpi_intermedio numeric,
  compromisos_jefe numeric, compromisos_auto numeric, kpi_final numeric,
  potencialidades_jefe numeric, potencialidades_auto numeric,
  nota_jefe numeric, nota_auto numeric, resultado numeric, nivel text
) LANGUAGE sql STABLE SET search_path = public AS $$
  WITH e AS (
    SELECT ev.id, ev.aplica_kpi, ev.coevaluacion_omitida,
           (pe.peso_compromisos + CASE WHEN ev.aplica_kpi THEN 0 ELSE pe.peso_kpi END) / 100.0 AS w_comp,
           CASE WHEN ev.aplica_kpi THEN pe.peso_kpi ELSE 0 END / 100.0 AS w_kpi,
           pe.peso_potencialidades / 100.0 AS w_pot,
           pe.peso_coevaluacion / 100.0 AS w_auto
    FROM public.evaluaciones_desempeno ev
    JOIN public.periodos_desempeno pe ON pe.id = ev.periodo_id
    WHERE ev.id = p_evaluacion
  ), c AS (
    SELECT CASE WHEN count(*) = count(avance_intermedio) THEN sum(peso * avance_intermedio) / 100 END AS inter,
           CASE WHEN count(*) = count(cumplimiento_jefe) THEN sum(peso * cumplimiento_jefe) / 100 END AS jefe,
           CASE WHEN count(*) = count(cumplimiento_auto) THEN sum(peso * cumplimiento_auto) / 100 END AS auto
    FROM public.compromisos_desempeno WHERE evaluacion_id = p_evaluacion
  ), k AS (
    SELECT CASE WHEN count(*) = count(cumplimiento_intermedio) THEN sum(peso * cumplimiento_intermedio) / 100 END AS inter,
           CASE WHEN count(*) = count(cumplimiento_final) THEN sum(peso * cumplimiento_final) / 100 END AS final
    FROM public.kpi_desempeno WHERE evaluacion_id = p_evaluacion
  ), p AS (
    SELECT CASE WHEN count(*) = count(valor_jefe) THEN avg(valor_jefe) * 20 END AS jefe,
           CASE WHEN count(*) = count(valor_auto) THEN avg(valor_auto) * 20 END AS auto
    FROM public.potencialidades_desempeno WHERE evaluacion_id = p_evaluacion
  ), notas AS (
    SELECT e.*, c.inter AS c_inter, c.jefe AS c_jefe, c.auto AS c_auto,
           k.inter AS k_inter, k.final AS k_final, p.jefe AS p_jefe, p.auto AS p_auto,
           c.jefe * w_comp + CASE WHEN aplica_kpi THEN k.final * w_kpi ELSE 0 END + p.jefe * w_pot AS n_jefe,
           c.auto * w_comp + CASE WHEN aplica_kpi THEN k.final * w_kpi ELSE 0 END + p.auto * w_pot AS n_auto
    FROM e, c, k, p
  ), total AS (
    SELECT *, round(CASE WHEN coevaluacion_omitida THEN n_jefe
                         ELSE n_jefe * (1 - w_auto) + n_auto * w_auto END, 1) AS r
    FROM notas
  )
  SELECT round(c_inter, 1), round(k_inter, 1), round(c_jefe, 1), round(c_auto, 1), round(k_final, 1),
         round(p_jefe, 1), round(p_auto, 1), round(n_jefe, 1), round(n_auto, 1), r,
         CASE WHEN r >= 90 THEN 'destacado' WHEN r >= 66 THEN 'satisfactorio'
              WHEN r IS NOT NULL THEN 'no_satisfactorio' END
  FROM total;
$$;

-- -----------------------------------------------------------------------------
-- 6. Firmas y cambios de etapa
-- -----------------------------------------------------------------------------
-- Única puerta para mover una evaluación. Acciones:
--   firma_jefe            jefe: congela el acta y la envía al colaborador
--   acepta | desacuerdo   colaborador: cierra el acta (con constancia si no está de acuerdo)
--   devuelve              colaborador: la regresa al jefe para ajustes
--   cierre_sin_firma      Talento Humano/Rector: el colaborador no firmó
--   reabre                Talento Humano/Rector: vuelve a abrir el acta p_etapa
--   omite_coevaluacion    Talento Humano/Rector: el colaborador no se autoevaluó; cuenta solo el jefe
--   solicita_revision     colaborador: pide revisión del resultado final
--   confirma_resultado    Rector: resuelve la revisión dejando el resultado (para cambiarlo, reabre)
CREATE OR REPLACE FUNCTION public.accion_acta_desempeno(
  p_evaluacion uuid, p_accion text, p_comentario text DEFAULT NULL, p_etapa integer DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  e public.evaluaciones_desempeno;
  r record;
  v_comentario text := nullif(trim(coalesce(p_comentario, '')), '');
  v_etapa_evento smallint;
  v_num integer; v_suma integer; v_faltan integer;
  v_acta text;
  v_mensaje text;
  v_destinos uuid[];
BEGIN
  IF NOT public.usuario_activo() THEN
    RAISE EXCEPTION 'Tu sesión no está activa o le falta el doble factor';
  END IF;
  SELECT * INTO e FROM public.evaluaciones_desempeno WHERE id = p_evaluacion FOR UPDATE;
  IF NOT FOUND OR NOT public.ve_evaluacion_de(e.evaluado_id, e.jefe_id, e.proceso_id) THEN
    RAISE EXCEPTION 'La evaluación no existe o no tienes acceso';
  END IF;
  v_etapa_evento := e.etapa;

  -- Quién puede hacer cada cosa
  IF p_accion = 'firma_jefe' THEN
    IF e.jefe_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Solo el jefe inmediato firma esta acta'; END IF;
  ELSIF p_accion IN ('acepta', 'desacuerdo', 'devuelve', 'solicita_revision') THEN
    IF e.evaluado_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Solo el colaborador evaluado puede hacerlo'; END IF;
  ELSIF p_accion IN ('cierre_sin_firma', 'reabre', 'omite_coevaluacion') THEN
    IF NOT public.gestiona_evaluacion_de(e.evaluado_id) THEN
      RAISE EXCEPTION 'Solo Talento Humano o el Rector pueden hacerlo, y nunca en su propia evaluación';
    END IF;
  ELSIF p_accion = 'confirma_resultado' THEN
    IF NOT public.es_rector() THEN RAISE EXCEPTION 'Solo el Rector resuelve las solicitudes de revisión'; END IF;
  ELSE
    RAISE EXCEPTION 'Acción desconocida: %', p_accion;
  END IF;
  IF p_accion NOT IN ('firma_jefe', 'acepta') AND v_comentario IS NULL THEN
    RAISE EXCEPTION 'Escribe el motivo';
  END IF;

  v_acta := CASE e.etapa WHEN 1 THEN 'acta de compromisos' WHEN 2 THEN 'acta de evaluación intermedia'
                         ELSE 'acta de evaluación final' END;

  IF p_accion = 'firma_jefe' THEN
    IF e.estado <> 'borrador' THEN RAISE EXCEPTION 'El acta ya fue firmada'; END IF;

    IF e.etapa = 1 THEN
      SELECT count(*), coalesce(sum(peso), 0) INTO v_num, v_suma FROM public.compromisos_desempeno WHERE evaluacion_id = e.id;
      IF v_num NOT BETWEEN 3 AND 5 THEN RAISE EXCEPTION 'El plan debe tener de 3 a 5 compromisos (hay %)', v_num; END IF;
      IF v_suma <> 100 THEN RAISE EXCEPTION 'Los pesos de los compromisos deben sumar 100 %% (suman % %%)', v_suma; END IF;
      IF e.aplica_kpi THEN
        SELECT count(*), coalesce(sum(peso), 0) INTO v_num, v_suma FROM public.kpi_desempeno WHERE evaluacion_id = e.id;
        IF v_num = 0 THEN RAISE EXCEPTION 'Agrega al menos un KPI'; END IF;
        IF v_suma <> 100 THEN RAISE EXCEPTION 'Los pesos de los KPI deben sumar 100 %% (suman % %%)', v_suma; END IF;
      END IF;
      SELECT count(*) INTO v_num FROM public.potencialidades_desempeno WHERE evaluacion_id = e.id;
      IF v_num NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'Elige de 1 a 5 potencialidades a desarrollar (hay %)', v_num; END IF;

    ELSIF e.etapa = 2 THEN
      SELECT (SELECT count(*) FROM public.compromisos_desempeno WHERE evaluacion_id = e.id AND avance_intermedio IS NULL)
           + (SELECT count(*) FROM public.kpi_desempeno WHERE evaluacion_id = e.id AND resultado_intermedio IS NULL)
        INTO v_faltan;
      IF v_faltan > 0 THEN RAISE EXCEPTION 'Faltan % avances por registrar', v_faltan; END IF;
      IF coalesce(trim(e.conclusiones_intermedia), '') = '' THEN RAISE EXCEPTION 'Escribe las conclusiones del seguimiento'; END IF;

    ELSE
      SELECT * INTO r FROM public.calcular_desempeno(e.id);
      IF r.nota_jefe IS NULL THEN RAISE EXCEPTION 'Falta calificar compromisos, KPI o potencialidades'; END IF;
      IF r.resultado IS NULL THEN
        RAISE EXCEPTION 'El colaborador aún no ha completado su autoevaluación. Si no la va a hacer, Talento Humano puede omitirla';
      END IF;
      IF '' IN (coalesce(trim(e.sintesis_resultados), ''), coalesce(trim(e.fortalezas), ''),
                coalesce(trim(e.aspectos_mejorar), ''), coalesce(trim(e.necesidades_formacion), '')) THEN
        RAISE EXCEPTION 'Completa la síntesis, las fortalezas, los aspectos a mejorar y las necesidades de formación';
      END IF;
      UPDATE public.evaluaciones_desempeno SET resultado = r.resultado, nivel = r.nivel WHERE id = e.id;
    END IF;
    UPDATE public.evaluaciones_desempeno SET estado = 'por_aceptar' WHERE id = e.id;
    v_destinos := ARRAY[e.evaluado_id];
    v_mensaje := format('%s firmó el %s. Revísala y acéptala.', e.jefe_nombre, v_acta);

  ELSIF p_accion IN ('acepta', 'desacuerdo', 'cierre_sin_firma') THEN
    IF e.estado <> 'por_aceptar' THEN RAISE EXCEPTION 'El jefe inmediato aún no ha firmado el acta, o ya está cerrada'; END IF;
    IF e.etapa = 3 THEN
      UPDATE public.evaluaciones_desempeno SET estado = 'cerrada' WHERE id = e.id;
    ELSE
      UPDATE public.evaluaciones_desempeno SET etapa = e.etapa + 1, estado = 'borrador' WHERE id = e.id;
    END IF;
    v_destinos := ARRAY[e.jefe_id, e.evaluado_id];
    v_mensaje := CASE p_accion
      WHEN 'acepta' THEN format('%s aceptó el %s.', e.evaluado_nombre, v_acta)
      WHEN 'desacuerdo' THEN format('%s firmó en desacuerdo el %s.', e.evaluado_nombre, v_acta)
      ELSE format('El %s de %s se cerró sin la firma del colaborador.', v_acta, e.evaluado_nombre) END;

  ELSIF p_accion = 'devuelve' THEN
    IF e.estado <> 'por_aceptar' THEN RAISE EXCEPTION 'No hay un acta pendiente de tu firma'; END IF;
    UPDATE public.evaluaciones_desempeno SET estado = 'borrador', resultado = NULL, nivel = NULL WHERE id = e.id;
    v_destinos := ARRAY[e.jefe_id];
    v_mensaje := format('%s devolvió el %s para ajustes.', e.evaluado_nombre, v_acta);

  ELSIF p_accion = 'omite_coevaluacion' THEN
    IF e.etapa <> 3 OR e.estado <> 'borrador' THEN RAISE EXCEPTION 'Solo aplica durante la evaluación final'; END IF;
    UPDATE public.evaluaciones_desempeno SET coevaluacion_omitida = true WHERE id = e.id;
    v_destinos := ARRAY[e.jefe_id, e.evaluado_id];
    v_mensaje := format('La evaluación final de %s seguirá sin autoevaluación.', e.evaluado_nombre);

  ELSIF p_accion = 'reabre' THEN
    IF p_etapa IS NULL OR p_etapa NOT BETWEEN 1 AND e.etapa OR (p_etapa = e.etapa AND e.estado = 'borrador') THEN
      RAISE EXCEPTION 'Elige un acta ya firmada';
    END IF;
    -- Una revisión pendiente solo la resuelve el Rector.
    IF e.estado = 'en_revision' AND NOT public.es_rector() THEN
      RAISE EXCEPTION 'El colaborador pidió revisión: la resuelve el Rector';
    END IF;
    v_etapa_evento := p_etapa;
    UPDATE public.evaluaciones_desempeno
    SET etapa = p_etapa, estado = 'borrador', resultado = NULL, nivel = NULL, coevaluacion_omitida = false
    WHERE id = e.id;
    v_destinos := ARRAY[e.jefe_id, e.evaluado_id];
    v_mensaje := format('Se reabrió el acta %s de la evaluación de %s. Debe firmarse de nuevo.', p_etapa, e.evaluado_nombre);

  ELSIF p_accion = 'solicita_revision' THEN
    IF e.estado <> 'cerrada' THEN RAISE EXCEPTION 'La revisión se pide con la evaluación final cerrada'; END IF;
    IF (SELECT v.accion = 'confirma_resultado' FROM public.eventos_desempeno v
        WHERE v.evaluacion_id = e.id ORDER BY v.id DESC LIMIT 1) THEN
      RAISE EXCEPTION 'El Rector ya resolvió la revisión de este resultado';
    END IF;
    UPDATE public.evaluaciones_desempeno SET estado = 'en_revision' WHERE id = e.id;
    v_destinos := ARRAY(SELECT id FROM public.profiles WHERE role = 'rector' AND activo) || e.jefe_id;
    v_mensaje := format('%s pidió revisión de su evaluación final.', e.evaluado_nombre);

  ELSE -- confirma_resultado
    IF e.estado <> 'en_revision' THEN RAISE EXCEPTION 'No hay una solicitud de revisión pendiente'; END IF;
    UPDATE public.evaluaciones_desempeno SET estado = 'cerrada' WHERE id = e.id;
    v_destinos := ARRAY[e.jefe_id, e.evaluado_id];
    v_mensaje := format('El Rector confirmó el resultado de la evaluación de %s.', e.evaluado_nombre);
  END IF;

  INSERT INTO public.eventos_desempeno (evaluacion_id, etapa, accion, comentario, user_id, nombre, cargo)
  SELECT e.id, v_etapa_evento, p_accion, v_comentario, p.id, p.nombre_completo, p.cargo
  FROM public.profiles p WHERE p.id = auth.uid();

  INSERT INTO public.notificaciones (user_id, tipo, titulo, mensaje, link)
  SELECT DISTINCT d, 'evaluacion_desempeno', 'Evaluación de desempeño', v_mensaje, '/panel/desempeno/' || e.id
  FROM unnest(v_destinos) AS d WHERE d IS NOT NULL AND d <> auth.uid();
END;
$$;

-- -----------------------------------------------------------------------------
-- 7. RLS
-- -----------------------------------------------------------------------------
ALTER TABLE public.periodos_desempeno        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conceptos_desempeno       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluaciones_desempeno    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compromisos_desempeno     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kpi_desempeno             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.potencialidades_desempeno ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidencias_desempeno      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eventos_desempeno         ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS periodos_desempeno_select ON public.periodos_desempeno;
CREATE POLICY periodos_desempeno_select ON public.periodos_desempeno
  FOR SELECT TO authenticated USING (public.usuario_activo());
DROP POLICY IF EXISTS periodos_desempeno_insert ON public.periodos_desempeno;
CREATE POLICY periodos_desempeno_insert ON public.periodos_desempeno
  FOR INSERT TO authenticated WITH CHECK (public.es_gestor_desempeno());
DROP POLICY IF EXISTS periodos_desempeno_update ON public.periodos_desempeno;
CREATE POLICY periodos_desempeno_update ON public.periodos_desempeno
  FOR UPDATE TO authenticated USING (public.es_gestor_desempeno()) WITH CHECK (public.es_gestor_desempeno());
DROP POLICY IF EXISTS periodos_desempeno_delete ON public.periodos_desempeno;
CREATE POLICY periodos_desempeno_delete ON public.periodos_desempeno
  FOR DELETE TO authenticated USING (public.es_gestor_desempeno());

DROP POLICY IF EXISTS conceptos_desempeno_select ON public.conceptos_desempeno;
CREATE POLICY conceptos_desempeno_select ON public.conceptos_desempeno
  FOR SELECT TO authenticated USING (public.usuario_activo());

DROP POLICY IF EXISTS evaluaciones_desempeno_select ON public.evaluaciones_desempeno;
CREATE POLICY evaluaciones_desempeno_select ON public.evaluaciones_desempeno
  FOR SELECT TO authenticated USING (public.ve_evaluacion_de(evaluado_id, jefe_id, proceso_id));
DROP POLICY IF EXISTS evaluaciones_desempeno_insert ON public.evaluaciones_desempeno;
CREATE POLICY evaluaciones_desempeno_insert ON public.evaluaciones_desempeno
  FOR INSERT TO authenticated WITH CHECK (public.gestiona_evaluacion_de(evaluado_id));
-- Qué columnas cambia cada uno lo decide el trigger.
DROP POLICY IF EXISTS evaluaciones_desempeno_update ON public.evaluaciones_desempeno;
CREATE POLICY evaluaciones_desempeno_update ON public.evaluaciones_desempeno
  FOR UPDATE TO authenticated
  USING (public.usuario_activo() AND (jefe_id = auth.uid() OR public.gestiona_evaluacion_de(evaluado_id)));
-- Solo se elimina lo que nadie ha firmado (p. ej. creada por error).
DROP POLICY IF EXISTS evaluaciones_desempeno_delete ON public.evaluaciones_desempeno;
CREATE POLICY evaluaciones_desempeno_delete ON public.evaluaciones_desempeno
  FOR DELETE TO authenticated
  USING (public.gestiona_evaluacion_de(evaluado_id) AND etapa = 1 AND estado = 'borrador'
         AND NOT EXISTS (SELECT 1 FROM public.eventos_desempeno v WHERE v.evaluacion_id = evaluaciones_desempeno.id));

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['compromisos_desempeno', 'kpi_desempeno', 'potencialidades_desempeno', 'evidencias_desempeno', 'eventos_desempeno'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_select', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.puede_ver_evaluacion(evaluacion_id))', t || '_select', t);
  END LOOP;
  -- La etapa, el estado y las columnas los controlan los triggers.
  FOREACH t IN ARRAY ARRAY['compromisos_desempeno', 'kpi_desempeno', 'potencialidades_desempeno', 'evidencias_desempeno'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_insert', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.participa_en_evaluacion(evaluacion_id))', t || '_insert', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_delete', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.participa_en_evaluacion(evaluacion_id))', t || '_delete', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['compromisos_desempeno', 'kpi_desempeno', 'potencialidades_desempeno'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_update', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.participa_en_evaluacion(evaluacion_id)) WITH CHECK (public.participa_en_evaluacion(evaluacion_id))', t || '_update', t);
  END LOOP;
END;
$$;

-- -----------------------------------------------------------------------------
-- 8. Permisos (por columnas donde el cliente no debe escribirlo todo)
-- -----------------------------------------------------------------------------
REVOKE ALL ON public.periodos_desempeno, public.conceptos_desempeno, public.evaluaciones_desempeno,
  public.compromisos_desempeno, public.kpi_desempeno, public.potencialidades_desempeno,
  public.evidencias_desempeno, public.eventos_desempeno FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.periodos_desempeno, public.conceptos_desempeno, public.evaluaciones_desempeno,
  public.compromisos_desempeno, public.kpi_desempeno, public.potencialidades_desempeno,
  public.evidencias_desempeno, public.eventos_desempeno TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.periodos_desempeno TO authenticated;
GRANT DELETE ON public.evaluaciones_desempeno, public.compromisos_desempeno, public.kpi_desempeno,
  public.potencialidades_desempeno, public.evidencias_desempeno TO authenticated;
GRANT UPDATE ON public.compromisos_desempeno, public.kpi_desempeno, public.potencialidades_desempeno TO authenticated;

GRANT INSERT (periodo_id, evaluado_id, jefe_id, aplica_kpi) ON public.evaluaciones_desempeno TO authenticated;
GRANT UPDATE (jefe_id, aplica_kpi, conclusiones_intermedia, acuerdos_intermedia, sintesis_resultados,
  fortalezas, aspectos_mejorar, necesidades_formacion, observaciones_finales)
  ON public.evaluaciones_desempeno TO authenticated;
GRANT INSERT (evaluacion_id, descripcion, meta, evidencia_esperada, fecha_limite, peso)
  ON public.compromisos_desempeno TO authenticated;
GRANT INSERT (evaluacion_id, nombre, formula, unidad, sentido, meta, peso) ON public.kpi_desempeno TO authenticated;
GRANT INSERT (evaluacion_id, concepto_codigo, accion_mejora) ON public.potencialidades_desempeno TO authenticated;
GRANT INSERT (evaluacion_id, compromiso_id, descripcion, enlace) ON public.evidencias_desempeno TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.periodos_desempeno, public.conceptos_desempeno,
  public.evaluaciones_desempeno, public.compromisos_desempeno, public.kpi_desempeno,
  public.potencialidades_desempeno, public.evidencias_desempeno, public.eventos_desempeno TO service_role;

REVOKE EXECUTE ON FUNCTION public.proteger_campos_perfil(), public.periodos_desempeno_proteger(),
  public.evaluaciones_desempeno_proteger(), public.desempeno_proteger_contenido(),
  public.evidencias_desempeno_proteger(), public.notificar_evaluacion_desempeno()
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.es_gestor_desempeno(), public.gestiona_evaluacion_de(uuid),
  public.ve_evaluacion_de(uuid, uuid, uuid), public.puede_ver_evaluacion(uuid), public.participa_en_evaluacion(uuid),
  public.contexto_evaluacion(uuid), public.cumplimiento_kpi(text, numeric, numeric), public.calcular_desempeno(uuid),
  public.accion_acta_desempeno(uuid, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.es_gestor_desempeno(), public.gestiona_evaluacion_de(uuid),
  public.ve_evaluacion_de(uuid, uuid, uuid), public.puede_ver_evaluacion(uuid), public.participa_en_evaluacion(uuid),
  public.contexto_evaluacion(uuid), public.cumplimiento_kpi(text, numeric, numeric), public.calcular_desempeno(uuid),
  public.accion_acta_desempeno(uuid, text, text, integer) TO authenticated;
-- Las columnas calculadas del KPI también se evalúan cuando escribe el backend
GRANT EXECUTE ON FUNCTION public.cumplimiento_kpi(text, numeric, numeric) TO service_role;

-- -----------------------------------------------------------------------------
-- 9. Potencialidades (fichas de la actividad de fin de año 2026)
-- -----------------------------------------------------------------------------
INSERT INTO public.conceptos_desempeno (codigo, categoria, nombre, definicion, orden) VALUES
  ('V1', 'Valores', 'Integridad', 'Obrar con rectitud y apego a los principios, aun cuando nadie está mirando.', 101),
  ('V2', 'Valores', 'Cooperación', 'Poner lo propio al servicio de un propósito común.', 102),
  ('V3', 'Valores', 'Respeto', 'Reconocer la dignidad, las ideas y el tiempo de los demás, aunque piensen distinto.', 103),
  ('V4', 'Valores', 'Responsabilidad', 'Cumplir lo que se compromete, a tiempo, y responder por los resultados.', 104),
  ('V5', 'Valores', 'Solidaridad', 'Hacer propias las dificultades del otro y actuar para aliviarlas.', 105),
  ('V6', 'Valores', 'Sentido de pertenencia', 'Sentir la institución como propia, cuidarla y hablar bien de ella.', 106),
  ('V7', 'Valores', 'Confianza', 'Creer en el otro y ser alguien en quien los demás pueden creer.', 107),
  ('P1', 'Principios', 'Humanismo', 'La persona en el centro; integra los valores humanos.', 201),
  ('P2', 'Principios', 'Interés general sobre el particular', 'Lo que conviene a la institución y a la comunidad va antes que la conveniencia propia o de mi área.', 202),
  ('P3', 'Principios', 'Intelectualidad', 'Dedicación al estudio y a la reflexión crítica sobre la realidad.', 203),
  ('P4', 'Principios', 'Mejoramiento continuo', 'Revisar lo que hacemos para hacerlo cada vez mejor: planear, hacer, verificar y actuar.', 204),
  ('P5', 'Principios', 'Transparencia', 'Actuar y decidir a la vista, con información clara, completa y oportuna.', 205),
  ('P6', 'Principios', 'Inclusión y equidad', 'Dar a cada quien lo que necesita para participar en igualdad de condiciones.', 206),
  ('P7', 'Principios', 'Responsabilidad social', 'Aportar al desarrollo sostenible de Cartago y del Norte del Valle desde lo que hacemos.', 207),
  ('S1', 'Saberes', 'Identidad institucional', 'Conocer la historia, el lema y los símbolos de la casa.', 301),
  ('S2', 'Saberes', 'Horizonte institucional (PDI)', 'Conocer la misión, la visión y el Plan de Desarrollo Institucional 2021-2030.', 302),
  ('S3', 'Saberes', 'Mapa de procesos', 'Saber cómo funciona la institución como un todo: qué hace cada proceso y cómo se conectan.', 303),
  ('S4', 'Saberes', 'Sistema de gestión de calidad', 'Conocer los procedimientos, formatos, indicadores y riesgos de su proceso (ISO 21001).', 304),
  ('S5', 'Saberes', 'Normatividad de la educación superior', 'Conocer las normas que rigen a una IES: Ley 30, registro calificado, reportes al MEN y al SNIES.', 305),
  ('S6', 'Saberes', 'Competencias digitales', 'Manejar con soltura las herramientas tecnológicas y la inteligencia artificial para trabajar mejor.', 306),
  ('S7', 'Saberes', 'Conocimiento del estudiante', 'Saber quién es nuestro estudiante: su realidad, sus necesidades y sus sueños.', 307),
  ('H1', 'Habilidades', 'Trabajo en equipo', 'Coordinar esfuerzos y roles con otros para lograr una meta común.', 401),
  ('H2', 'Habilidades', 'Comunicación asertiva', 'Expresar ideas y desacuerdos con claridad, firmeza y respeto.', 402),
  ('H3', 'Habilidades', 'Escucha activa', 'Prestar atención plena al otro y comprender antes de responder.', 403),
  ('H4', 'Habilidades', 'Resolución de problemas', 'Analizar una dificultad, encontrar su causa y proponer soluciones viables.', 404),
  ('H5', 'Habilidades', 'Liderazgo', 'Inspirar y movilizar a otros hacia un propósito, dando ejemplo.', 405),
  ('H6', 'Habilidades', 'Planificación y organización', 'Ordenar tareas, tiempos y recursos para cumplir sin correr a última hora.', 406),
  ('H7', 'Habilidades', 'Manejo de conflictos', 'Mediar en los desacuerdos para convertirlos en acuerdos.', 407),
  ('A1', 'Aptitudes', 'Empatía', 'Ponerse en los zapatos del otro y comprender lo que siente.', 501),
  ('A2', 'Aptitudes', 'Proactividad', 'Anticiparse y actuar sin esperar a que se lo pidan.', 502),
  ('A3', 'Aptitudes', 'Humildad', 'Reconocer los propios errores y estar dispuesto a aprender de cualquiera.', 503),
  ('A4', 'Aptitudes', 'Optimismo', 'Ver posibilidades donde otros ven obstáculos.', 504),
  ('A5', 'Aptitudes', 'Paciencia', 'Mantener la calma y la amabilidad ante la espera o la dificultad.', 505),
  ('A6', 'Aptitudes', 'Creatividad', 'Encontrar formas nuevas y originales de hacer las cosas.', 506),
  ('A7', 'Aptitudes', 'Buen humor', 'Alegrar el ambiente con respeto y quitarle peso a los días difíciles.', 507)
ON CONFLICT (codigo) DO NOTHING;
