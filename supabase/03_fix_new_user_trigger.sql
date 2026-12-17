-- ============================================================================
-- ENO CONNECT — Script 03 : Correctif trigger inscription & création sans erreur
-- À exécuter dans Supabase SQL Editor pour corriger "Database error saving new user".
-- ============================================================================

-- 1. Rendre handle_new_user() tolérant aux doublons de username / email orphelin
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_founder boolean;
  v_role text;
  v_email text;
  v_full_name text;
  v_username text;
BEGIN
  v_email := nullif(lower(trim(coalesce(NEW.email, ''))), '');
  v_is_founder := (v_email = 'souleymanediagne740@gmail.com');
  v_role := CASE WHEN v_is_founder THEN 'admin' ELSE 'student' END;
  v_full_name := coalesce(
    nullif(trim(coalesce(NEW.raw_user_meta_data ->> 'full_name', '')), ''),
    split_part(coalesce(v_email, 'etudiant'), '@', 1)
  );
  v_username := nullif(lower(trim(coalesce(NEW.raw_user_meta_data ->> 'username', ''))), '');

  -- Éviter tout crash unique_violation si l'identifiant est déjà pris
  IF v_username IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.profiles WHERE lower(username) = v_username AND id <> NEW.id
  ) THEN
    v_username := v_username || '_' || substr(replace(NEW.id::text, '-', ''), 1, 4);
  END IF;

  -- Nettoyer un éventuel profil orphelin ayant le même email
  IF v_email IS NOT NULL THEN
    DELETE FROM public.profiles WHERE lower(email) = v_email AND id <> NEW.id;
  END IF;

  INSERT INTO public.profiles (id, email, username, full_name, role, is_super_admin)
  VALUES (NEW.id, v_email, v_username, v_full_name, v_role, v_is_founder)
  ON CONFLICT (id) DO UPDATE
    SET email = COALESCE(EXCLUDED.email, public.profiles.email),
        full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.profiles.full_name),
        is_super_admin = public.profiles.is_super_admin OR EXCLUDED.is_super_admin;

  INSERT INTO public.student_details (user_id, filiere, niveau, commune_origine)
  VALUES (
    NEW.id,
    nullif(NEW.raw_user_meta_data ->> 'filiere', ''),
    nullif(NEW.raw_user_meta_data ->> 'niveau', ''),
    nullif(NEW.raw_user_meta_data ->> 'commune_origine', '')
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'handle_new_user warning for %: %', NEW.id, SQLERRM;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2. Confirmer les éventuels comptes en attente d'e-mail & créer leurs profils manquants
UPDATE auth.users
SET email_confirmed_at = COALESCE(email_confirmed_at, now())
WHERE email_confirmed_at IS NULL;

INSERT INTO public.profiles (id, email, full_name, role, is_super_admin)
SELECT
  u.id,
  lower(u.email),
  coalesce(nullif(u.raw_user_meta_data ->> 'full_name', ''), split_part(u.email, '@', 1)),
  CASE WHEN lower(u.email) = 'souleymanediagne740@gmail.com' THEN 'admin' ELSE 'student' END,
  (lower(u.email) = 'souleymanediagne740@gmail.com')
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE p.id IS NULL
ON CONFLICT (id) DO NOTHING;

-- 3. Sécuriser admin_provision_staff_profile contre tout conflit de username/email
CREATE OR REPLACE FUNCTION public.admin_provision_staff_profile(
  p_user_id uuid,
  p_email text,
  p_full_name text,
  p_username text,
  p_role text,
  p_bio text DEFAULT NULL,
  p_specialties text[] DEFAULT '{}'::text[]
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles;
  v_email text;
  v_username text;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Action réservée au Super Administrateur.';
  END IF;

  IF p_role NOT IN ('student', 'correspondent', 'mentor', 'admin') THEN
    RAISE EXCEPTION 'Rôle invalide : %', p_role;
  END IF;

  v_email := lower(trim(p_email));
  v_username := nullif(lower(trim(coalesce(p_username, ''))), '');

  IF v_username IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.profiles WHERE lower(username) = v_username AND id <> p_user_id
  ) THEN
    v_username := v_username || '_' || substr(replace(p_user_id::text, '-', ''), 1, 4);
  END IF;

  DELETE FROM public.profiles WHERE lower(email) = v_email AND id <> p_user_id;

  INSERT INTO public.profiles (id, email, username, full_name, role, bio, is_active)
  VALUES (
    p_user_id,
    v_email,
    v_username,
    trim(p_full_name),
    p_role,
    p_bio,
    true
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        username = COALESCE(EXCLUDED.username, public.profiles.username),
        full_name = EXCLUDED.full_name,
        role = EXCLUDED.role,
        bio = COALESCE(EXCLUDED.bio, public.profiles.bio),
        is_active = true
  RETURNING * INTO v_profile;

  IF p_role = 'mentor' THEN
    INSERT INTO public.mentors (user_id, specialties, bio, is_verified)
    VALUES (p_user_id, COALESCE(p_specialties, '{}'::text[]), p_bio, true)
    ON CONFLICT (user_id) DO UPDATE
      SET specialties = EXCLUDED.specialties,
          bio = COALESCE(EXCLUDED.bio, public.mentors.bio),
          is_verified = true;
  END IF;

  INSERT INTO public.activity_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    auth.uid(),
    'admin_provision_staff',
    'profiles',
    p_user_id::text,
    jsonb_build_object('role', p_role, 'username', v_username, 'email', v_email)
  );

  RETURN v_profile;
END;
$$;

-- 4. RPC Super Admin pour promouvoir un compte déjà inscrit par son email
CREATE OR REPLACE FUNCTION public.admin_promote_by_email(
  p_email text,
  p_full_name text,
  p_username text,
  p_role text,
  p_bio text DEFAULT NULL
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
  v_profile public.profiles;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Action réservée au Super Administrateur.';
  END IF;

  IF p_role NOT IN ('student', 'correspondent', 'mentor', 'admin') THEN
    RAISE EXCEPTION 'Rôle invalide : %', p_role;
  END IF;

  SELECT id INTO v_uid
  FROM auth.users
  WHERE lower(email) = lower(trim(p_email))
  LIMIT 1;

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Aucun compte trouvé avec cet email.';
  END IF;

  SELECT * INTO v_profile FROM public.admin_provision_staff_profile(
    v_uid,
    p_email,
    p_full_name,
    p_username,
    p_role,
    p_bio,
    CASE WHEN p_bio IS NOT NULL AND p_bio <> '' THEN ARRAY[p_bio] ELSE '{}'::text[] END
  );

  RETURN v_profile;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_promote_by_email(text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_promote_by_email(text, text, text, text, text) TO authenticated;
