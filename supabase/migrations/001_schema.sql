-- ============================================================
-- OBSERVABILITY PLATFORM — COMPLETE SCHEMA
-- Migration: 001_schema.sql
-- Run: supabase db push
-- ============================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";
CREATE EXTENSION IF NOT EXISTS "pg_cron";

-- ============================================================
-- ORGANISATIONS
-- ============================================================
CREATE TABLE orgs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  slug        TEXT NOT NULL UNIQUE,               -- URL-safe identifier
  plan        TEXT NOT NULL DEFAULT 'free'        -- 'free' | 'pro'
                CHECK (plan IN ('free','pro')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- ORG MEMBERS  (junction: user ↔ org with role)
-- ============================================================
CREATE TABLE org_members (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role        TEXT NOT NULL DEFAULT 'member'
                CHECK (role IN ('owner','admin','member')),
  accepted_at TIMESTAMPTZ,                        -- NULL until invite accepted
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, user_id)
);

CREATE INDEX idx_org_members_user   ON org_members (user_id);
CREATE INDEX idx_org_members_org    ON org_members (org_id);

-- ============================================================
-- EMAIL INVITATIONS
-- ============================================================
CREATE TABLE invitations (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id       UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  email        TEXT NOT NULL,
  role         TEXT NOT NULL DEFAULT 'member'
                 CHECK (role IN ('admin','member')),
  token_hash   TEXT NOT NULL UNIQUE,              -- SHA-256 of raw token (never stored)
  invited_by   UUID NOT NULL REFERENCES auth.users(id),
  accepted_at  TIMESTAMPTZ,
  expires_at   TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '7 days',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_invitations_org ON invitations (org_id);

-- ============================================================
-- API KEYS  (hashed — raw key shown once, never stored)
-- ============================================================
CREATE TABLE api_keys (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,                      -- human label e.g. "Production"
  key_hash    TEXT NOT NULL UNIQUE,               -- encode(sha256(raw_key), 'hex')
  key_prefix  TEXT NOT NULL,                      -- first 16 chars for UI display
  scopes      TEXT[] NOT NULL DEFAULT '{ingest}', -- ['ingest'] | ['ingest','read']
  revoked_at  TIMESTAMPTZ,
  expires_at  TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_api_keys_org  ON api_keys (org_id);
CREATE INDEX idx_api_keys_hash ON api_keys (key_hash) WHERE revoked_at IS NULL;

-- ============================================================
-- RATE LIMIT COUNTERS  (postgres fallback when Redis unavailable)
-- ============================================================
CREATE TABLE rate_limit_counters (
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  window_start TIMESTAMPTZ NOT NULL,             -- truncated to minute
  event_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (org_id, window_start)
);

-- ============================================================
-- DEDUP LOG  (24h idempotency window)
-- ============================================================
CREATE TABLE dedup_log (
  dedup_hash   TEXT PRIMARY KEY,                 -- SHA-256(org_id+type+idempotency_key)
  org_id       UUID NOT NULL,
  received_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_dedup_log_received ON dedup_log (received_at);

-- ============================================================
-- ISSUES  (grouped errors — one row per unique error fingerprint)
-- ============================================================
CREATE TABLE issues (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  fingerprint     TEXT NOT NULL,                 -- stable hash of error type+location
  title           TEXT NOT NULL,                 -- e.g. "TypeError: Cannot read..."
  culprit         TEXT,                          -- e.g. "app/api/route.ts:42"
  level           TEXT NOT NULL DEFAULT 'error'
                    CHECK (level IN ('fatal','error','warning','info')),
  status          TEXT NOT NULL DEFAULT 'open'
                    CHECK (status IN ('open','resolved','ignored')),
  first_seen      TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen       TIMESTAMPTZ NOT NULL DEFAULT now(),
  occurrence_count BIGINT NOT NULL DEFAULT 0,
  affected_users  BIGINT NOT NULL DEFAULT 0,
  resolved_at     TIMESTAMPTZ,
  resolved_by     UUID REFERENCES auth.users(id),
  assigned_to     UUID REFERENCES auth.users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, fingerprint)
);

CREATE INDEX idx_issues_org_status   ON issues (org_id, status, last_seen DESC);
CREATE INDEX idx_issues_org_seen     ON issues (org_id, last_seen DESC);
CREATE INDEX idx_issues_fingerprint  ON issues (org_id, fingerprint);
CREATE INDEX idx_issues_title_trgm   ON issues USING GIN (title gin_trgm_ops);

-- ============================================================
-- ERRORS RAW  (hot staging table — rolled up by cron)
-- ============================================================
CREATE TABLE errors_raw (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  issue_id        UUID REFERENCES issues(id),    -- populated by rollup
  fingerprint     TEXT NOT NULL,
  message         TEXT NOT NULL,
  level           TEXT NOT NULL DEFAULT 'error',
  stack_trace     TEXT,                          -- raw stack string
  stack_frames    JSONB,                         -- parsed [{file,line,col,fn}]
  context         JSONB,                         -- request, user, tags, extras
  user_id         TEXT,                          -- customer's user id (not auth.users)
  session_id      UUID,
  release         TEXT,
  environment     TEXT NOT NULL DEFAULT 'production',
  occurred_at     TIMESTAMPTZ NOT NULL,
  rolled_up_at    TIMESTAMPTZ,                   -- set by rollup cron
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_errors_raw_org_time     ON errors_raw (org_id, occurred_at DESC);
CREATE INDEX idx_errors_raw_org_fp       ON errors_raw (org_id, fingerprint);
CREATE INDEX idx_errors_raw_rollup       ON errors_raw (org_id, occurred_at)
  WHERE rolled_up_at IS NULL;

-- ============================================================
-- ERROR COUNTS HOURLY  (warm aggregate for charts)
-- ============================================================
CREATE TABLE error_counts_hourly (
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  issue_id    UUID NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  hour        TIMESTAMPTZ NOT NULL,
  count       BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (org_id, issue_id, hour)
);

CREATE INDEX idx_error_counts_org_hour ON error_counts_hourly (org_id, hour DESC);

-- ============================================================
-- SESSIONS  (one row per browser/app session)
-- ============================================================
CREATE TABLE sessions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  anonymous_id    TEXT NOT NULL,                 -- stable device/browser fingerprint
  user_id         TEXT,                          -- set on identify() call
  identified_at   TIMESTAMPTZ,                   -- when anonymous→identified
  ip_address      TEXT,
  user_agent      TEXT,
  country         TEXT,
  started_at      TIMESTAMPTZ NOT NULL,
  ended_at        TIMESTAMPTZ,
  duration_seconds INTEGER,
  event_count     INTEGER NOT NULL DEFAULT 0,
  is_replay_ready BOOLEAN NOT NULL DEFAULT false,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_sessions_org_started  ON sessions (org_id, started_at DESC);
CREATE INDEX idx_sessions_org_user     ON sessions (org_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX idx_sessions_anon         ON sessions (org_id, anonymous_id);

-- ============================================================
-- SESSION EVENTS  (activity stream within a session)
-- ============================================================
CREATE TABLE session_events (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  session_id  UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  event_type  TEXT NOT NULL,                     -- 'click','pageview','identify','custom'
  properties  JSONB,                             -- event-specific payload
  occurred_at TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_session_events_session  ON session_events (session_id, occurred_at);
CREATE INDEX idx_session_events_org_time ON session_events (org_id, occurred_at DESC);

-- ============================================================
-- TRACES RAW  (performance spans — hot staging)
-- ============================================================
CREATE TABLE traces_raw (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  trace_id      TEXT NOT NULL,                   -- groups spans in a distributed trace
  span_id       TEXT NOT NULL,
  parent_span_id TEXT,
  name          TEXT NOT NULL,                   -- e.g. "GET /api/users"
  endpoint      TEXT NOT NULL,                   -- normalised path, no IDs
  http_method   TEXT,
  http_status   INTEGER,
  duration_ms   NUMERIC(12,3) NOT NULL,
  started_at    TIMESTAMPTZ NOT NULL,
  ended_at      TIMESTAMPTZ NOT NULL,
  tags          JSONB,
  rolled_up_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_traces_org_started  ON traces_raw (org_id, started_at DESC);
CREATE INDEX idx_traces_org_endpoint ON traces_raw (org_id, endpoint, started_at DESC);
CREATE INDEX idx_traces_rollup       ON traces_raw (org_id, started_at)
  WHERE rolled_up_at IS NULL;
CREATE INDEX idx_traces_slow         ON traces_raw (org_id, duration_ms DESC, started_at DESC);

-- ============================================================
-- PERF PERCENTILES HOURLY  (warm aggregate)
-- ============================================================
CREATE TABLE perf_percentiles_hourly (
  org_id        UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  endpoint      TEXT NOT NULL,
  hour          TIMESTAMPTZ NOT NULL,
  p50           NUMERIC(12,3),
  p90           NUMERIC(12,3),
  p99           NUMERIC(12,3),
  sample_count  BIGINT NOT NULL DEFAULT 0,
  error_rate    NUMERIC(5,4),                    -- 0.0–1.0
  PRIMARY KEY (org_id, endpoint, hour)
);

CREATE INDEX idx_perf_org_hour ON perf_percentiles_hourly (org_id, hour DESC);

-- ============================================================
-- ANOMALIES
-- ============================================================
CREATE TABLE anomalies (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  type            TEXT NOT NULL                  -- 'error_spike'|'latency_drift'|'activity_drop'
                    CHECK (type IN ('error_spike','latency_drift','activity_drop')),
  severity        TEXT NOT NULL DEFAULT 'warning'
                    CHECK (severity IN ('warning','critical')),
  title           TEXT NOT NULL,
  description     TEXT,                          -- raw stats description
  ai_explanation  TEXT,                          -- from Anthropic (nullable)
  ai_generated_at TIMESTAMPTZ,
  metric_value    NUMERIC,                       -- observed value
  baseline_value  NUMERIC,                       -- expected value
  z_score         NUMERIC,
  affected_entity TEXT,                          -- endpoint name, issue id, etc.
  detected_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  acknowledged_at TIMESTAMPTZ,
  acknowledged_by UUID REFERENCES auth.users(id),
  resolved_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_anomalies_org_detected ON anomalies (org_id, detected_at DESC);

-- ============================================================
-- AUDIT LOG  (membership changes, key revocations)
-- ============================================================
CREATE TABLE audit_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  actor_id    UUID REFERENCES auth.users(id),
  action      TEXT NOT NULL,                     -- 'member.invite','key.revoke', etc.
  target_type TEXT,
  target_id   TEXT,
  metadata    JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_log_org ON audit_log (org_id, created_at DESC);
