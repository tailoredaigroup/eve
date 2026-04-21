-- ============================================================
-- Schema-only migration.
--
-- Original NCC version also performed data operations keyed on
-- specific staff UUIDs (assigning coordinator role, unassigning
-- contacts). Those operations have been removed for the EVE clone.
-- Seed data belongs in supabase/seed.sql.
-- ============================================================

-- Add 'coordinator' role to the agents CHECK constraint.
ALTER TABLE agents DROP CONSTRAINT IF EXISTS agents_role_check;
ALTER TABLE agents ADD CONSTRAINT agents_role_check
  CHECK (role IN ('admin', 'coordinator', 'agent'));
