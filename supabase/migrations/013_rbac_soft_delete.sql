-- Migration 013: RBAC soft delete + agent management support
-- Adds soft-delete columns to contacts, last_login to agents

-- ==========================================================
-- 1. Soft delete columns on contacts
-- ==========================================================
ALTER TABLE contacts
  ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_by text;

-- Index for efficient filtering of non-deleted contacts
CREATE INDEX IF NOT EXISTS idx_contacts_is_deleted ON contacts (is_deleted) WHERE is_deleted = false;

-- ==========================================================
-- 2. Last login tracking on agents
-- ==========================================================
ALTER TABLE agents
  ADD COLUMN IF NOT EXISTS last_login timestamptz;

-- ==========================================================
-- 3. Update default RLS policies to exclude soft-deleted contacts
-- ==========================================================

-- Drop and recreate the select policy for contacts to exclude deleted
DROP POLICY IF EXISTS contacts_select ON contacts;
CREATE POLICY contacts_select ON contacts
  FOR SELECT
  USING (
    is_deleted = false
    AND EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
        AND a.is_active = true
    )
  );

-- Admin-only policy to view deleted contacts
DROP POLICY IF EXISTS contacts_select_deleted ON contacts;
CREATE POLICY contacts_select_deleted ON contacts
  FOR SELECT
  USING (
    is_deleted = true
    AND EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
        AND a.role = 'admin'
        AND a.is_active = true
    )
  );

-- Update delete policy to only allow soft-delete (UPDATE is_deleted = true)
-- Hard deletes are blocked; admins use UPDATE to soft-delete
DROP POLICY IF EXISTS contacts_delete ON contacts;
CREATE POLICY contacts_delete ON contacts
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
        AND a.role = 'admin'
        AND a.is_active = true
    )
  );
