-- ============================================================================
-- ENO CONNECT — Script 05 : Numéro WhatsApp sur les demandes d'aide
-- À exécuter dans Supabase SQL Editor (idempotent, non destructif).
-- ============================================================================

ALTER TABLE public.support_requests
  ADD COLUMN IF NOT EXISTS contact_phone text;
