-- =============================================================================
-- 00007 · Primer administrador
-- =============================================================================
-- La cuenta desarrolloweb@cotecnova.edu.co entra como Rector y activa desde su
-- primer inicio de sesión con Google (las demás siguen entrando como
-- colaborador inactivo hasta que un administrador las active).
-- Si el perfil ya existe, se promueve de una vez.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  es_admin_inicial boolean := lower(NEW.email) = 'desarrolloweb@cotecnova.edu.co';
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
    CASE WHEN es_admin_inicial THEN 'rector' ELSE 'colaborador' END,
    es_admin_inicial
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

UPDATE public.profiles
SET role = 'rector', activo = true
WHERE lower(email) = 'desarrolloweb@cotecnova.edu.co';
