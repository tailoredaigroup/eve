-- ============================================================
-- Schema-only migration.
--
-- Original NCC version also performed data UPDATEs keyed on specific
-- staff UUIDs (flipping is_realtor for non-producing roles). Those
-- operations have been removed for the EVE clone. Seed data belongs
-- in supabase/seed.sql.
-- ============================================================

-- Add is_realtor flag to agents table.
-- Separates access control (role) from business function (producing agent).
ALTER TABLE agents ADD COLUMN IF NOT EXISTS is_realtor BOOLEAN NOT NULL DEFAULT true;
