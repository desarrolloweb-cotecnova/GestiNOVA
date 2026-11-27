-- =============================================================================
-- GestiNOVA — 00001 Perfiles, roles y estructura organizacional
-- =============================================================================
-- Solo módulo de Desarrollo Institucional. No incluye nada de Talento Humano
-- ni Financiera (banco de horas, solicitudes, caja menor, etc.).
--
-- Acceso: Google (@cotecnova.edu.co) + doble factor TOTP obligatorio.
-- Las cuentas nuevas quedan INACTIVAS hasta que el Rector o el Admin General
-- las activen y les asignen rol y proceso.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- Estructura organizacional: Eje → Macroproceso → Proceso
-- (antes estaba escrita a mano en dos pantallas distintas)
-- -----------------------------------------------------------------------------
CREATE TABLE public.procesos (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eje          text NOT NULL CHECK (eje IN ('Estratégico', 'Misional', 'Apoyo')),
  macroproceso text NOT NULL CHECK (length(trim(macroproceso)) > 0),
  nombre       text NOT NULL UNIQUE CHECK (length(trim(nombre)) > 0),
  orden        integer NOT NULL DEFAULT 0,
  activo       boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.procesos IS 'Mapa de procesos institucional (eje, macroproceso, proceso).';

-- -----------------------------------------------------------------------------
-- Perfiles (solo datos necesarios para Desarrollo Institucional)
-- -----------------------------------------------------------------------------
CREATE TABLE public.profiles (
  id              uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email           text NOT NULL UNIQUE,
  nombre_completo text NOT NULL,
  cargo           text,
  proceso_id      uuid REFERENCES public.procesos(id) ON DELETE SET NULL,
  avatar_url      text,
  role            text NOT NULL DEFAULT 'colaborador'
                  CHECK (role IN ('rector', 'admin', 'admin_di', 'lider', 'colaborador')),
  activo          boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX profiles_proceso_idx ON public.profiles (proceso_id);

COMMENT ON COLUMN public.profiles.role IS
  'rector | admin (Admin General) | admin_di (Admin Desarrollo Institucional) | lider (Líder de proceso) | colaborador';

-- -----------------------------------------------------------------------------
-- updated_at genérico
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Funciones de autorización
-- -----------------------------------------------------------------------------
-- Todas son SECURITY DEFINER para poder leer `profiles` sin recursión de RLS.
-- `usuario_activo()` exige además que la sesión esté verificada con el segundo
-- factor (AAL2): aunque alguien se salte la pantalla de 2FA en el navegador,
-- la base de datos no le devuelve ni le deja escribir nada.

CREATE OR REPLACE FUNCTION public.sesion_aal2()
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;

CREATE OR REPLACE FUNCTION public.usuario_activo()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.sesion_aal2() AND EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.activo
  );
$$;

CREATE OR REPLACE FUNCTION public.mi_rol()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.role FROM public.profiles p
  WHERE p.id = auth.uid() AND p.activo AND public.sesion_aal2();
$$;

CREATE OR REPLACE FUNCTION public.tiene_rol(roles text[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(public.mi_rol() = ANY (roles), false);
$$;

CREATE OR REPLACE FUNCTION public.mi_proceso_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.proceso_id FROM public.profiles p WHERE p.id = auth.uid() AND p.activo;
$$;

-- Atajos legibles para las políticas
CREATE OR REPLACE FUNCTION public.es_acceso_total()
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT public.tiene_rol(ARRAY['rector', 'admin']);
$$;

CREATE OR REPLACE FUNCTION public.es_planeador()
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT public.tiene_rol(ARRAY['rector', 'admin', 'admin_di']);
$$;

-- -----------------------------------------------------------------------------
-- Alta automática del perfil al primer inicio de sesión con Google
-- -----------------------------------------------------------------------------
-- Rechaza cualquier correo fuera de @cotecnova.edu.co (la cuenta ni se crea).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.email IS NULL OR lower(NEW.email) NOT LIKE '%@cotecnova.edu.co' THEN
    RAISE EXCEPTION 'Solo se permiten cuentas @cotecnova.edu.co';
  END IF;

  INSERT INTO public.profiles (id, email, nombre_completo, avatar_url, role, activo)
  VALUES (
    NEW.id,
    lower(NEW.email),
    coalesce(
      NEW.raw_user_meta_data ->> 'full_name',
      NEW.raw_user_meta_data ->> 'name',
      split_part(NEW.email, '@', 1)
    ),
    coalesce(NEW.raw_user_meta_data ->> 'avatar_url', NEW.raw_user_meta_data ->> 'picture'),
    'colaborador',
    false
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- -----------------------------------------------------------------------------
-- Protección de campos sensibles del perfil
-- -----------------------------------------------------------------------------
-- Un usuario puede editar su nombre, cargo y foto. Solo Rector/Admin General
-- cambian rol, estado, proceso o correo. (En el sistema anterior la política
-- dejaba al usuario reasignarse campos.)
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

  -- Nadie se quita a sí mismo el acceso total por accidente.
  IF NEW.id = auth.uid() AND OLD.role IN ('rector', 'admin')
     AND (NEW.role NOT IN ('rector', 'admin') OR NOT NEW.activo) THEN
    RAISE EXCEPTION 'No puedes quitarte tu propio rol de administración ni desactivarte';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_proteger_campos
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.proteger_campos_perfil();

-- -----------------------------------------------------------------------------
-- Vista con los datos del proceso (eje / macroproceso / proceso)
-- -----------------------------------------------------------------------------
CREATE VIEW public.perfiles_detalle
WITH (security_invoker = true) AS
SELECT
  p.*,
  pr.nombre       AS proceso,
  pr.macroproceso AS macroproceso,
  pr.eje          AS eje
FROM public.profiles p
LEFT JOIN public.procesos pr ON pr.id = p.proceso_id;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
ALTER TABLE public.procesos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- procesos: lectura para usuarios activos; escritura solo Rector/Admin General.
CREATE POLICY procesos_select ON public.procesos
  FOR SELECT TO authenticated USING (public.usuario_activo());

CREATE POLICY procesos_insert ON public.procesos
  FOR INSERT TO authenticated WITH CHECK (public.es_acceso_total());

CREATE POLICY procesos_update ON public.procesos
  FOR UPDATE TO authenticated
  USING (public.es_acceso_total()) WITH CHECK (public.es_acceso_total());

CREATE POLICY procesos_delete ON public.procesos
  FOR DELETE TO authenticated USING (public.es_acceso_total());

-- profiles: cada quien ve su propio perfil (aunque esté inactivo, para mostrar
-- "cuenta pendiente"); los usuarios activos ven a todos (responsables, mapa).
CREATE POLICY profiles_select_propio ON public.profiles
  FOR SELECT TO authenticated USING (id = auth.uid());

CREATE POLICY profiles_select_activos ON public.profiles
  FOR SELECT TO authenticated USING (public.usuario_activo());

CREATE POLICY profiles_update_propio ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() AND public.usuario_activo())
  WITH CHECK (id = auth.uid());

CREATE POLICY profiles_update_admin ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.es_acceso_total()) WITH CHECK (public.es_acceso_total());

-- Sin políticas de INSERT/DELETE: el alta la hace el trigger y la baja la
-- Edge Function `delete-user` con service_role.

-- -----------------------------------------------------------------------------
-- Permisos de ejecución (Postgres concede EXECUTE a PUBLIC por defecto)
-- -----------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.proteger_campos_perfil() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.usuario_activo() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.mi_rol() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.tiene_rol(text[]) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.mi_proceso_id() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.es_acceso_total() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.es_planeador() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.sesion_aal2() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.usuario_activo(), public.mi_rol(), public.tiene_rol(text[]),
  public.mi_proceso_id(), public.es_acceso_total(), public.es_planeador(), public.sesion_aal2()
  TO authenticated;

-- -----------------------------------------------------------------------------
-- Datos iniciales: mapa de procesos de COTECNOVA
-- (Editable después desde Configuración → Estructura organizacional)
-- -----------------------------------------------------------------------------
INSERT INTO public.procesos (eje, macroproceso, nombre, orden) VALUES
  ('Estratégico', 'Gobierno Institucional (GI)', 'E-GI - Gestión Institucional', 10),
  ('Estratégico', 'Gobierno Institucional (GI)', 'E-GI - Gestión de Calidad', 11),
  ('Estratégico', 'Gobierno Institucional (GI)', 'E-GI - Gestión Jurídica', 12),
  ('Estratégico', 'Gobierno Institucional (GI)', 'E-GI - Gestión de Mercadeo', 13),
  ('Estratégico', 'Gestión de Calidad y Mejoramiento Institucional (GC)', 'E-GC - Sistemas Integrados de Gestión', 20),
  ('Estratégico', 'Gestión de Calidad y Mejoramiento Institucional (GC)', 'E-GC - Sistema de Aseguramiento Interno de Calidad', 21),
  ('Misional', 'Gestión de Formación (GF)', 'M-GF - Formación', 30),
  ('Misional', 'Investigación, Innovación y Creación (IC)', 'M-IC - Investigación', 40),
  ('Misional', 'Extensión y Relacionamiento (ER)', 'M-ER - Relación con el Sector Externo', 50),
  ('Misional', 'Bienestar Institucional (BI)', 'M-BI - Bienestar Institucional', 60),
  ('Apoyo', 'Capital Intelectual (CI)', 'A-CI - Talento Humano', 70),
  ('Apoyo', 'Gestión de TIC (GT)', 'A-GT - Gestión de TIC', 80),
  ('Apoyo', 'Financiera (FI)', 'A-FI - Financiera', 90),
  ('Apoyo', 'Gestión de Recursos Logísticos (GR)', 'A-GR - Gestión Documental', 100),
  ('Apoyo', 'Gestión de Recursos Logísticos (GR)', 'A-GR - Infraestructura Física', 101),
  ('Apoyo', 'Gestión de Recursos Logísticos (GR)', 'A-GR - Medios Educativos', 102);
