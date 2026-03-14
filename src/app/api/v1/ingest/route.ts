// src/app/api/v1/ingest/route.ts
// POST /api/v1/ingest
// Batch ingestion: auth → rate limit → validate → dedup → stage → 202
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import crypto from 'crypto'
import { getAdminClient } from '@/lib/supabase/admin'
import { verifyApiKey } from '@/lib/ingestion/auth'
import { checkRateLimit } from '@/lib/ingestion/ratelimit'
import { computeFingerprint } from '@/lib/ingestion/fingerprint'
import type { IngestEvent, IngestResponse } from '@/types'

// ── Zod schemas ───────────────────────────────────────────────

const StackFrameSchema = z.object({
  file: z.string(),
  line: z.number().int(),
  col: z.number().int().optional(),
  fn: z.string().optional(),
  context: z.array(z.string()).optional(),
  in_app: z.boolean().default(true),
})

const ErrorPayloadSchema = z.object({
  message: z.string().max(2048),
  level: z.enum(['fatal','error','warning','info']).default('error'),
  stack_trace: z.string().max(65536).optional(),
  stack_frames: z.array(StackFrameSchema).max(50).optional(),
  context: z.record(z.unknown()).optional(),
  user_id: z.string().max(256).optional(),
  session_id: z.string().uuid().optional(),
  release: z.string().max(256).optional(),
  environment: z.string().max(64).default('production'),
  fingerprint: z.string().max(256).optional(),
  culprit: z.string().max(512).optional(),
})

const SessionStartSchema = z.object({
  anonymous_id: z.string().max(256),
  user_id: z.string().max(256).optional(),
  ip_address: z.string().max(45).optional(),
  user_agent: z.string().max(512).optional(),
  country: z.string().max(2).optional(),
})

const SessionEventSchema = z.object({
  session_id: z.string().uuid(),
  anonymous_id: z.string().max(256),
  event_type: z.string().max(64),
  properties: z.record(z.unknown()).optional(),
  user_id: z.string().max(256).optional(),  // identify call
})

const TraceSchema = z.object({
  trace_id: z.string().max(64),
  span_id: z.string().max(64),
  parent_span_id: z.string().max(64).optional(),
  name: z.string().max(512),
  endpoint: z.string().max(512),
  http_method: z.string().max(10).optional(),
  http_status: z.number().int().min(100).max(599).optional(),
  duration_ms: z.number().min(0).max(3_600_000),
  started_at: z.string().datetime(),
  ended_at: z.string().datetime(),
  tags: z.record(z.unknown()).optional(),
})

const EventSchema = z.object({
  type: z.enum(['error','session_start','session_event','trace']),
  idempotency_key: z.string().max(256),
  timestamp: z.string().datetime(),
  payload: z.record(z.unknown()),  // validated per-type below
})

const RequestSchema = z.object({
  events: z.array(EventSchema).min(1).max(500),
})

// ── Main handler ──────────────────────────────────────────────

export async function POST(req: NextRequest) {
  // 1. Auth
  const authHeader = req.headers.get('authorization')
  if (!authHeader?.startsWith('Bearer ')) {
    return NextResponse.json({ error: 'Missing Authorization header' }, { status: 401 })
  }
  const rawKey = authHeader.slice(7)

  let orgId: string
  let plan: string
  try {
    const result = await verifyApiKey(rawKey)
    orgId = result.orgId
    plan = result.plan
  } catch {
    return NextResponse.json({ error: 'Invalid or revoked API key' }, { status: 401 })
  }

  // 2. Rate limit
  const limited = await checkRateLimit(orgId, plan)
  if (limited.exceeded) {
    return NextResponse.json(
      { error: 'Rate limit exceeded', retryAfter: limited.retryAfter },
      { status: 429, headers: { 'Retry-After': String(limited.retryAfter) } }
    )
  }

  // 3. Parse body
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const parsed = RequestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid request schema', details: parsed.error.flatten() },
      { status: 400 }
    )
  }

  const { events } = parsed.data
  const errors: IngestResponse['errors'] = []
  const toDedup: Array<{ hash: string; index: number }> = []
  const validEvents: Array<{ index: number; event: IngestEvent; parsed: unknown }> = []

  // 4. Validate each event payload by type
  for (let i = 0; i < events.length; i++) {
    const ev = events[i]
    let payloadResult

    if (ev.type === 'error') {
      payloadResult = ErrorPayloadSchema.safeParse(ev.payload)
    } else if (ev.type === 'session_start') {
      payloadResult = SessionStartSchema.safeParse(ev.payload)
    } else if (ev.type === 'session_event') {
      payloadResult = SessionEventSchema.safeParse(ev.payload)
    } else {
      payloadResult = TraceSchema.safeParse(ev.payload)
    }

    if (!payloadResult.success) {
      errors.push({ index: i, reason: `Invalid payload: ${payloadResult.error.message}` })
      continue
    }

    const dedupHash = crypto
      .createHash('sha256')
      .update(`${orgId}:${ev.type}:${ev.idempotency_key}`)
      .digest('hex')

    toDedup.push({ hash: dedupHash, index: i })
    validEvents.push({ index: i, event: ev as unknown as IngestEvent, parsed: payloadResult.data })
  }

  if (validEvents.length === 0) {
    return NextResponse.json(
      { accepted: 0, rejected: events.length, errors } satisfies IngestResponse,
      { status: 202 }
    )
  }

  const supabase = getAdminClient()

  // 5. Dedup check — upsert with ignoreDuplicates, track accepted hashes
  const acceptedHashes = new Set<string>()

  for (const d of toDedup) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any)
      .from('dedup_log')
      .upsert({ hash: d.hash }, { ignoreDuplicates: true })
      .select('hash')
      .single()

    if (!error) {
      acceptedHashes.add(d.hash)
    } else if (error.code === '23505') {
      errors.push({ index: d.index, reason: 'duplicate' })
    }
  }

  // Filter to non-duplicate valid events
  const dedupMap = new Map(toDedup.map(d => [d.index, d.hash]))
  const acceptedEvents = validEvents.filter(v => {
    const hash = dedupMap.get(v.index)
    return hash && acceptedHashes.has(hash)
  })

  // 6. Stage events by type
  const errorRows: unknown[] = []
  const sessionStartRows: unknown[] = []
  const sessionEventRows: unknown[] = []
  const traceRows: unknown[] = []

  for (const { event, parsed } of acceptedEvents) {
    const ts = event.timestamp

    if (event.type === 'error') {
      const p = parsed as z.infer<typeof ErrorPayloadSchema>
      const fingerprint = p.fingerprint ?? computeFingerprint(p.message, (p.stack_frames ?? []) as Parameters<typeof computeFingerprint>[1])
      errorRows.push({
        org_id: orgId,
        fingerprint,
        message: p.message,
        level: p.level,
        stack_trace: p.stack_trace,
        stack_frames: p.stack_frames,
        context: { ...p.context, culprit: p.culprit },
        user_id: p.user_id,
        session_id: p.session_id,
        release: p.release,
        environment: p.environment,
        occurred_at: ts,
      })
    } else if (event.type === 'session_start') {
      const p = parsed as z.infer<typeof SessionStartSchema>
      sessionStartRows.push({
        org_id: orgId,
        anonymous_id: p.anonymous_id,
        user_id: p.user_id,
        ip_address: p.ip_address,
        user_agent: p.user_agent,
        country: p.country,
        started_at: ts,
        identified_at: p.user_id ? ts : null,
      })
    } else if (event.type === 'session_event') {
      const p = parsed as z.infer<typeof SessionEventSchema>
      sessionEventRows.push({
        org_id: orgId,
        session_id: p.session_id,
        event_type: p.event_type,
        properties: p.properties,
        occurred_at: ts,
      })
      // Handle identify: stitch anonymous → identified
      if (p.user_id) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (supabase as any)
          .from('sessions')
          .update({ user_id: p.user_id ?? null, identified_at: ts })
          .eq('org_id', orgId)
          .eq('anonymous_id', p.anonymous_id)
          .is('user_id', null)
      }
    } else {
      const p = parsed as z.infer<typeof TraceSchema>
      traceRows.push({
        org_id: orgId,
        trace_id: p.trace_id,
        span_id: p.span_id,
        parent_span_id: p.parent_span_id,
        name: p.name,
        endpoint: p.endpoint,
        http_method: p.http_method,
        http_status: p.http_status,
        duration_ms: p.duration_ms,
        started_at: p.started_at,
        ended_at: p.ended_at,
        tags: p.tags,
      })
    }
  }

  // Bulk inserts — errors trigger upsert_issue_from_error
  const inserts = await Promise.allSettled([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    errorRows.length > 0 ? (supabase as any).from('errors_raw').insert(errorRows) : Promise.resolve(),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    sessionStartRows.length > 0 ? (supabase as any).from('sessions').insert(sessionStartRows) : Promise.resolve(),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    sessionEventRows.length > 0 ? (supabase as any).from('session_events').insert(sessionEventRows) : Promise.resolve(),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    traceRows.length > 0 ? (supabase as any).from('traces_raw').insert(traceRows) : Promise.resolve(),
  ])

  // Tally insert failures as rejections
  let insertFails = 0
  for (const result of inserts) {
    if (result.status === 'rejected') insertFails++
  }

  const accepted = acceptedEvents.length - insertFails
  const rejected = events.length - accepted

  // Update API key last_used_at (fire and forget)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ;(supabase as any)
    .from('api_keys')
    .update({ last_used_at: new Date().toISOString() })
    .eq('key_hash', crypto.createHash('sha256').update(rawKey).digest('hex'))
    .then(() => {})

  return NextResponse.json(
    { accepted, rejected, errors } satisfies IngestResponse,
    { status: 202 }
  )
}