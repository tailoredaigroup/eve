-- Migration 004: Clerk → Supabase Auth
-- Rename clerk_user_id to auth_user_id, update RLS policies

-- ============================================================
-- Rename column
-- ============================================================
ALTER TABLE agents RENAME COLUMN clerk_user_id TO auth_user_id;

-- ============================================================
-- Drop old RLS policies that reference clerk_user_id
-- ============================================================
DROP POLICY IF EXISTS agents_admin_insert ON agents;
DROP POLICY IF EXISTS agents_admin_update ON agents;
DROP POLICY IF EXISTS agents_admin_delete ON agents;
DROP POLICY IF EXISTS contacts_delete ON contacts;
DROP POLICY IF EXISTS routing_admin_insert ON routing_rules;
DROP POLICY IF EXISTS routing_admin_update ON routing_rules;
DROP POLICY IF EXISTS routing_admin_delete ON routing_rules;

-- ============================================================
-- Recreate policies using auth_user_id and auth.uid()
-- With Supabase Auth, auth.uid() returns the Supabase user UUID
-- ============================================================

-- Agents: only admins can insert/update/delete agents
CREATE POLICY agents_admin_insert ON agents
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

CREATE POLICY agents_admin_update ON agents
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

CREATE POLICY agents_admin_delete ON agents
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

-- Contacts: only admins can delete
CREATE POLICY contacts_delete ON contacts
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

-- Routing rules: admins can write
CREATE POLICY routing_admin_insert ON routing_rules
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

CREATE POLICY routing_admin_update ON routing_rules
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

CREATE POLICY routing_admin_delete ON routing_rules
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );
