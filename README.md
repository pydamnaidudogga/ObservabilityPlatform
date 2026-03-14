# Observability Platform

A production-minded, multi-tenant observability SaaS — lightweight Sentry + PostHog built with Next.js 14 App Router, Supabase, PostgreSQL RLS, and TypeScript.

## What it does

| Feature | Details |
|---|---|
| **Error Tracking** | Capture, group by fingerprint, resolve/resurface, stack trace rendering, affected user counts |
| **Session Tracking** | Anonymous-to-identified stitching, event timeline, replay skeleton |
| **Performance Monitoring** | p50/p90/p99 per endpoint, trend charts, slow trace table |
| **Anomaly Detection** | Statistical z-score detection (error spikes, latency drift, activity drops) with 7-day baseline |
| **AI Explanations** | Anthropic-powered anomaly explanations with graceful fallback |
| **Ingestion API** | Batch endpoint, idempotency, per-org rate limiting, hashed API keys |
| **Multi-Org** | Owner/Admin/Member RBAC, email invitations, cross-org user support |
| **Live Updates** | Supabase Realtime with 30s polling fallback |

## Architecture

```
Browser SDK → POST /api/v1/ingest → (auth + rate limit + dedup) → *_raw tables
                                                                        ↓
                                                             pg_cron (5 min rollup)
                                                                        ↓
                                                        hourly aggregates + anomaly detection
                                                                        ↓
                                                        Supabase Realtime → Dashboard
```

**Tenant isolation:** Every table has `org_id NOT NULL` + PostgreSQL RLS `FORCE ROW LEVEL SECURITY`. The Supabase anon key exposes only the `authenticated` role, which has RLS enforced. The service role key never leaves the server (used only in 2 files).

## Quick Start

### 1. Prerequisites

- Node.js 18+
- Supabase account (free tier works)
- Supabase CLI: `npm install -g supabase`

### 2. Clone & install

```bash
git clone <repo>
cd observability-platform
npm install
```

### 3. Create Supabase project

```bash
supabase login
supabase init
supabase link --project-ref <your-ref>
```

### 4. Configure environment

```bash
cp .env.example .env.local
# Fill in NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
```

### 5. Apply migrations

```bash
supabase db push
# Applies: 001_schema.sql, 002_rls.sql, 003_jobs_triggers.sql, 004_rate_limit_fn.sql
```

### 6. Enable Realtime

In Supabase dashboard: **Database → Replication** → enable for `anomalies` and `issues` tables.

### 7. Seed demo data

```bash
npm run seed
```

Creates 3 orgs, 30 days of history, 1 anomaly, 1 replayable session, 1 latency degradation.

### 8. Run

```bash
npm run dev
# Open http://localhost:3000
```

## Demo Accounts

| Email | Password | Org | Role |
|---|---|---|---|
| alice@acme.example | password123 | Acme Corp | owner |
| bob@acme.example | password123 | Acme Corp | member |
| carol@startup.example | password123 | Startup Co | owner |
| demo@demo.example | password123 | Demo Org | owner |

## Demo Scenarios

**Error spike anomaly** → login as Alice → Acme Corp → Anomalies
- Shows a critical error spike from 48h ago with AI explanation pre-generated

**Latency degradation** → Acme Corp → Performance → POST /api/orders
- p99 shows 8× degradation over last 6 hours with anomaly detected

**Replayable session** → Acme Corp → Sessions → find alice@example.com
- Anonymous → identified stitching at t+45s, click '▶ Replay Session'

## Ingestion API

```bash
# Send a batch of events
curl -X POST https://<your-domain>/api/v1/ingest \
  -H "Authorization: Bearer obs_live_..." \
  -H "Content-Type: application/json" \
  -d '{
    "events": [
      {
        "type": "error",
        "idempotency_key": "unique-client-uuid",
        "timestamp": "2025-01-15T10:23:44.123Z",
        "payload": {
          "message": "TypeError: Cannot read properties of undefined",
          "level": "error",
          "environment": "production",
          "user_id": "user_123"
        }
      }
    ]
  }'

# Response: 202 Accepted
# { "accepted": 1, "rejected": 0, "errors": [] }
```

## SDK Usage

```typescript
import { createObservability } from './sdk'

const obs = createObservability({
  apiKey: 'obs_live_...',
  endpoint: 'https://your-app.com',
  environment: 'production',
})

// Error capture
obs.error.capture(new Error('Something broke'), { user_id: 'user_123' })

// Session tracking with identify
const session = obs.session('anon_device_fingerprint')
// ... user logs in ...
session.identify('user_123')
session.track('purchase', { amount: 99.99 })

// Performance tracing
const span = obs.perf.trace('GET /api/products', '/api/products')
const data = await fetchProducts()
span.finish({ http_status: 200 })

// Or use the wrapper:
const data = await obs.perf.measure('GET /api/products', '/api/products', fetchProducts)
```

## Project Structure

```
src/
├── app/
│   ├── api/v1/
│   │   ├── ingest/route.ts     # Batch ingestion endpoint
│   │   ├── keys/route.ts       # API key management
│   │   ├── invitations/route.ts # Email invitations
│   │   └── anomalies/explain/  # AI explanation endpoint
│   └── (dashboard)/[orgSlug]/
│       ├── errors/page.tsx      # Error tracking
│       ├── sessions/page.tsx    # Session analytics
│       ├── performance/page.tsx # Performance monitoring
│       └── anomalies/page.tsx   # Anomaly detection
├── components/
│   ├── dashboard/               # Feature-specific components
│   ├── charts/                  # Recharts wrappers
│   └── ui/                      # Shared primitives
├── lib/
│   ├── supabase/                # Client factories (server, admin, browser)
│   ├── ingestion/               # Auth, rate limit, fingerprinting
│   └── ai/                      # Anthropic wrapper (graceful fallback)
├── types/index.ts               # All TypeScript types
└── middleware.ts                 # Auth guard + size limit
supabase/
├── migrations/                  # Numbered SQL migrations
└── seed/seed.ts                 # Demo data script
sdk/index.ts                     # Browser/Node SDK
```

## Rate Limits

| Plan | Limit | Behaviour |
|---|---|---|
| Free | 1,000 events/min | 429 + Retry-After |
| Pro | 10,000 events/min | 429 + Retry-After |
| Max batch | 500 events / 1MB | 400 / 413 |

## Anomaly Detection

Anomalies require **3σ deviation** from a 7-day hourly rolling baseline **and** minimum event volume. Low-traffic orgs see "Insufficient data for anomaly detection."

| Type | Trigger | Volume gate |
|---|---|---|
| Error spike | Error count > 3σ above hourly baseline | ≥ 100 errors in window |
| Latency drift | p99 > 3σ above endpoint baseline | ≥ 10 requests in window |
| Activity drop | Session count > 3σ below same-hour baseline (4 weeks) | ≥ 50 sessions in baseline |

## Security

- API keys: SHA-256 hashed, raw key shown once, never stored
- RLS: `FORCE ROW LEVEL SECURITY` on all tenant tables
- Service role: used in exactly 2 files, always with explicit `org_id` filter
- Invitations: token stored as SHA-256, raw token in email link only
- Audit log: all membership changes + key operations

## Deployment

### Vercel (recommended)

```bash
vercel env add NEXT_PUBLIC_SUPABASE_URL
vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY
vercel env add SUPABASE_SERVICE_ROLE_KEY
vercel env add NEXT_PUBLIC_APP_URL
vercel env add ANTHROPIC_API_KEY  # optional
vercel env add RESEND_API_KEY     # optional
vercel deploy
```

### Environment checklist

- [ ] `SUPABASE_SERVICE_ROLE_KEY` is **not** prefixed with `NEXT_PUBLIC_`
- [ ] Supabase project is on a region close to your Vercel region
- [ ] Realtime enabled for `anomalies` and `issues` tables
- [ ] pg_cron extension enabled (Supabase dashboard → Extensions)

## Known Limitations (v1)

- No full distributed tracing (no OpenTelemetry compatibility)
- No log aggregation or full-text log search
- Session replay is a skeleton (event timeline only, no DOM recording)
- Anomaly detection requires ~12 hours of data before baseline is meaningful
- AI explanations cost ~$0.001 per anomaly (haiku model)
