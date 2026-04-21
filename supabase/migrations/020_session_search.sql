-- Session Search: Full-text search on AI usage / Nat conversation logs
-- Uses ai_usage table which already stores feature='ask_ncc' entries
-- We add a nat_messages table for structured conversation storage + FTS

CREATE TABLE IF NOT EXISTS nat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  contact_name TEXT,
  metadata JSONB DEFAULT '{}',
  search_vector TSVECTOR,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- GIN index for full-text search
CREATE INDEX idx_nat_messages_search_vector ON nat_messages USING GIN(search_vector);
CREATE INDEX idx_nat_messages_user_id ON nat_messages(user_id);
CREATE INDEX idx_nat_messages_created_at ON nat_messages(created_at);

-- Auto-populate search_vector on INSERT/UPDATE
CREATE OR REPLACE FUNCTION fn_nat_messages_search_vector()
RETURNS TRIGGER AS $$
BEGIN
  NEW.search_vector := to_tsvector('english', COALESCE(NEW.content, ''));
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_nat_messages_search_vector
  BEFORE INSERT OR UPDATE ON nat_messages
  FOR EACH ROW
  EXECUTE FUNCTION fn_nat_messages_search_vector();

-- Search function with ILIKE fallback
CREATE OR REPLACE FUNCTION search_nat_sessions(
  query TEXT,
  p_user_id UUID DEFAULT NULL,
  limit_count INT DEFAULT 20
)
RETURNS TABLE (
  message_id UUID,
  content TEXT,
  contact_name TEXT,
  created_at TIMESTAMPTZ,
  rank REAL
) AS $$
BEGIN
  -- Try tsvector search first
  RETURN QUERY
    SELECT
      nm.id AS message_id,
      nm.content,
      nm.contact_name,
      nm.created_at,
      ts_rank(nm.search_vector, plainto_tsquery('english', query)) AS rank
    FROM nat_messages nm
    WHERE nm.search_vector @@ plainto_tsquery('english', query)
      AND (p_user_id IS NULL OR nm.user_id = p_user_id)
    ORDER BY rank DESC
    LIMIT limit_count;

  -- If no results, fall back to ILIKE
  IF NOT FOUND THEN
    RETURN QUERY
      SELECT
        nm.id AS message_id,
        nm.content,
        nm.contact_name,
        nm.created_at,
        1.0::REAL AS rank
      FROM nat_messages nm
      WHERE nm.content ILIKE '%' || query || '%'
        AND (p_user_id IS NULL OR nm.user_id = p_user_id)
      ORDER BY nm.created_at DESC
      LIMIT limit_count;
  END IF;
END;
$$ LANGUAGE plpgsql;

-- RLS
ALTER TABLE nat_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access on nat_messages"
  ON nat_messages
  FOR ALL
  USING (auth.role() = 'service_role');

-- Agents can read their own messages
CREATE POLICY "Users can read own nat_messages"
  ON nat_messages
  FOR SELECT
  USING (
    user_id = (
      SELECT id FROM agents WHERE auth_user_id = auth.uid() LIMIT 1
    )
  );

-- Admins can read all messages
CREATE POLICY "Admins can read all nat_messages"
  ON nat_messages
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM agents
      WHERE agents.auth_user_id = auth.uid()
      AND agents.role = 'admin'
    )
  );

COMMENT ON TABLE nat_messages IS 'feature_flag: session_search';
