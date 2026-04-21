-- Migration 003: AI usage tracking

CREATE TABLE ai_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  feature TEXT NOT NULL, -- 'ask_ncc', 'call_script', 'email_copy', 'smart_routing'
  model TEXT NOT NULL,
  tokens_in INTEGER NOT NULL DEFAULT 0,
  tokens_out INTEGER NOT NULL DEFAULT 0,
  estimated_cost NUMERIC(10, 6) DEFAULT 0,
  duration_ms INTEGER,
  success BOOLEAN DEFAULT true,
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_ai_usage_user ON ai_usage(user_id, created_at DESC);
CREATE INDEX idx_ai_usage_feature ON ai_usage(feature);
CREATE INDEX idx_ai_usage_daily ON ai_usage(user_id, created_at);

ALTER TABLE ai_usage ENABLE ROW LEVEL SECURITY;

CREATE POLICY ai_usage_select ON ai_usage
  FOR SELECT TO authenticated USING (true);

CREATE POLICY ai_usage_insert ON ai_usage
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY ai_usage_service ON ai_usage
  FOR ALL TO service_role USING (true) WITH CHECK (true);
