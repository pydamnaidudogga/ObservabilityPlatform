-- ============================================================
-- OBSERVABILITY PLATFORM — JOBS, TRIGGERS, FUNCTIONS
-- Migration: 003_jobs_triggers.sql
-- ============================================================

-- ============================================================
-- FUNCTION: upsert issue on new error
-- ============================================================
CREATE OR REPLACE FUNCTION upsert_issue_from_error()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  INSERT INTO issues (org_id, fingerprint, title, culprit, level,
                      first_seen, last_seen, occurrence_count, affected_users)
  VALUES (
    NEW.org_id,
    NEW.fingerprint,
    NEW.message,
    (NEW.context->>'culprit'),
    NEW.level,
    NEW.occurred_at,
    NEW.occurred_at,
    1,
    CASE WHEN NEW.user_id IS NOT NULL THEN 1 ELSE 0 END
  )
  ON CONFLICT (org_id, fingerprint) DO UPDATE SET
    last_seen        = GREATEST(issues.last_seen, NEW.occurred_at),
    occurrence_count = issues.occurrence_count + 1,
    affected_users   = issues.affected_users + CASE
                         WHEN NEW.user_id IS NOT NULL AND issues.status = 'resolved'
                         THEN 1
                         WHEN NEW.user_id IS NOT NULL THEN 1
                         ELSE 0 END,
    -- Resurface resolved issues when new occurrence arrives
    status           = CASE
                         WHEN issues.status = 'resolved' THEN 'open'
                         ELSE issues.status END,
    resolved_at      = CASE
                         WHEN issues.status = 'resolved' THEN NULL
                         ELSE issues.resolved_at END
  RETURNING id INTO NEW.issue_id;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_upsert_issue
  BEFORE INSERT ON errors_raw
  FOR EACH ROW EXECUTE FUNCTION upsert_issue_from_error();

-- ============================================================
-- FUNCTION: rollup errors to hourly counts
-- ============================================================
CREATE OR REPLACE FUNCTION rollup_error_counts()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  -- Aggregate unprocessed raw errors into hourly buckets
  INSERT INTO error_counts_hourly (org_id, issue_id, hour, count)
  SELECT
    e.org_id,
    e.issue_id,
    date_trunc('hour', e.occurred_at) AS hour,
    count(*) AS count
  FROM errors_raw e
  WHERE e.rolled_up_at IS NULL
    AND e.issue_id IS NOT NULL
    AND e.occurred_at < date_trunc('hour', now())  -- only complete hours
  GROUP BY e.org_id, e.issue_id, date_trunc('hour', e.occurred_at)
  ON CONFLICT (org_id, issue_id, hour) DO UPDATE
    SET count = error_counts_hourly.count + EXCLUDED.count;

  -- Mark as rolled up
  UPDATE errors_raw
  SET rolled_up_at = now()
  WHERE rolled_up_at IS NULL
    AND occurred_at < date_trunc('hour', now());
END;
$$;

-- ============================================================
-- FUNCTION: rollup traces to percentile aggregates
-- ============================================================
CREATE OR REPLACE FUNCTION rollup_perf_percentiles()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  INSERT INTO perf_percentiles_hourly
    (org_id, endpoint, hour, p50, p90, p99, sample_count, error_rate)
  SELECT
    org_id,
    endpoint,
    date_trunc('hour', started_at)           AS hour,
    percentile_cont(0.50) WITHIN GROUP (ORDER BY duration_ms) AS p50,
    percentile_cont(0.90) WITHIN GROUP (ORDER BY duration_ms) AS p90,
    percentile_cont(0.99) WITHIN GROUP (ORDER BY duration_ms) AS p99,
    count(*)                                 AS sample_count,
    count(*) FILTER (WHERE http_status >= 500)::numeric / count(*) AS error_rate
  FROM traces_raw
  WHERE rolled_up_at IS NULL
    AND started_at < date_trunc('hour', now())
  GROUP BY org_id, endpoint, date_trunc('hour', started_at)
  ON CONFLICT (org_id, endpoint, hour) DO UPDATE SET
    p50          = EXCLUDED.p50,
    p90          = EXCLUDED.p90,
    p99          = EXCLUDED.p99,
    sample_count = perf_percentiles_hourly.sample_count + EXCLUDED.sample_count,
    error_rate   = EXCLUDED.error_rate;

  UPDATE traces_raw
  SET rolled_up_at = now()
  WHERE rolled_up_at IS NULL
    AND started_at < date_trunc('hour', now());
END;
$$;

-- ============================================================
-- FUNCTION: detect anomalies (runs every 15 min)
-- Detects: error_spike, latency_drift, activity_drop
-- Method: z-score against 7-day hourly rolling baseline
-- Volume gate: skip if < 100 samples in window
-- ============================================================
CREATE OR REPLACE FUNCTION detect_anomalies()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  r RECORD;
BEGIN

  -- ── 1. Error spike detection ──────────────────────────────
  FOR r IN
    WITH current_hour AS (
      SELECT
        org_id,
        sum(count) AS current_count
      FROM error_counts_hourly
      WHERE hour = date_trunc('hour', now()) - INTERVAL '1 hour'
      GROUP BY org_id
    ),
    baseline AS (
      SELECT
        org_id,
        avg(count)    AS avg_count,
        stddev(count) AS std_count
      FROM (
        SELECT org_id, hour, sum(count) AS count
        FROM error_counts_hourly
        WHERE hour >= now() - INTERVAL '7 days'
          AND hour <  date_trunc('hour', now()) - INTERVAL '1 hour'
        GROUP BY org_id, hour
      ) h
      GROUP BY org_id
      HAVING count(*) >= 12  -- need at least 12 data points
         AND sum(count) >= 100  -- volume gate
    )
    SELECT
      c.org_id,
      c.current_count,
      b.avg_count,
      b.std_count,
      CASE WHEN b.std_count > 0
        THEN (c.current_count - b.avg_count) / b.std_count
        ELSE 0 END AS z_score
    FROM current_hour c
    JOIN baseline b USING (org_id)
    WHERE b.std_count > 0
      AND (c.current_count - b.avg_count) / b.std_count > 3.0  -- 3-sigma
  LOOP
    -- Avoid duplicate anomalies within 2 hours
    IF NOT EXISTS (
      SELECT 1 FROM anomalies
      WHERE org_id = r.org_id
        AND type = 'error_spike'
        AND detected_at > now() - INTERVAL '2 hours'
    ) THEN
      INSERT INTO anomalies (org_id, type, severity, title, description, metric_value, baseline_value, z_score)
      VALUES (
        r.org_id,
        'error_spike',
        CASE WHEN r.z_score > 5 THEN 'critical' ELSE 'warning' END,
        format('Error rate spike: %s errors (%.1fx normal)', r.current_count, r.current_count / NULLIF(r.avg_count, 0)),
        format('Observed %s errors vs %.1f baseline (z-score: %.2f)', r.current_count, r.avg_count, r.z_score),
        r.current_count,
        r.avg_count,
        r.z_score
      );
    END IF;
  END LOOP;

  -- ── 2. Latency drift detection ────────────────────────────
  FOR r IN
    WITH current_perf AS (
      SELECT org_id, endpoint, p99, sample_count
      FROM perf_percentiles_hourly
      WHERE hour = date_trunc('hour', now()) - INTERVAL '1 hour'
        AND sample_count >= 10
    ),
    baseline_perf AS (
      SELECT
        org_id,
        endpoint,
        avg(p99) AS avg_p99,
        stddev(p99) AS std_p99
      FROM perf_percentiles_hourly
      WHERE hour >= now() - INTERVAL '7 days'
        AND hour <  date_trunc('hour', now()) - INTERVAL '1 hour'
        AND sample_count >= 10
      GROUP BY org_id, endpoint
      HAVING count(*) >= 12
    )
    SELECT
      c.org_id,
      c.endpoint,
      c.p99 AS current_p99,
      b.avg_p99,
      CASE WHEN b.std_p99 > 0
        THEN (c.p99 - b.avg_p99) / b.std_p99
        ELSE 0 END AS z_score
    FROM current_perf c
    JOIN baseline_perf b USING (org_id, endpoint)
    WHERE b.std_p99 > 0
      AND (c.p99 - b.avg_p99) / b.std_p99 > 3.0
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM anomalies
      WHERE org_id = r.org_id
        AND type = 'latency_drift'
        AND affected_entity = r.endpoint
        AND detected_at > now() - INTERVAL '2 hours'
    ) THEN
      INSERT INTO anomalies (org_id, type, severity, title, description, metric_value, baseline_value, z_score, affected_entity)
      VALUES (
        r.org_id,
        'latency_drift',
        CASE WHEN r.z_score > 5 THEN 'critical' ELSE 'warning' END,
        format('Latency spike on %s: p99=%.0fms (normal: %.0fms)', r.endpoint, r.current_p99, r.avg_p99),
        format('p99 latency %.0fms vs %.0fms baseline (z-score: %.2f)', r.current_p99, r.avg_p99, r.z_score),
        r.current_p99,
        r.avg_p99,
        r.z_score,
        r.endpoint
      );
    END IF;
  END LOOP;

  -- ── 3. Activity drop detection ────────────────────────────
  FOR r IN
    WITH current_sessions AS (
      SELECT org_id, count(*) AS session_count
      FROM sessions
      WHERE started_at >= date_trunc('hour', now()) - INTERVAL '1 hour'
        AND started_at <  date_trunc('hour', now())
      GROUP BY org_id
    ),
    baseline_sessions AS (
      -- Compare same hour-of-week over last 4 weeks
      SELECT
        org_id,
        avg(cnt) AS avg_count,
        stddev(cnt) AS std_count
      FROM (
        SELECT
          org_id,
          date_trunc('hour', started_at) AS h,
          count(*) AS cnt
        FROM sessions
        WHERE started_at >= now() - INTERVAL '28 days'
          AND EXTRACT(dow FROM started_at) = EXTRACT(dow FROM now())
          AND EXTRACT(hour FROM started_at) = EXTRACT(hour FROM now() - INTERVAL '1 hour')
        GROUP BY org_id, date_trunc('hour', started_at)
      ) x
      GROUP BY org_id
      HAVING count(*) >= 3 AND sum(cnt) >= 50
    )
    SELECT
      c.org_id,
      c.session_count AS current_count,
      b.avg_count,
      CASE WHEN b.std_count > 0
        THEN (b.avg_count - c.session_count) / b.std_count  -- drop = positive z
        ELSE 0 END AS z_score
    FROM current_sessions c
    JOIN baseline_sessions b USING (org_id)
    WHERE b.std_count > 0
      AND (b.avg_count - c.session_count) / b.std_count > 3.0
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM anomalies
      WHERE org_id = r.org_id
        AND type = 'activity_drop'
        AND detected_at > now() - INTERVAL '2 hours'
    ) THEN
      INSERT INTO anomalies (org_id, type, severity, title, description, metric_value, baseline_value, z_score)
      VALUES (
        r.org_id,
        'activity_drop',
        'warning',
        format('Session activity drop: %s sessions (expected ~%.0f)', r.current_count, r.avg_count),
        format('%.0f%% below normal activity (z-score: %.2f)', (1 - r.current_count::float/NULLIF(r.avg_count,0))*100, r.z_score),
        r.current_count,
        r.avg_count,
        r.z_score
      );
    END IF;
  END LOOP;

END;
$$;

-- ============================================================
-- pg_cron SCHEDULES
-- ============================================================

-- Rollup every 5 minutes
SELECT cron.schedule(
  'rollup-errors',
  '*/5 * * * *',
  'SELECT rollup_error_counts()'
);

SELECT cron.schedule(
  'rollup-perf',
  '*/5 * * * *',
  'SELECT rollup_perf_percentiles()'
);

-- Anomaly detection every 15 minutes
SELECT cron.schedule(
  'detect-anomalies',
  '*/15 * * * *',
  'SELECT detect_anomalies()'
);

-- Dedup log cleanup daily at 03:00 UTC
SELECT cron.schedule(
  'cleanup-dedup-log',
  '0 3 * * *',
  'DELETE FROM dedup_log WHERE received_at < now() - INTERVAL ''24 hours'''
);

-- Rate limit counter cleanup hourly
SELECT cron.schedule(
  'cleanup-rate-limits',
  '5 * * * *',
  'DELETE FROM rate_limit_counters WHERE window_start < now() - INTERVAL ''2 hours'''
);

-- ============================================================
-- REALTIME: enable for anomalies table
-- (Supabase dashboard: Database > Replication > enable anomalies)
-- ============================================================
ALTER PUBLICATION supabase_realtime ADD TABLE anomalies;
ALTER PUBLICATION supabase_realtime ADD TABLE issues;
