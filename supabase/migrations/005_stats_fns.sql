-- ============================================================
-- Migration: 005_stats_fns.sql
-- Helper functions called by Server Components
-- ============================================================

-- Error stats for dashboard header
CREATE OR REPLACE FUNCTION get_error_stats(p_org_id UUID)
RETURNS TABLE(open BIGINT, resolved BIGINT, errors_24h BIGINT, affected_users BIGINT)
LANGUAGE sql SECURITY DEFINER AS $$
  SELECT
    count(*) FILTER (WHERE status = 'open')     AS open,
    count(*) FILTER (WHERE status = 'resolved') AS resolved,
    coalesce(sum(CASE WHEN last_seen > now() - INTERVAL '24 hours' THEN occurrence_count ELSE 0 END), 0) AS errors_24h,
    coalesce(sum(affected_users), 0)             AS affected_users
  FROM issues
  WHERE org_id = p_org_id;
$$;

-- Session stats for dashboard header
CREATE OR REPLACE FUNCTION get_session_stats(p_org_id UUID)
RETURNS TABLE(total_24h BIGINT, identified BIGINT, anonymous BIGINT, avg_duration NUMERIC)
LANGUAGE sql SECURITY DEFINER AS $$
  SELECT
    count(*) FILTER (WHERE started_at > now() - INTERVAL '24 hours') AS total_24h,
    count(*) FILTER (WHERE user_id IS NOT NULL)                       AS identified,
    count(*) FILTER (WHERE user_id IS NULL)                           AS anonymous,
    avg(duration_seconds)                                             AS avg_duration
  FROM sessions
  WHERE org_id = p_org_id;
$$;
