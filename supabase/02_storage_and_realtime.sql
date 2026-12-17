-- ============================================================================
-- ENO CONNECT — Script 02 : Supabase Storage Privé & Realtime
-- À exécuter APRÈS 01_schema_and_rls.sql dans Supabase SQL Editor.
-- ============================================================================

-- 1. Création du bucket privé pour les pièces jointes sensibles (PDF, justificatifs)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'private-attachments',
  'private-attachments',
  false,
  10485760, -- 10 Mo max par pièce jointe privée
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- 2. Politiques RLS sur storage.objects pour 'private-attachments'
-- Chaque utilisateur écrit uniquement dans son propre sous-dossier : <user_id>/...
DROP POLICY IF EXISTS "private_attachments_insert_own" ON storage.objects;
CREATE POLICY "private_attachments_insert_own" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'private-attachments'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "private_attachments_select_owner_or_staff" ON storage.objects;
CREATE POLICY "private_attachments_select_owner_or_staff" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'private-attachments'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_correspondent_or_admin()
    )
  );

DROP POLICY IF EXISTS "private_attachments_delete_own_or_admin" ON storage.objects;
CREATE POLICY "private_attachments_delete_own_or_admin" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'private-attachments'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

-- 3. Activation de Supabase Realtime sur les tables de messagerie, notifications et demandes
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'support_requests'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.support_requests;
  END IF;
END $$;
