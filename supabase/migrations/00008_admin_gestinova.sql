-- =============================================================================
-- 00008 · Cuenta gestinova@cotecnova.edu.co como Admin General
-- =============================================================================
-- Problema: la cuenta institucional gestinova@cotecnova.edu.co entró con Google
-- y quedó como colaborador inactivo ("Tu cuenta está pendiente").
-- Decisión: activarla como Admin General (`admin`) y que, si se vuelve a crear
-- (p. ej. tras borrarla), entre ya activa con ese rol. Se mantiene
-- desarrolloweb@cotecnova.edu.co como Rector (00007).
-- Idempotente: CREATE OR REPLACE + UPDATE.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  correo text := lower(NEW.email);
  rol_inicial text := CASE correo
    WHEN 'desarrolloweb@cotecnova.edu.co' THEN 'rector'
    WHEN 'gestinova@cotecnova.edu.co'     THEN 'admin'
    ELSE 'colaborador'
  END;
BEGIN
  IF NEW.email IS NULL OR correo NOT LIKE '%@cotecnova.edu.co' THEN
    RAISE EXCEPTION 'Solo se permiten cuentas @cotecnova.edu.co';
  END IF;

  INSERT INTO public.profiles (id, email, nombre_completo, avatar_url, role, activo)
  VALUES (
    NEW.id,
    correo,
    coalesce(
      NEW.raw_user_meta_data ->> 'full_name',
      NEW.raw_user_meta_data ->> 'name',
      split_part(NEW.email, '@', 1)
    ),
    coalesce(NEW.raw_user_meta_data ->> 'avatar_url', NEW.raw_user_meta_data ->> 'picture'),
    rol_inicial,
    rol_inicial <> 'colaborador'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

UPDATE public.profiles
SET role = 'admin', activo = true
WHERE lower(email) = 'gestinova@cotecnova.edu.co';
