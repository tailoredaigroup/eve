-- Silent Suppression: Add suppress_delivery columns to weekly_digests

ALTER TABLE weekly_digests
  ADD COLUMN IF NOT EXISTS suppress_delivery BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS suppression_reason TEXT;

COMMENT ON COLUMN weekly_digests.suppress_delivery IS 'If true, digest was saved but not delivered (all items routine)';
COMMENT ON COLUMN weekly_digests.suppression_reason IS 'Why delivery was suppressed';
