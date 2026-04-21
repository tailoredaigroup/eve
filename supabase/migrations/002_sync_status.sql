-- Migration 002: Sync status tracking for FUB integration

CREATE TABLE sync_status (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  integration TEXT NOT NULL, -- 'fub'
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  status TEXT NOT NULL CHECK (status IN ('idle', 'running', 'completed', 'failed')) DEFAULT 'idle',
  records_processed INTEGER DEFAULT 0,
  records_created INTEGER DEFAULT 0,
  records_updated INTEGER DEFAULT 0,
  records_failed INTEGER DEFAULT 0,
  error_message TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_sync_status_integration ON sync_status(integration, created_at DESC);

-- RLS
ALTER TABLE sync_status ENABLE ROW LEVEL SECURITY;

CREATE POLICY sync_status_select ON sync_status
  FOR SELECT TO authenticated USING (true);

CREATE POLICY sync_status_insert ON sync_status
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY sync_status_update ON sync_status
  FOR UPDATE TO authenticated USING (true);

CREATE POLICY sync_status_service ON sync_status
  FOR ALL TO service_role USING (true) WITH CHECK (true);
