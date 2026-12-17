-- ============================================================================
-- ENO CONNECT — Script 04 : Messagerie Parrain/Étudiant, Téléphone/WhatsApp & Realtime
-- À exécuter dans Supabase SQL Editor (non destructif, idempotent).
-- ============================================================================

-- 1. Mettre à jour handle_new_user() pour enregistrer aussi le numéro de téléphone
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
  v_phone text;
BEGIN
  v_email := nullif(lower(trim(coalesce(NEW.email, ''))), '');
  v_is_founder := (v_email = 'souleymanediagne740@gmail.com');
  v_role := CASE WHEN v_is_founder THEN 'admin' ELSE 'student' END;
  v_full_name := coalesce(
    nullif(trim(coalesce(NEW.raw_user_meta_data ->> 'full_name', '')), ''),
    split_part(coalesce(v_email, 'etudiant'), '@', 1)
  );
  v_username := nullif(lower(trim(coalesce(NEW.raw_user_meta_data ->> 'username', ''))), '');
  v_phone := nullif(trim(coalesce(NEW.raw_user_meta_data ->> 'phone', '')), '');

  IF v_username IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.profiles WHERE lower(username) = v_username AND id <> NEW.id
  ) THEN
    v_username := v_username || '_' || substr(replace(NEW.id::text, '-', ''), 1, 4);
  END IF;

  IF v_email IS NOT NULL THEN
    DELETE FROM public.profiles WHERE lower(email) = v_email AND id <> NEW.id;
  END IF;

  INSERT INTO public.profiles (id, email, username, full_name, phone, role, is_super_admin)
  VALUES (NEW.id, v_email, v_username, v_full_name, v_phone, v_role, v_is_founder)
  ON CONFLICT (id) DO UPDATE
    SET email = COALESCE(EXCLUDED.email, public.profiles.email),
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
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

-- 2. Permettre aux parrains et correspondants de voir les profils (nom, téléphone)
--    des étudiants qui leur ont envoyé une demande de parrainage ou partagent une discussion.
DROP POLICY IF EXISTS "profiles_select_authenticated" ON public.profiles;
CREATE POLICY "profiles_select_authenticated" ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR public.is_correspondent_or_admin()
    OR role IN ('mentor', 'correspondent', 'admin')
    OR EXISTS (
      SELECT 1 FROM public.mentorships ms
      WHERE ms.mentor_id = auth.uid() AND ms.student_id = profiles.id
    )
    OR EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE auth.uid() = ANY(c.participant_ids) AND profiles.id = ANY(c.participant_ids)
    )
  );

-- 3. Mettre à jour admin_provision_staff_profile et admin_promote_by_email pour accepter p_phone
CREATE OR REPLACE FUNCTION public.admin_provision_staff_profile(
  p_user_id uuid,
  p_email text,
  p_full_name text,
  p_username text,
  p_role text,
  p_bio text DEFAULT NULL,
  p_specialties text[] DEFAULT '{}'::text[],
  p_phone text DEFAULT NULL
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
  v_phone text;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Action réservée au Super Administrateur.';
  END IF;

  IF p_role NOT IN ('student', 'correspondent', 'mentor', 'admin') THEN
    RAISE EXCEPTION 'Rôle invalide : %', p_role;
  END IF;

  v_email := lower(trim(p_email));
  v_username := nullif(lower(trim(coalesce(p_username, ''))), '');
  v_phone := nullif(trim(coalesce(p_phone, '')), '');

  IF v_username IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.profiles WHERE lower(username) = v_username AND id <> p_user_id
  ) THEN
    v_username := v_username || '_' || substr(replace(p_user_id::text, '-', ''), 1, 4);
  END IF;

  DELETE FROM public.profiles WHERE lower(email) = v_email AND id <> p_user_id;

  INSERT INTO public.profiles (id, email, username, full_name, phone, role, bio, is_active)
  VALUES (
    p_user_id,
    v_email,
    v_username,
    trim(p_full_name),
    v_phone,
    p_role,
    p_bio,
    true
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        username = COALESCE(EXCLUDED.username, public.profiles.username),
        full_name = EXCLUDED.full_name,
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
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

CREATE OR REPLACE FUNCTION public.admin_promote_by_email(
  p_email text,
  p_full_name text,
  p_username text,
  p_role text,
  p_bio text DEFAULT NULL,
  p_phone text DEFAULT NULL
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
    CASE WHEN p_bio IS NOT NULL AND p_bio <> '' THEN ARRAY[p_bio] ELSE '{}'::text[] END,
    p_phone
  );

  RETURN v_profile;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_provision_staff_profile(uuid, text, text, text, text, text, text[], text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_provision_staff_profile(uuid, text, text, text, text, text, text[], text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_promote_by_email(text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_promote_by_email(text, text, text, text, text, text) TO authenticated;

-- 4. Notification automatique lorsqu'un message est envoyé dans une conversation
CREATE OR REPLACE FUNCTION public.notify_on_new_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conv public.conversations;
  v_sender_name text;
  v_recipient uuid;
BEGIN
  SELECT * INTO v_conv FROM public.conversations WHERE id = NEW.conversation_id;
  IF v_conv.id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT coalesce(full_name, email, 'Un utilisateur') INTO v_sender_name
  FROM public.profiles WHERE id = NEW.sender_id;

  FOREACH v_recipient IN ARRAY v_conv.participant_ids
  LOOP
    IF v_recipient <> NEW.sender_id THEN
      INSERT INTO public.notifications (user_id, title, body, type, link)
      VALUES (
        v_recipient,
        'Nouveau message de ' || v_sender_name,
        left(NEW.content, 120),
        'message',
        'espace.html#messages'
      );
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_new_message ON public.messages;
CREATE TRIGGER trg_notify_new_message
  AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.notify_on_new_message();

-- 5. Activer Realtime aussi sur conversations et mentorships
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'conversations'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'mentorships'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.mentorships;
  END IF;
END $$;
