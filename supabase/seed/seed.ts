#!/usr/bin/env tsx
// supabase/seed/seed.ts
// Demo data: 3 orgs, 30 days of history, 1 anomaly, 1 replayable session, 1 latency degradation
// Run: npx tsx supabase/seed/seed.ts

import { createClient } from '@supabase/supabase-js'
import crypto from 'crypto'
import { config } from 'dotenv'
import { resolve } from 'path'

// Load .env.local from project root (two levels up from supabase/seed/)
config({ path: resolve(process.cwd(), '.env.local') })
config({ path: resolve(process.cwd(), '.env') })

const SUPABASE_URL     = process.env.NEXT_PUBLIC_SUPABASE_URL
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!SUPABASE_URL)     { console.error('❌ NEXT_PUBLIC_SUPABASE_URL is not set in .env.local'); process.exit(1) }
if (!SERVICE_ROLE_KEY) { console.error('❌ SUPABASE_SERVICE_ROLE_KEY is not set in .env.local'); process.exit(1) }

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

// ── Helpers ───────────────────────────────────────────────────
function uuid() { return crypto.randomUUID() }
function hoursAgo(h: number) { return new Date(Date.now() - h * 3_600_000).toISOString() }
function daysAgo(d: number)  { return new Date(Date.now() - d * 86_400_000).toISOString() }
function jitter(base: number, pct = 0.3) {
  return base * (1 + (Math.random() - 0.5) * 2 * pct)
}

async function insert<T>(table: string, rows: T[]) {
  const { error } = await supabase.from(table).insert(rows as never)
  if (error) { console.error(`Error inserting ${table}:`, error.message); throw error }
  console.log(`  ✓ ${rows.length} rows → ${table}`)
}

function buildStackFrames(culprit: string) {
  const [file, line] = culprit.split(':')
  return [
    {
      file, line: parseInt(line || '1'), col: 12, fn: 'handler', in_app: true,
      context: ['  const user = await db.users.findOne({ id: params.id })', '  return user.profile  // <- TypeError here'],
    },
    { file: 'node_modules/next/dist/server/route-handler.js', line: 89, fn: 'runHandler', in_app: false },
    { file: 'node_modules/next/dist/server/app-router.js', line: 144, fn: 'dispatch', in_app: false },
  ]
}

async function main() {
console.log('\n🌱 Seeding Observability Platform demo data…\n')

// ── 1. Create 3 demo orgs ────────────────────────────────────
const ORG_ACME = { id: uuid(), name: 'Acme Corp', slug: 'acme', plan: 'pro' }
const ORG_STARTUP = { id: uuid(), name: 'Startup Co', slug: 'startup', plan: 'free' }
const ORG_DEMO = { id: uuid(), name: 'Demo Org', slug: 'demo', plan: 'pro' }

await insert('orgs', [ORG_ACME, ORG_STARTUP, ORG_DEMO])

// ── 2. Look up demo users (pre-created via create_users.sql) ──
// Run supabase/seed/create_users.sql in the SQL Editor first.
const DEMO_USERS = [
  { email: 'alice@acme.example',    org: ORG_ACME,    role: 'owner' },
  { email: 'bob@acme.example',      org: ORG_ACME,    role: 'member' },
  { email: 'carol@startup.example', org: ORG_STARTUP, role: 'owner' },
  { email: 'demo@demo.example',     org: ORG_DEMO,    role: 'owner' },
]

const userIds: Record<string, string> = {}
for (const u of DEMO_USERS) {
  const { data: uid, error } = await supabase
    .rpc('get_user_id_by_email', { p_email: u.email })
  console.log(`  [debug] ${u.email} → uid=${JSON.stringify(uid)} err=${JSON.stringify(error)}`)
  if (error || !uid) {
    console.warn(`  ⚠ User ${u.email} not found — did you run create_users.sql?`)
    continue
  }
  userIds[u.email] = uid as string
  console.log(`  ✓ Found user: ${u.email} (${uid})`)
}

console.log('  [debug] userIds collected:', userIds)

// ── 3. Org memberships ────────────────────────────────────────
const members = DEMO_USERS
  .filter(u => userIds[u.email])
  .map(u => ({
    id: uuid(), org_id: u.org.id, user_id: userIds[u.email],
    role: u.role, accepted_at: daysAgo(30),
  }))
console.log(`  [debug] members to insert: ${members.length}`)
if (members.length === 0) {
  console.warn('  ⚠ No members to insert — users were not found via RPC')
  console.warn('  ⚠ Make sure get_user_id_by_email() function exists in SQL Editor')
} else {
  await insert('org_members', members)
}

// ── 4. API Keys ───────────────────────────────────────────────
function makeApiKey(orgId: string, name: string) {
  const raw = `obs_live_${crypto.randomBytes(24).toString('base64url')}`
  return {
    id: uuid(), org_id: orgId, name,
    key_hash: crypto.createHash('sha256').update(raw).digest('hex'),
    key_prefix: raw.slice(0, 16),
    scopes: ['ingest'],
    raw_key: raw,  // printed to console for testing
  }
}

const acmeKey   = makeApiKey(ORG_ACME.id, 'Production')
const startupKey = makeApiKey(ORG_STARTUP.id, 'Production')
const demoKey   = makeApiKey(ORG_DEMO.id, 'Production')

const { raw_key: acmeRaw, ...acmeKeyDb }       = acmeKey
const { raw_key: startupRaw, ...startupKeyDb } = startupKey
const { raw_key: demoRaw, ...demoKeyDb }       = demoKey

await insert('api_keys', [acmeKeyDb, startupKeyDb, demoKeyDb])

console.log('\n  API Keys (use for testing):')
console.log(`  Acme:    ${acmeRaw}`)
console.log(`  Startup: ${startupRaw}`)
console.log(`  Demo:    ${demoRaw}\n`)

// ── 5. ACME: 30 days of realistic error history ───────────────
console.log('📊 Seeding Acme Corp — 30 days history…')

const ACME_FINGERPRINTS = [
  { fp: 'fp_typeaerror_undefined', msg: "TypeError: Cannot read properties of undefined (reading 'id')", level: 'error', culprit: 'app/api/users/route.ts:47' },
  { fp: 'fp_unhandled_rejection', msg: 'UnhandledPromiseRejection: Fetch failed — ECONNREFUSED', level: 'error', culprit: 'lib/db/client.ts:23' },
  { fp: 'fp_auth_invalid_token', msg: 'AuthError: JWT expired', level: 'warning', culprit: 'middleware.ts:15' },
  { fp: 'fp_null_deref_order', msg: 'NullPointerException: order.items is null', level: 'fatal', culprit: 'app/checkout/route.ts:89' },
]

// Insert issues first
const acmeIssues = ACME_FINGERPRINTS.map(f => ({
  id: uuid(), org_id: ORG_ACME.id,
  fingerprint: f.fp, title: f.msg, culprit: f.culprit, level: f.level,
  status: 'open', first_seen: daysAgo(28), last_seen: hoursAgo(1),
  occurrence_count: 0, affected_users: 0,
}))
await insert('issues', acmeIssues)

// 30 days of raw errors + hourly aggregates
const acmeErrors: unknown[] = []
const acmeHourly: unknown[] = []

for (let day = 29; day >= 0; day--) {
  for (let hour = 0; hour < 24; hour++) {
    const baseH = day * 24 + hour

    for (const [idx, fp] of ACME_FINGERPRINTS.entries()) {
      // Normal traffic: 5-50 errors/hour with daily cycle
      const dayCycle = 1 + Math.sin((hour - 6) * Math.PI / 12) * 0.6
      const base = Math.floor(jitter(10 * dayCycle + idx * 3))
      const count = Math.max(0, base)

      // Error spike anomaly: 48 hours ago, one fingerprint spikes 10x
      const isSpike = day === 1 && hour >= 14 && hour <= 18 && idx === 0
      const finalCount = isSpike ? count * 10 : count

      // Hourly aggregate
      acmeHourly.push({
        org_id: ORG_ACME.id,
        issue_id: acmeIssues[idx].id,
        hour: new Date(Date.now() - baseH * 3_600_000).toISOString(),
        count: finalCount,
      })

      // Sample raw errors (keep dataset manageable: max 5 per hour)
      const rawCount = Math.min(finalCount, 5)
      for (let e = 0; e < rawCount; e++) {
        acmeErrors.push({
          id: uuid(),
          org_id: ORG_ACME.id,
          issue_id: acmeIssues[idx].id,
          fingerprint: fp.fp,
          message: fp.msg,
          level: fp.level,
          stack_frames: buildStackFrames(fp.culprit),
          context: { request: { url: `/api/${['users','orders','auth','checkout'][idx]}`, method: 'GET' } },
          user_id: `user_${Math.floor(Math.random() * 500)}`,
          environment: 'production',
          occurred_at: new Date(Date.now() - baseH * 3_600_000 + Math.random() * 3_600_000).toISOString(),
          rolled_up_at: new Date().toISOString(),
        })
      }
    }
  }
}

// Batch insert
for (let i = 0; i < acmeErrors.length; i += 500) {
  await insert('errors_raw', acmeErrors.slice(i, i + 500))
}
await insert('error_counts_hourly', acmeHourly)

// Update issue stats
for (const issue of acmeIssues) {
  const rows = acmeHourly.filter((h: any) => h.issue_id === issue.id)
  const total = rows.reduce((sum: number, h: any) => sum + h.count, 0)
  await supabase.from('issues').update({
    occurrence_count: total,
    affected_users: Math.floor(total * 0.6),
  }).eq('id', issue.id)
}
console.log('  ✓ Updated issue occurrence counts')

// ── 6. ACME: Anomaly (error spike 48h ago) ────────────────────
console.log('\n🔴 Seeding anomaly — error spike 48h ago…')
await insert('anomalies', [{
  id: uuid(),
  org_id: ORG_ACME.id,
  type: 'error_spike',
  severity: 'critical',
  title: "Error rate spike: 847 errors (12.4× normal)",
  description: "Observed 847 errors vs 68.3 baseline (z-score: 8.73) in hour ending 2 days ago at 16:00 UTC",
  ai_explanation: "A deployment at 15:47 UTC introduced a breaking change in the user lookup logic that caused TypeError exceptions on every authenticated API call. The spike correlates with the deployment window and resolved after rollback at 18:23 UTC. Investigate the diff between v2.3.1 and v2.3.2 in app/api/users/route.ts.",
  ai_generated_at: hoursAgo(47),
  metric_value: 847,
  baseline_value: 68.3,
  z_score: 8.73,
  affected_entity: null,
  detected_at: hoursAgo(48),
}])

// ── 7. ACME: Latency degradation (last 6 hours) ───────────────
console.log('\n⚡ Seeding latency degradation…')

const ENDPOINTS = [
  'GET /api/users', 'POST /api/orders', 'GET /api/products',
  'GET /api/dashboard', 'POST /api/auth/login',
]

const acmeTraces: unknown[] = []
const acmePerf: unknown[] = []

for (let day = 6; day >= 0; day--) {
  for (let hour = 0; hour < 24; hour++) {
    const baseH = day * 24 + hour
    const isDegrade = day === 0 && hour >= 18  // last 6 hours degraded

    for (const endpoint of ENDPOINTS) {
      const baseP50 = endpoint.includes('dashboard') ? 120 : 45
      const p50 = isDegrade && endpoint.includes('orders')
        ? jitter(baseP50 * 8)  // orders endpoint degraded 8×
        : jitter(baseP50)

      acmePerf.push({
        org_id: ORG_ACME.id,
        endpoint,
        hour: new Date(Date.now() - baseH * 3_600_000).toISOString(),
        p50: p50.toFixed(1),
        p90: (p50 * 2.1).toFixed(1),
        p99: (p50 * 4.5).toFixed(1),
        sample_count: Math.floor(jitter(200)),
        error_rate: isDegrade && endpoint.includes('orders') ? 0.12 : 0.01,
      })

      // Sample raw traces
      for (let t = 0; t < 5; t++) {
        const dur = jitter(p50)
        const startedAt = new Date(Date.now() - baseH * 3_600_000 + Math.random() * 3_600_000)
        acmeTraces.push({
          id: uuid(), org_id: ORG_ACME.id,
          trace_id: uuid().replace(/-/g, ''), span_id: uuid().slice(0, 16),
          name: endpoint, endpoint,
          http_method: endpoint.split(' ')[0],
          http_status: isDegrade && endpoint.includes('orders') && Math.random() < 0.1 ? 500 : 200,
          duration_ms: dur.toFixed(3),
          started_at: startedAt.toISOString(),
          ended_at: new Date(startedAt.getTime() + dur).toISOString(),
          rolled_up_at: new Date().toISOString(),
        })
      }
    }
  }
}

for (let i = 0; i < acmeTraces.length; i += 500) {
  await insert('traces_raw', acmeTraces.slice(i, i + 500))
}
await insert('perf_percentiles_hourly', acmePerf)

await insert('anomalies', [{
  id: uuid(),
  org_id: ORG_ACME.id,
  type: 'latency_drift',
  severity: 'critical',
  title: 'Latency spike on POST /api/orders: p99=2847ms (normal: 203ms)',
  description: 'p99 latency 2847ms vs 203ms baseline (z-score: 7.21)',
  ai_explanation: null,  // not yet generated — UI shows "Explain with AI" button
  metric_value: 2847,
  baseline_value: 203,
  z_score: 7.21,
  affected_entity: 'POST /api/orders',
  detected_at: hoursAgo(3),
}])

// ── 8. ACME: Replayable session ───────────────────────────────
console.log('\n👤 Seeding replayable session…')

const REPLAY_SESSION_ID = uuid()
const ANON_ID = `anon_${crypto.randomBytes(8).toString('hex')}`
const IDENTIFIED_USER = 'user_alice_123'
const SESSION_START = new Date(Date.now() - 2 * 3_600_000)

await insert('sessions', [{
  id: REPLAY_SESSION_ID,
  org_id: ORG_ACME.id,
  anonymous_id: ANON_ID,
  user_id: IDENTIFIED_USER,
  identified_at: new Date(SESSION_START.getTime() + 45_000).toISOString(),
  ip_address: '185.86.45.23',
  user_agent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/120.0',
  country: 'US',
  started_at: SESSION_START.toISOString(),
  ended_at: new Date(SESSION_START.getTime() + 8 * 60_000).toISOString(),
  duration_seconds: 480,
  event_count: 12,
  is_replay_ready: true,
}])

const sessionEvents = [
  { type: 'pageview',  props: { url: '/', title: 'Home' },                offset: 0 },
  { type: 'click',     props: { selector: 'button[data-cta]', text: 'Get Started' }, offset: 8 },
  { type: 'pageview',  props: { url: '/signup', title: 'Sign Up' },       offset: 12 },
  { type: 'identify',  props: { userId: IDENTIFIED_USER, email: 'alice@example.com' }, offset: 45 },
  { type: 'pageview',  props: { url: '/dashboard', title: 'Dashboard' },  offset: 48 },
  { type: 'click',     props: { selector: 'nav a[href="/orders"]' },       offset: 65 },
  { type: 'pageview',  props: { url: '/orders', title: 'Orders' },        offset: 67 },
  { type: 'click',     props: { selector: 'button.new-order' },           offset: 90 },
  { type: 'error',     props: { message: 'TypeError: Cannot read properties of undefined', issueId: acmeIssues[0].id }, offset: 92 },
  { type: 'click',     props: { selector: 'button.retry' },               offset: 105 },
  { type: 'pageview',  props: { url: '/orders/new', title: 'New Order' }, offset: 108 },
  { type: 'custom',    props: { event: 'order_completed', orderId: 'ord_abc123' }, offset: 240 },
]

await insert('session_events', sessionEvents.map(e => ({
  id: uuid(),
  org_id: ORG_ACME.id,
  session_id: REPLAY_SESSION_ID,
  event_type: e.type,
  properties: e.props,
  occurred_at: new Date(SESSION_START.getTime() + e.offset * 1000).toISOString(),
})))

// ── 9. STARTUP: lighter history ───────────────────────────────
console.log('\n📊 Seeding Startup Co…')

const startupIssue = {
  id: uuid(), org_id: ORG_STARTUP.id,
  fingerprint: 'fp_startup_404',
  title: "Error: Route not found — /api/v2/users",
  level: 'error', status: 'open',
  first_seen: daysAgo(5), last_seen: hoursAgo(2),
  occurrence_count: 847, affected_users: 312,
}
await insert('issues', [startupIssue])

const startupErrors = Array.from({ length: 50 }, (_, i) => ({
  id: uuid(), org_id: ORG_STARTUP.id, issue_id: startupIssue.id,
  fingerprint: 'fp_startup_404', message: startupIssue.title,
  level: 'error', environment: 'production',
  occurred_at: new Date(Date.now() - i * 3_600_000 * 0.5).toISOString(),
  rolled_up_at: new Date().toISOString(),
}))
await insert('errors_raw', startupErrors)

// Startup sessions
const startupSessions = Array.from({ length: 30 }, (_, i) => ({
  id: uuid(), org_id: ORG_STARTUP.id,
  anonymous_id: `anon_startup_${i}`,
  user_id: i % 3 === 0 ? `user_startup_${i}` : null,
  identified_at: i % 3 === 0 ? daysAgo(i % 5) : null,
  started_at: daysAgo(i % 7),
  event_count: Math.floor(Math.random() * 20) + 1,
}))
await insert('sessions', startupSessions)

// ── 10. DEMO ORG: minimal data ────────────────────────────────
console.log('\n📊 Seeding Demo Org…')

const demoSession = {
  id: uuid(), org_id: ORG_DEMO.id,
  anonymous_id: 'anon_demo_visitor',
  started_at: hoursAgo(1), event_count: 3,
}
await insert('sessions', [demoSession])

// ── 11. Summary ───────────────────────────────────────────────
console.log('\n✅ Seed complete!\n')
console.log('──────────────────────────────────────────')
console.log('DEMO ACCOUNTS:')
console.log('  alice@acme.example     / password123  (Acme Corp, owner)')
console.log('  bob@acme.example       / password123  (Acme Corp, member)')
console.log('  carol@startup.example  / password123  (Startup Co, owner)')
console.log('  demo@demo.example      / password123  (Demo Org, owner)')
console.log('')
console.log('DEMO SCENARIOS:')
console.log('  🔴 Error spike anomaly: Acme Corp / Anomalies (detected 48h ago)')
console.log('  ⚡ Latency degradation: Acme Corp / Performance / POST /api/orders')
console.log('  👤 Replayable session:  Acme Corp / Sessions (look for alice@example.com)')
console.log('──────────────────────────────────────────\n')
} // end main()

main().catch(err => {
  console.error('Seed failed:', err)
  process.exit(1)
})
