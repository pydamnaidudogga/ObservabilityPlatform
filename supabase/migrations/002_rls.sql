-- ============================================================
-- OBSERVABILITY PLATFORM — ROW LEVEL SECURITY
-- Migration: 002_rls.sql
-- ============================================================

-- ── Helper: is the current user a member of org_id? ──────────
-- Used in USING clauses — inline for performance (no function call overhead)

-- ── orgs ─────────────────────────────────────────────────────
ALTER TABLE orgs ENABLE ROW LEVEL SECURITY;
ALTER TABLE orgs FORCE ROW LEVEL SECURITY;

CREATE POLICY orgs_select ON orgs
  FOR SELECT TO authenticated
  USING (id IN (
    SELECT org_id FROM org_members
    WHERE user_id = auth.uid() AND accepted_at IS NOT NULL
  ));

-- Users cannot create orgs directly — only via server-side signup flow
-- No INSERT/UPDATE/DELETE policies for authenticated role

-- ── org_members ───────────────────────────────────────────────
ALTER TABLE org_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE org_members FORCE ROW LEVEL SECURITY;

CREATE POLICY org_members_select ON org_members
  FOR SELECT TO authenticated
  USING (org_id IN (
    SELECT org_id FROM org_members om2
    WHERE om2.user_id = auth.uid() AND om2.accepted_at IS NOT NULL
  ));

-- Only owners/admins can update member roles
CREATE POLICY org_members_update ON org_members
  FOR UPDATE TO authenticated
  USING (org_id IN (
    SELECT org_id FROM org_members om2
    WHERE om2.user_id = auth.uid()
      AND om2.role IN ('owner','admin')
      AND om2.accepted_at IS NOT NULL
  ));

-- ── invitations ───────────────────────────────────────────────
ALTER TABLE invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitations FORCE ROW LEVEL SECURITY;

CREATE POLICY invitations_select ON invitations
  FOR SELECT TO authenticated
  USING (org_id IN (
    SELECT org_id FROM org_members
    WHERE user_id = auth.uid() AND accepted_at IS NOT NULL
  ));

-- ── api_keys ─────────────────────────────────────────────────
ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_keys FORCE ROW LEVEL SECURITY;

CREATE POLICY api_keys_select ON api_keys
  FOR SELECT TO authenticated
  USING (org_id IN (
    SELECT org_id FROM org_members
    WHERE user_id = auth.uid() AND accepted_at IS NOT NULL
  ));

-- ── issues ───────────────────────────────────────────────────
ALTER TABLE issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE issues FORCE ROW LEVEL SECURITY;

CREATE POLICY issues_select ON issues
  FOR SELECT TO authenticated
  USING (org_id IN (
    SELECT org_id FROM org_members
    WHERE user_id = auth.uid() AND accepted_at IS NOT NULL
  ));

-- Resolve/ignore requires admin or owner
CREATE POLICY issues_update ON issues
  FOR UPDATE TO authenticated
  USING (org_id IN (
    SELECT org_id FROM org_members
    WHERE user_id = auth.uid()
      AND role IN ('owner','admin')
      AND accepted_at IS NOT NULL
  ));

-- ── errors_raw ────────────────────────────────────────────────
ALTER TABLE errors_raw ENABLE ROW LEVEL SECURITY;
ALTER TABLE errors_raw FORCE ROW LEVEL SECURITY;

CREATE POLICY errors_raw_select ON errors_raw
  FOR SELECT TO authenticated
  USING (org_id IN (
    SELECT org_id FROM org_members
    WHERE user_id = auth.uid() AND accepted_at IS NOT NULL
  ));
-- No client INSERT — ingestion only via service role in Route Handler

-- ── error_counts_hourly ───────────────────────────────────────
ALTER TABLE error_counts_hourly ENABLE ROW LEVEL SECURITY;
ALTER TABLE error_counts_hourly FORCE ROW LEVEL SECURITY;

CREATE POLICY error_counts_select ON error_counts_hourly
  FOR SELECT TO authenticated
  USING (org_id IN (
    SELECT org_id FROM org_members
    WHERE user_id = auth.uid() AND accepted_at IS NOT NULL
  ));

-- ── sessions ─────────────────────────────────────────────────
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions FORCE ROW LEVEL SECURITY;

CREATE POLICY sessions_select ON sessions
  FOR SELECT TO authenticated
  USING (org_id IN (
    SELECT org_id FROM org_members
    WHERE user_id = auth.uid() AND accepted_at IS NOT NULL
  ));

-- ── session_events ────────────────────────────────────────────
ALTER TABLE session_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE session_events FORCE ROW LEVEL SECURITY;

CREATE POLICY session_events_select ON session_events
  FOR SELECT TO authenticated
  USING (org_id IN (
    SELECT org_id FROM org_members
    WHERE user_id = auth.uid() AND accepted_at IS NOT NULL
  ));

-- ── traces_raw ────────────────────────────────────────────────
ALTER TABLE traces_raw ENABLE ROW LEVEL SECURITY;
ALTER TABLE traces_raw FORCE ROW LEVEL SECURITY;

CREATE POLICY traces_raw_select ON traces_raw
  FOR SELECT TO authenticated
  USING (org_id IN (
    SELECT org_id FROM org_members
    WHERE user_id = auth.uid() AND accepted_at IS NOT NULL
  ));

-- ── perf_percentiles_hourly ───────────────────────────────────
ALTER TABLE perf_percentiles_hourly ENABLE ROW LEVEL SECURITY;
ALTER TABLE perf_percentiles_hourly FORCE ROW LEVEL SECURITY;

CREATE POLICY perf_percentiles_select ON perf_percentiles_hourly
  FOR SELECT TO authenticated
  USING (org_id IN (
    SELECT org_id FROM org_members
    WHERE user_id = auth.uid() AND accepted_at IS NOT NULL
  ));

-- ── anomalies ────────────────────────────────────────────────
ALTER TABLE anomalies ENABLE ROW LEVEL SECURITY;
ALTER TABLE anomalies FORCE ROW LEVEL SECURITY;

CREATE POLICY anomalies_select ON anomalies
  FOR SELECT TO authenticated
  USING (org_id IN (
    SELECT org_id FROM org_members
    WHERE user_id = auth.uid() AND accepted_at IS NOT NULL
  ));

CREATE POLICY anomalies_update ON anomalies
  FOR UPDATE TO authenticated
  USING (org_id IN (
    SELECT org_id FROM org_members
    WHERE user_id = auth.uid() AND accepted_at IS NOT NULL
  ));

-- ── audit_log ────────────────────────────────────────────────
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log FORCE ROW LEVEL SECURITY;

CREATE POLICY audit_log_select ON audit_log
  FOR SELECT TO authenticated
  USING (org_id IN (
    SELECT org_id FROM org_members
    WHERE user_id = auth.uid()
      AND role IN ('owner','admin')
      AND accepted_at IS NOT NULL
  ));

-- ── rate_limit_counters — no RLS (service role only) ─────────
-- ── dedup_log — no RLS (service role only) ───────────────────
