-- Hierarchical Context: Brokerage + Team context layers

CREATE TABLE IF NOT EXISTS brokerage_context (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  content TEXT NOT NULL DEFAULT '',
  char_limit INT NOT NULL DEFAULT 1500,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS team_context (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_name TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  char_limit INT NOT NULL DEFAULT 1000,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Seed brokerage context with NCC defaults
INSERT INTO brokerage_context (content, char_limit)
VALUES (
  'NCC Clearinghouse is a real estate brokerage. Communication must be professional, direct, and data-driven. Agents handle leads from Fello, FUB, and manual sources. Pipeline stages: new, contacted, engaged, qualified, appointment_set, listing_signed, under_contract, closed, lost, nurture. All numbers must be sourced from queries. Never fabricate data. Always check context notes before recommending action on any agent or contact.',
  1500
);

-- Triggers for updated_at
CREATE TRIGGER trg_brokerage_context_updated_at
  BEFORE UPDATE ON brokerage_context
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_team_context_updated_at
  BEFORE UPDATE ON team_context
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

-- RLS
ALTER TABLE brokerage_context ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_context ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access on brokerage_context"
  ON brokerage_context FOR ALL
  USING (auth.role() = 'service_role');

CREATE POLICY "All authenticated can read brokerage_context"
  ON brokerage_context FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins can update brokerage_context"
  ON brokerage_context FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM agents WHERE agents.auth_user_id = auth.uid() AND agents.role = 'admin'
    )
  );

CREATE POLICY "Service role full access on team_context"
  ON team_context FOR ALL
  USING (auth.role() = 'service_role');

CREATE POLICY "All authenticated can read team_context"
  ON team_context FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins can manage team_context"
  ON team_context FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM agents WHERE agents.auth_user_id = auth.uid() AND agents.role = 'admin'
    )
  );

COMMENT ON TABLE brokerage_context IS 'feature_flag: hierarchical_context';
COMMENT ON TABLE team_context IS 'feature_flag: hierarchical_context';
