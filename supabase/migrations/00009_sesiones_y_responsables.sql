-- =============================================================================
-- 00009 · Cierre de sesiones al restablecer el 2FA y responsables eliminados
-- =============================================================================
-- Problema 1: la Edge Function `reset-user-mfa` llama a
--   `admin_revoke_user_sessions`, que no existía: se borraba el doble factor
--   pero las sesiones AAL2 ya abiertas del usuario seguían vivas.
-- Decisión: crearla, ejecutable solo por `service_role`. Un token de acceso ya
--   emitido sigue siendo válido hasta que vence, pero no se puede renovar.
--
-- Problema 2: al eliminar un usuario, su id quedaba en
--   `tareas_planeacion.responsables_ids` (un arreglo no admite llave foránea) y
--   `validar_responsables` rechazaba toda edición posterior de la tarea.
-- Decisión: quitarlo de las tareas compartidas al borrar el perfil. Si era el
--   único responsable se conserva el id (la tabla exige al menos uno y no se
--   debe impedir el borrado) y, al editar la tarea, se pide asignar a otra persona.
--
-- Cómo ejecutarla: `npx supabase db push --remote`. Idempotente.

-- -----------------------------------------------------------------------------
-- 1. Cerrar las sesiones de un usuario
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_revoke_user_sessions(target_user_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  -- Los refresh tokens se borran en cascada con la sesión.
  DELETE FROM auth.sessions WHERE user_id = target_user_id;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_revoke_user_sessions(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_revoke_user_sessions(uuid) TO service_role;

-- -----------------------------------------------------------------------------
-- 2. Responsables eliminados
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validar_responsables()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  previos uuid[] := '{}';
  validos uuid[];
BEGIN
  IF TG_OP = 'UPDATE' THEN
    previos := OLD.responsables_ids;
  END IF;

  -- Un id inexistente solo se tolera si ya estaba en la tarea (cuenta eliminada).
  IF EXISTS (
    SELECT 1 FROM unnest(NEW.responsables_ids) AS r(id)
    WHERE NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = r.id)
      AND NOT (r.id = ANY (previos))
  ) THEN
    RAISE EXCEPTION 'Uno o más responsables no existen en la plataforma';
  END IF;

  validos := ARRAY(
    SELECT DISTINCT r.id FROM unnest(NEW.responsables_ids) AS r(id)
    JOIN public.profiles p ON p.id = r.id
  );
  IF cardinality(validos) = 0 THEN
    RAISE EXCEPTION 'Asigna al menos un responsable con cuenta en la plataforma';
  END IF;

  NEW.responsables_ids := validos;
  RETURN NEW;
END;
$$;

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
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS profiles_quitar_responsable ON public.profiles;
CREATE TRIGGER profiles_quitar_responsable
  AFTER DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.quitar_responsable_eliminado();

REVOKE EXECUTE ON FUNCTION public.validar_responsables(), public.quitar_responsable_eliminado()
  FROM PUBLIC, anon, authenticated;

-- Limpiar las tareas que ya tuvieran cuentas eliminadas junto a otras vigentes.
UPDATE public.tareas_planeacion t
SET responsables_ids = ARRAY(
  SELECT r.id FROM unnest(t.responsables_ids) AS r(id)
  JOIN public.profiles p ON p.id = r.id
)
WHERE EXISTS (
    SELECT 1 FROM unnest(t.responsables_ids) AS r(id)
    WHERE NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = r.id)
  )
  AND EXISTS (
    SELECT 1 FROM unnest(t.responsables_ids) AS r(id)
    JOIN public.profiles p ON p.id = r.id
  );
