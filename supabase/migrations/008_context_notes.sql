-- Migration 008: Context Notes (Intelligence Layer - Slice 1)
-- Ownership flags on agents/contacts that Nat must check before making recommendations.
-- Admin-only access via RLS.

-- ============================================================
-- Table: context_notes
-- ============================================================

CREATE TABLE context_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL CHECK (entity_type IN ('contact', 'agent')),
  entity_id UUID NOT NULL,
  note TEXT NOT NULL,
  is_active BOOLEAN DEFAULT TRUE,
  created_by UUID NOT NULL,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- Indexes
-- ============================================================

CREATE INDEX idx_context_notes_entity ON context_notes(entity_type, entity_id, is_active);
CREATE INDEX idx_context_notes_expires ON context_notes(expires_at) WHERE expires_at IS NOT NULL AND is_active = TRUE;

-- ============================================================
-- Row Level Security
-- ============================================================

ALTER TABLE context_notes ENABLE ROW LEVEL SECURITY;

-- Service role bypasses RLS
CREATE POLICY "service_role_all_context_notes" ON context_notes
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- Only admin can read/write context notes
CREATE POLICY "admin_all_context_notes" ON context_notes
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM agents a
      WHERE a.auth_user_id = auth.uid()::text
      AND a.role = 'admin'
    )
  );

-- ============================================================
-- Auto-update updated_at trigger
-- ============================================================

CREATE TRIGGER update_context_notes_updated_at
  BEFORE UPDATE ON context_notes
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();
