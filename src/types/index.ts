// ============================================================
// OBSERVABILITY PLATFORM — TYPESCRIPT TYPES
// ============================================================

export type OrgPlan = 'free' | 'pro'
export type MemberRole = 'owner' | 'admin' | 'member'
export type IssueStatus = 'open' | 'resolved' | 'ignored'
export type IssueLevel = 'fatal' | 'error' | 'warning' | 'info'
export type AnomalyType = 'error_spike' | 'latency_drift' | 'activity_drop'
export type AnomalySeverity = 'warning' | 'critical'
export type EventType = 'error' | 'session_start' | 'session_event' | 'trace'

// ── Database row types ────────────────────────────────────────

export interface Org {
  id: string
  name: string
  slug: string
  plan: OrgPlan
  created_at: string
}

export interface OrgMember {
  id: string
  org_id: string
  user_id: string
  role: MemberRole
  accepted_at: string | null
  created_at: string
}

export interface ApiKey {
  id: string
  org_id: string
  name: string
  key_hash: string
  key_prefix: string
  scopes: string[]
  revoked_at: string | null
  expires_at: string | null
  last_used_at: string | null
  created_at: string
}

export interface Issue {
  id: string
  org_id: string
  fingerprint: string
  title: string
  culprit: string | null
  level: IssueLevel
  status: IssueStatus
  first_seen: string
  last_seen: string
  occurrence_count: number
  affected_users: number
  resolved_at: string | null
  resolved_by: string | null
  assigned_to: string | null
  created_at: string
}

export interface StackFrame {
  file: string
  line: number
  col: number
  fn: string
  context?: string[]
  in_app: boolean
}

export interface ErrorRaw {
  id: string
  org_id: string
  issue_id: string | null
  fingerprint: string
  message: string
  level: IssueLevel
  stack_trace: string | null
  stack_frames: StackFrame[] | null
  context: Record<string, unknown> | null
  user_id: string | null
  session_id: string | null
  release: string | null
  environment: string
  occurred_at: string
  created_at: string
}

export interface Session {
  id: string
  org_id: string
  anonymous_id: string
  user_id: string | null
  identified_at: string | null
  ip_address: string | null
  user_agent: string | null
  country: string | null
  started_at: string
  ended_at: string | null
  duration_seconds: number | null
  event_count: number
  is_replay_ready: boolean
  created_at: string
}

export interface SessionEvent {
  id: string
  org_id: string
  session_id: string
  event_type: string
  properties: Record<string, unknown> | null
  occurred_at: string
  created_at: string
}

export interface TraceRaw {
  id: string
  org_id: string
  trace_id: string
  span_id: string
  parent_span_id: string | null
  name: string
  endpoint: string
  http_method: string | null
  http_status: number | null
  duration_ms: number
  started_at: string
  ended_at: string
  tags: Record<string, unknown> | null
  created_at: string
}

export interface PerfPercentileHourly {
  org_id: string
  endpoint: string
  hour: string
  p50: number | null
  p90: number | null
  p99: number | null
  sample_count: number
  error_rate: number | null
}

export interface Anomaly {
  id: string
  org_id: string
  type: AnomalyType
  severity: AnomalySeverity
  title: string
  description: string | null
  ai_explanation: string | null
  ai_generated_at: string | null
  metric_value: number | null
  baseline_value: number | null
  z_score: number | null
  affected_entity: string | null
  detected_at: string
  acknowledged_at: string | null
  acknowledged_by: string | null
  resolved_at: string | null
  created_at: string
}

// ── Ingestion API types ───────────────────────────────────────

export interface IngestErrorPayload {
  message: string
  level?: IssueLevel
  stack_trace?: string
  stack_frames?: StackFrame[]
  context?: Record<string, unknown>
  user_id?: string
  session_id?: string
  release?: string
  environment?: string
  fingerprint?: string   // custom fingerprint override
  culprit?: string
}

export interface IngestSessionStartPayload {
  anonymous_id: string
  user_id?: string
  ip_address?: string
  user_agent?: string
  country?: string
}

export interface IngestSessionEventPayload {
  session_id: string
  anonymous_id: string
  event_type: string
  properties?: Record<string, unknown>
  // identify call
  user_id?: string
}

export interface IngestTracePayload {
  trace_id: string
  span_id: string
  parent_span_id?: string
  name: string
  endpoint: string
  http_method?: string
  http_status?: number
  duration_ms: number
  started_at: string
  ended_at: string
  tags?: Record<string, unknown>
}

export type IngestPayload =
  | IngestErrorPayload
  | IngestSessionStartPayload
  | IngestSessionEventPayload
  | IngestTracePayload

export interface IngestEvent {
  type: EventType
  idempotency_key: string
  timestamp: string
  payload: IngestPayload
}

export interface IngestRequest {
  events: IngestEvent[]
}

export interface IngestResponse {
  accepted: number
  rejected: number
  errors: Array<{ index: number; reason: string }>
}

// ── Dashboard query types ─────────────────────────────────────

export interface ErrorsPageData {
  issues: Issue[]
  total: number
  open_count: number
  resolved_count: number
}

export interface PerformancePageData {
  endpoints: string[]
  percentiles: PerfPercentileHourly[]
  slowest_traces: TraceRaw[]
}

export interface SessionsPageData {
  sessions: Session[]
  total: number
  identified: number
}

export interface DashboardSummary {
  org: Org
  open_issues: number
  errors_24h: number
  p99_latency: number | null
  active_sessions_24h: number
  anomaly_count: number
}
