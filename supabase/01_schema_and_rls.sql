-- ============================================================================
-- ENO CONNECT — Script 01 : Schéma PostgreSQL, Triggers, RPC & RLS
-- Projet Supabase : https://cisuhiwcggvlqafkmdkh.supabase.co
--
-- SCRIPT IDEMPOTENT ET NON DESTRUCTIF :
-- - Utilise CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS.
-- - Ne supprime aucune table ni aucune donnée existante.
-- - Exécuter dans : Supabase Dashboard > SQL Editor > New Query.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. PROFILES & RÔLES
-- Rôles supportés : 'student' (étudiant), 'correspondent' (correspondant),
--                   'mentor' (parrain), 'admin' (administrateur).
-- Le compte fondateur souleymanediagne740@gmail.com reçoit is_super_admin = true.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text UNIQUE,
  username text UNIQUE,
  full_name text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'student'
    CHECK (role IN ('student', 'correspondent', 'mentor', 'admin')),
  is_super_admin boolean NOT NULL DEFAULT false,
  avatar_url text,
  phone text,
  bio text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.student_details (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  student_code text,
  filiere text,
  niveau text,
  promotion text,
  commune_origine text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 2. CATÉGORIES & DEMANDES D'ACCOMPAGNEMENT
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.request_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  name text NOT NULL,
  description text,
  icon text DEFAULT 'help-circle',
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.request_categories (slug, name, description, icon, sort_order)
VALUES
  ('orientation', 'Accueil & Orientation', 'Questions sur les locaux, bureaux, salles et arrivée à l''ENO de Keur Massar.', 'compass', 1),
  ('scolarite', 'Démarches & Scolarité', 'Accompagnement sur les démarches administratives, attestations et dossiers.', 'file-text', 2),
  ('pedagogie', 'Aide Pédagogique & Cours', 'Difficultés sur un module, méthodologie ou préparation d''examens.', 'book-open', 3),
  ('technique', 'Outils Numériques & Plateforme', 'Aide sur l''espace numérique, Wi-Fi, équipements ou accès.', 'laptop', 4),
  ('vie-etudiante', 'Vie Étudiante & Logistique', 'Transport, entraide entre étudiants venant d''autres communes ou régions.', 'users', 5),
  ('autre', 'Autre Demande', 'Toute autre question nécessitant l''orientation d''un correspondant.', 'message-square', 6)
ON CONFLICT (slug) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.support_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id uuid REFERENCES public.request_categories(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text NOT NULL,
  priority text NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'assigned', 'in_progress', 'resolved', 'closed')),
  location_ref text,
  contact_phone text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.request_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.support_requests(id) ON DELETE CASCADE,
  correspondent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  note text,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (request_id, correspondent_id)
);

-- ----------------------------------------------------------------------------
-- 3. PARRAINAGE (MENTORS & MENTORSHIPS)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.mentors (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  specialties text[] NOT NULL DEFAULT '{}',
  filiere text,
  niveau_min text,
  availability text DEFAULT 'Disponible',
  max_students integer NOT NULL DEFAULT 5,
  bio text,
  is_verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.mentorships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mentor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject text NOT NULL,
  goals text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'completed', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 4. MESSAGERIE, PIÈCES JOINTES & NOTIFICATIONS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL DEFAULT 'Discussion',
  type text NOT NULL DEFAULT 'direct'
    CHECK (type IN ('support', 'mentorship', 'direct')),
  request_id uuid REFERENCES public.support_requests(id) ON DELETE SET NULL,
  mentorship_id uuid REFERENCES public.mentorships(id) ON DELETE SET NULL,
  participant_ids uuid[] NOT NULL DEFAULT '{}',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content text NOT NULL,
  read_by uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  request_id uuid REFERENCES public.support_requests(id) ON DELETE CASCADE,
  message_id uuid REFERENCES public.messages(id) ON DELETE CASCADE,
  storage_bucket text NOT NULL DEFAULT 'private-attachments',
  storage_path text NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  file_size bigint NOT NULL DEFAULT 0,
  is_private boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  type text NOT NULL DEFAULT 'info',
  link text,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 5. ÉVALUATIONS, JOURNAL D'ACTIVITÉ & CONSENTEMENTS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.evaluations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  evaluator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  request_id uuid REFERENCES public.support_requests(id) ON DELETE SET NULL,
  mentorship_id uuid REFERENCES public.mentorships(id) ON DELETE SET NULL,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text,
  entity_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.consent_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  consent_type text NOT NULL,
  version text NOT NULL DEFAULT '1.0',
  accepted boolean NOT NULL DEFAULT true,
  user_agent text,
  accepted_at timestamptz NOT NULL DEFAULT now()
);

-- Index utiles pour les performances
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_support_requests_requester ON public.support_requests(requester_id);
CREATE INDEX IF NOT EXISTS idx_support_requests_status ON public.support_requests(status);
CREATE INDEX IF NOT EXISTS idx_mentorships_student ON public.mentorships(student_id);
CREATE INDEX IF NOT EXISTS idx_mentorships_mentor ON public.mentorships(mentor_id);
CREATE INDEX IF NOT EXISTS idx_conversations_participants ON public.conversations USING GIN(participant_ids);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON public.messages(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at DESC);

-- ----------------------------------------------------------------------------
-- 6. FONCTIONS HELPER (SECURITY DEFINER pour éviter toute récursion RLS)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND (role = 'admin' OR is_super_admin = true)
  );
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND is_super_admin = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_correspondent_or_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND (role IN ('correspondent', 'admin') OR is_super_admin = true)
  );
$$;

-- Création automatique du profil lors d'une inscription Supabase Auth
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

  -- Éviter tout crash unique_violation si l'identifiant est déjà utilisé par un autre compte
  IF v_username IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.profiles WHERE lower(username) = v_username AND id <> NEW.id
  ) THEN
    v_username := v_username || '_' || substr(replace(NEW.id::text, '-', ''), 1, 4);
  END IF;

  -- Nettoyer un éventuel profil orphelin ayant le même email avec un ancien id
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

-- Triggers updated_at
DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_support_requests_updated_at ON public.support_requests;
CREATE TRIGGER trg_support_requests_updated_at BEFORE UPDATE ON public.support_requests FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_mentors_updated_at ON public.mentors;
CREATE TRIGGER trg_mentors_updated_at BEFORE UPDATE ON public.mentors FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_mentorships_updated_at ON public.mentorships;
CREATE TRIGGER trg_mentorships_updated_at BEFORE UPDATE ON public.mentorships FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Mettre à jour last_message_at sur conversations quand un message arrive
CREATE OR REPLACE FUNCTION public.touch_conversation_last_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.conversations
  SET last_message_at = NEW.created_at
  WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_touch_conversation ON public.messages;
CREATE TRIGGER trg_touch_conversation
  AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.touch_conversation_last_message();

-- ----------------------------------------------------------------------------
-- 7. RPC SÉCURISÉE SUPER ADMIN : PROVISIONNEMENT CORRESPONDANT / PARRAIN
-- Permet au Super Admin (et UNIQUEMENT à lui) d'attribuer le rôle
-- 'correspondent', 'mentor' ou 'admin' et un identifiant unique après création.
-- ----------------------------------------------------------------------------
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

  -- Éviter tout conflit unique sur username si déjà pris par un autre compte
  IF v_username IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.profiles WHERE lower(username) = v_username AND id <> p_user_id
  ) THEN
    v_username := v_username || '_' || substr(replace(p_user_id::text, '-', ''), 1, 4);
  END IF;

  -- Nettoyer un éventuel profil orphelin sur le même email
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
    jsonb_build_object('role', p_role, 'username', p_username, 'email', p_email)
  );

  RETURN v_profile;
END;
$$;

-- Permettre la connexion par identifiant (username) en résolvant l'email associé
CREATE OR REPLACE FUNCTION public.resolve_login_email(p_identifier text)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT email
  FROM public.profiles
  WHERE lower(username) = lower(trim(p_identifier))
     OR lower(email) = lower(trim(p_identifier))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.admin_provision_staff_profile(uuid, text, text, text, text, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_provision_staff_profile(uuid, text, text, text, text, text, text[]) TO authenticated;

REVOKE ALL ON FUNCTION public.resolve_login_email(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_login_email(text) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 8. ROW LEVEL SECURITY (RLS) SUR TOUTES LES TABLES
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.request_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.request_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mentors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mentorships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_records ENABLE ROW LEVEL SECURITY;

-- PROFILES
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

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid() AND role = 'student' AND is_super_admin = false);

DROP POLICY IF EXISTS "profiles_update_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_update_own_or_admin" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (
    (id = auth.uid() AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid()) AND is_super_admin = (SELECT p.is_super_admin FROM public.profiles p WHERE p.id = auth.uid()))
    OR public.is_super_admin()
    OR (public.is_admin() AND is_super_admin = false)
  );

-- STUDENT_DETAILS
DROP POLICY IF EXISTS "student_details_select" ON public.student_details;
CREATE POLICY "student_details_select" ON public.student_details
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_correspondent_or_admin());

DROP POLICY IF EXISTS "student_details_upsert_own" ON public.student_details;
CREATE POLICY "student_details_upsert_own" ON public.student_details
  FOR ALL TO authenticated
  USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());

-- REQUEST_CATEGORIES
DROP POLICY IF EXISTS "request_categories_read_all" ON public.request_categories;
CREATE POLICY "request_categories_read_all" ON public.request_categories
  FOR SELECT TO anon, authenticated
  USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS "request_categories_admin_manage" ON public.request_categories;
CREATE POLICY "request_categories_admin_manage" ON public.request_categories
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- SUPPORT_REQUESTS
DROP POLICY IF EXISTS "support_requests_select" ON public.support_requests;
CREATE POLICY "support_requests_select" ON public.support_requests
  FOR SELECT TO authenticated
  USING (requester_id = auth.uid() OR public.is_correspondent_or_admin());

DROP POLICY IF EXISTS "support_requests_insert_own" ON public.support_requests;
CREATE POLICY "support_requests_insert_own" ON public.support_requests
  FOR INSERT TO authenticated
  WITH CHECK (requester_id = auth.uid());

DROP POLICY IF EXISTS "support_requests_update" ON public.support_requests;
CREATE POLICY "support_requests_update" ON public.support_requests
  FOR UPDATE TO authenticated
  USING (requester_id = auth.uid() OR public.is_correspondent_or_admin())
  WITH CHECK (requester_id = auth.uid() OR public.is_correspondent_or_admin());

-- REQUEST_ASSIGNMENTS
DROP POLICY IF EXISTS "request_assignments_select" ON public.request_assignments;
CREATE POLICY "request_assignments_select" ON public.request_assignments
  FOR SELECT TO authenticated
  USING (
    correspondent_id = auth.uid()
    OR public.is_correspondent_or_admin()
    OR EXISTS (SELECT 1 FROM public.support_requests sr WHERE sr.id = request_id AND sr.requester_id = auth.uid())
  );

DROP POLICY IF EXISTS "request_assignments_manage" ON public.request_assignments;
CREATE POLICY "request_assignments_manage" ON public.request_assignments
  FOR ALL TO authenticated
  USING (public.is_correspondent_or_admin())
  WITH CHECK (public.is_correspondent_or_admin());

-- MENTORS
DROP POLICY IF EXISTS "mentors_select_all_auth" ON public.mentors;
CREATE POLICY "mentors_select_all_auth" ON public.mentors
  FOR SELECT TO authenticated
  USING (is_verified = true OR user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "mentors_manage_own_or_admin" ON public.mentors;
CREATE POLICY "mentors_manage_own_or_admin" ON public.mentors
  FOR ALL TO authenticated
  USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());

-- MENTORSHIPS
DROP POLICY IF EXISTS "mentorships_select" ON public.mentorships;
CREATE POLICY "mentorships_select" ON public.mentorships
  FOR SELECT TO authenticated
  USING (student_id = auth.uid() OR mentor_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "mentorships_insert_student" ON public.mentorships;
CREATE POLICY "mentorships_insert_student" ON public.mentorships
  FOR INSERT TO authenticated
  WITH CHECK (student_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "mentorships_update_parties" ON public.mentorships;
CREATE POLICY "mentorships_update_parties" ON public.mentorships
  FOR UPDATE TO authenticated
  USING (student_id = auth.uid() OR mentor_id = auth.uid() OR public.is_admin())
  WITH CHECK (student_id = auth.uid() OR mentor_id = auth.uid() OR public.is_admin());

-- CONVERSATIONS
DROP POLICY IF EXISTS "conversations_select_participant" ON public.conversations;
CREATE POLICY "conversations_select_participant" ON public.conversations
  FOR SELECT TO authenticated
  USING (auth.uid() = ANY(participant_ids) OR public.is_correspondent_or_admin());

DROP POLICY IF EXISTS "conversations_insert_participant" ON public.conversations;
CREATE POLICY "conversations_insert_participant" ON public.conversations
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = ANY(participant_ids) OR public.is_correspondent_or_admin());

DROP POLICY IF EXISTS "conversations_update_participant" ON public.conversations;
CREATE POLICY "conversations_update_participant" ON public.conversations
  FOR UPDATE TO authenticated
  USING (auth.uid() = ANY(participant_ids) OR public.is_correspondent_or_admin())
  WITH CHECK (auth.uid() = ANY(participant_ids) OR public.is_correspondent_or_admin());

-- MESSAGES
DROP POLICY IF EXISTS "messages_select_participant" ON public.messages;
CREATE POLICY "messages_select_participant" ON public.messages
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = conversation_id
        AND (auth.uid() = ANY(c.participant_ids) OR public.is_correspondent_or_admin())
    )
  );

DROP POLICY IF EXISTS "messages_insert_participant" ON public.messages;
CREATE POLICY "messages_insert_participant" ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = conversation_id
        AND (auth.uid() = ANY(c.participant_ids) OR public.is_correspondent_or_admin())
    )
  );

-- ATTACHMENTS
DROP POLICY IF EXISTS "attachments_select" ON public.attachments;
CREATE POLICY "attachments_select" ON public.attachments
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.is_correspondent_or_admin());

DROP POLICY IF EXISTS "attachments_insert_own" ON public.attachments;
CREATE POLICY "attachments_insert_own" ON public.attachments
  FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());

-- NOTIFICATIONS
DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own" ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "notifications_insert_auth" ON public.notifications;
CREATE POLICY "notifications_insert_auth" ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() OR public.is_correspondent_or_admin() OR current_user_role() = 'mentor');

DROP POLICY IF EXISTS "notifications_update_own" ON public.notifications;
CREATE POLICY "notifications_update_own" ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- EVALUATIONS
DROP POLICY IF EXISTS "evaluations_select" ON public.evaluations;
CREATE POLICY "evaluations_select" ON public.evaluations
  FOR SELECT TO authenticated
  USING (evaluator_id = auth.uid() OR target_user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "evaluations_insert_own" ON public.evaluations;
CREATE POLICY "evaluations_insert_own" ON public.evaluations
  FOR INSERT TO authenticated
  WITH CHECK (evaluator_id = auth.uid());

-- ACTIVITY_LOGS
DROP POLICY IF EXISTS "activity_logs_select_admin_or_own" ON public.activity_logs;
CREATE POLICY "activity_logs_select_admin_or_own" ON public.activity_logs
  FOR SELECT TO authenticated
  USING (actor_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "activity_logs_insert_own" ON public.activity_logs;
CREATE POLICY "activity_logs_insert_own" ON public.activity_logs
  FOR INSERT TO authenticated
  WITH CHECK (actor_id = auth.uid() OR actor_id IS NULL);

-- CONSENT_RECORDS
DROP POLICY IF EXISTS "consent_records_select_own_or_admin" ON public.consent_records;
CREATE POLICY "consent_records_select_own_or_admin" ON public.consent_records
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "consent_records_insert_own" ON public.consent_records;
CREATE POLICY "consent_records_insert_own" ON public.consent_records
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
