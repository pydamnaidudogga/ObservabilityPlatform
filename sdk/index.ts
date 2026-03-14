// sdk/index.ts
// Observability Platform SDK — < 4KB gzip
// Usage:
//   const obs = createObservability({ apiKey: 'obs_live_...', endpoint: 'https://...' })
//   obs.error.capture(new Error('oops'))
//   const session = obs.session.start()
//   session.identify('user_123')

import { v4 as uuidv4 } from 'uuid'

interface Config {
  apiKey: string
  endpoint: string
  environment?: string
  release?: string
  debug?: boolean
  flushInterval?: number  // ms, default 5000
  maxQueueSize?: number   // default 100
}

interface QueuedEvent {
  type: 'error' | 'session_start' | 'session_event' | 'trace'
  idempotency_key: string
  timestamp: string
  payload: Record<string, unknown>
}

function createObservability(config: Config) {
  const cfg = {
    environment: 'production',
    flushInterval: 5000,
    maxQueueSize: 100,
    debug: false,
    ...config,
  }

  const queue: QueuedEvent[] = []
  let flushTimer: ReturnType<typeof setInterval> | null = null

  // ── Queue & flush ─────────────────────────────────────────
  function enqueue(event: QueuedEvent) {
    if (queue.length >= cfg.maxQueueSize) {
      if (cfg.debug) console.warn('[obs] Queue full, dropping oldest event')
      queue.shift()
    }
    queue.push(event)
    if (!flushTimer) startFlushTimer()
  }

  function startFlushTimer() {
    flushTimer = setInterval(flush, cfg.flushInterval)
  }

  async function flush(): Promise<void> {
    if (queue.length === 0) return

    const batch = queue.splice(0, 50)  // max 50 per request
    try {
      const res = await fetchWithRetry(`${cfg.endpoint}/api/v1/ingest`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${cfg.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ events: batch }),
      }, 3)

      if (cfg.debug) {
        const data = await res.json()
        console.log('[obs] Flushed:', data)
      }
    } catch (err) {
      // Re-queue on failure (up to max size)
      if (cfg.debug) console.error('[obs] Flush failed, re-queuing:', err)
      queue.unshift(...batch.slice(0, cfg.maxQueueSize - queue.length))
    }
  }

  async function fetchWithRetry(url: string, opts: RequestInit, retries: number): Promise<Response> {
    let lastError: Error | null = null
    let delay = 1000
    for (let i = 0; i <= retries; i++) {
      try {
        const res = await fetch(url, opts)
        if (res.status === 503) throw new Error('Service unavailable')
        if (res.status === 429) {
          const retryAfter = parseInt(res.headers.get('Retry-After') ?? '60') * 1000
          await sleep(retryAfter)
          continue
        }
        return res
      } catch (err) {
        lastError = err as Error
        if (i < retries) await sleep(delay)
        delay = Math.min(delay * 2, 30_000)
      }
    }
    throw lastError
  }

  // ── Error capture ─────────────────────────────────────────
  const errorModule = {
    capture(
      err: Error | string,
      opts: { user_id?: string; session_id?: string; tags?: Record<string, string> } = {}
    ) {
      const error = typeof err === 'string' ? new Error(err) : err
      const frames = parseStack(error.stack ?? '')

      enqueue({
        type: 'error',
        idempotency_key: uuidv4(),
        timestamp: new Date().toISOString(),
        payload: {
          message: error.message,
          level: 'error',
          stack_trace: error.stack,
          stack_frames: frames,
          environment: cfg.environment,
          release: cfg.release,
          user_id: opts.user_id,
          session_id: opts.session_id,
          context: { tags: opts.tags },
        },
      })
    },

    captureMessage(message: string, level: 'info' | 'warning' | 'error' = 'info') {
      enqueue({
        type: 'error',
        idempotency_key: uuidv4(),
        timestamp: new Date().toISOString(),
        payload: { message, level, environment: cfg.environment },
      })
    },
  }

  // ── Session ───────────────────────────────────────────────
  function session(anonymousId: string) {
    const sessionId = uuidv4()

    enqueue({
      type: 'session_start',
      idempotency_key: `session_start_${sessionId}`,
      timestamp: new Date().toISOString(),
      payload: {
        anonymous_id: anonymousId,
        user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
      },
    })

    return {
      sessionId,
      anonymousId,

      identify(userId: string) {
        enqueue({
          type: 'session_event',
          idempotency_key: `identify_${sessionId}_${userId}`,
          timestamp: new Date().toISOString(),
          payload: {
            session_id: sessionId,
            anonymous_id: anonymousId,
            event_type: 'identify',
            user_id: userId,
          },
        })
      },

      track(eventType: string, properties?: Record<string, unknown>) {
        enqueue({
          type: 'session_event',
          idempotency_key: uuidv4(),
          timestamp: new Date().toISOString(),
          payload: {
            session_id: sessionId,
            anonymous_id: anonymousId,
            event_type: eventType,
            properties,
          },
        })
      },

      pageview(url: string, title?: string) {
        this.track('pageview', { url, title })
      },
    }
  }

  // ── Performance / Tracing ─────────────────────────────────
  const perfModule = {
    trace(name: string, endpoint: string) {
      const traceId   = uuidv4().replace(/-/g, '')
      const spanId    = uuidv4().slice(0, 16)
      const startedAt = new Date()

      return {
        finish(opts: { http_status?: number; http_method?: string; tags?: Record<string, unknown> } = {}) {
          const endedAt = new Date()
          enqueue({
            type: 'trace',
            idempotency_key: `trace_${spanId}`,
            timestamp: startedAt.toISOString(),
            payload: {
              trace_id: traceId,
              span_id: spanId,
              name,
              endpoint,
              duration_ms: endedAt.getTime() - startedAt.getTime(),
              started_at: startedAt.toISOString(),
              ended_at: endedAt.toISOString(),
              http_status: opts.http_status,
              http_method: opts.http_method,
              tags: opts.tags,
            },
          })
        },
      }
    },

    async measure<T>(name: string, endpoint: string, fn: () => Promise<T>): Promise<T> {
      const span = perfModule.trace(name, endpoint)
      try {
        const result = await fn()
        span.finish({ http_status: 200 })
        return result
      } catch (err) {
        span.finish({ http_status: 500 })
        throw err
      }
    },
  }

  // ── Auto-flush on page unload (browser) ──────────────────
  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', () => { void flush() })
    // Also auto-capture unhandled errors
    window.addEventListener('error', (ev) => {
      errorModule.capture(ev.error ?? new Error(ev.message))
    })
    window.addEventListener('unhandledrejection', (ev) => {
      errorModule.capture(ev.reason instanceof Error ? ev.reason : new Error(String(ev.reason)))
    })
  }

  return {
    error: errorModule,
    session,
    perf: perfModule,
    flush,
    destroy() {
      if (flushTimer) { clearInterval(flushTimer); flushTimer = null }
    },
  }
}

// ── Stack trace parser ─────────────────────────────────────
function parseStack(stack: string) {
  return stack.split('\n')
    .filter(line => line.includes('at '))
    .map(line => {
      const match = line.trim().match(/at (.+?) \((.+?):(\d+):(\d+)\)/) ??
                    line.trim().match(/at (.+?):(\d+):(\d+)/)
      if (!match) return null
      const hasFunction = match.length === 5
      return {
        fn:     hasFunction ? match[1] : '<anonymous>',
        file:   hasFunction ? match[2] : match[1],
        line:   parseInt(hasFunction ? match[3] : match[2]),
        col:    parseInt(hasFunction ? match[4] : match[3]),
        in_app: !(line.includes('node_modules') || line.includes('<anonymous>')),
      }
    })
    .filter(Boolean)
    .slice(0, 20)
}

function sleep(ms: number) { return new Promise(r => setTimeout(r, ms)) }

export { createObservability }
export type { Config as ObservabilityConfig }
