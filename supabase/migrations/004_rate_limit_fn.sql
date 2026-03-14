-- ============================================================
-- Migration: 004_rate_limit_fn.sql
-- Atomic rate limit counter increment
-- ============================================================

CREATE OR REPLACE FUNCTION increment_rate_limit(
  p_org_id UUID,
  p_window_start TIMESTAMPTZ,
  p_increment INTEGER DEFAULT 1
) RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_count INTEGER;
BEGIN
  INSERT INTO rate_limit_counters (org_id, window_start, event_count)
  VALUES (p_org_id, p_window_start, p_increment)
  ON CONFLICT (org_id, window_start) DO UPDATE
    SET event_count = rate_limit_counters.event_count + p_increment
  RETURNING event_count INTO v_count;

  RETURN v_count;
END;
$$;
