-- ============================================================
-- Migration: 006_service_role_policies.sql
-- Allow the Supabase service role to read/write all tables.
-- The service role is used by:
--   - The ingestion Route Handler (writing events)
--   - The seed script
--   - Admin API routes (key creation, audit log, etc.)
--
-- FORCE ROW LEVEL SECURITY blocks even superusers, so we need
-- explicit BY-PASS policies for the service_role.
-- ============================================================

-- ── orgs ─────────────────────────────────────────────────────
CREATE POLICY orgs_service_role ON orgs
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ── org_members ───────────────────────────────────────────────
CREATE POLICY org_members_service_role ON org_members
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ── invitations ───────────────────────────────────────────────
CREATE POLICY invitations_service_role ON invitations
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ── api_keys ─────────────────────────────────────────────────
CREATE POLICY api_keys_service_role ON api_keys
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ── issues ───────────────────────────────────────────────────
CREATE POLICY issues_service_role ON issues
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ── errors_raw ────────────────────────────────────────────────
CREATE POLICY errors_raw_service_role ON errors_raw
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ── error_counts_hourly ───────────────────────────────────────
CREATE POLICY error_counts_hourly_service_role ON error_counts_hourly
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ── sessions ─────────────────────────────────────────────────
CREATE POLICY sessions_service_role ON sessions
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ── session_events ────────────────────────────────────────────
CREATE POLICY session_events_service_role ON session_events
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ── traces_raw ────────────────────────────────────────────────
CREATE POLICY traces_raw_service_role ON traces_raw
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ── perf_percentiles_hourly ───────────────────────────────────
CREATE POLICY perf_percentiles_hourly_service_role ON perf_percentiles_hourly
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ── anomalies ────────────────────────────────────────────────
CREATE POLICY anomalies_service_role ON anomalies
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ── audit_log ────────────────────────────────────────────────
CREATE POLICY audit_log_service_role ON audit_log
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);
