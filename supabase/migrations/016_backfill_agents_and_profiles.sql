-- ============================================================
-- Schema-only migration (placeholder).
--
-- Original NCC version contained production data operations: INSERTs
-- of specific staff members, backfill UPDATEs keyed on real UUIDs,
-- and seeding of real license/compliance records. Those operations
-- have been removed for the EVE clone.
--
-- This migration intentionally performs no schema change. The file
-- is preserved so the migration numbering chain stays intact.
--
-- Seed data belongs in supabase/seed.sql (EVE will write this fresh
-- for its own ICP).
-- ============================================================

-- No-op. See header.
SELECT 1;
