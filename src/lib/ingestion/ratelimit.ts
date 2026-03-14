// src/lib/ingestion/ratelimit.ts
import { getAdminClient } from '@/lib/supabase/admin'

const LIMITS: Record<string, number> = {
  free: 1_000,
  pro: 10_000,
}

interface RateLimitResult {
  exceeded: boolean
  retryAfter: number
  remaining: number
}

export async function checkRateLimit(
  orgId: string,
  plan: string
): Promise<RateLimitResult> {
  const limit = LIMITS[plan] ?? LIMITS.free
  const supabase = getAdminClient()

  // Truncate to current minute
  const windowStart = new Date()
  windowStart.setSeconds(0, 0)

  // Upsert counter — increment by batch size (approximate: count later)
  const { data, error } = await supabase
    .rpc('increment_rate_limit', {
      p_org_id: orgId,
      p_window_start: windowStart.toISOString(),
      p_increment: 1,
    })

  if (error) {
    // Fail open — don't block ingestion on rate limit DB error
    console.error('Rate limit check failed:', error)
    return { exceeded: false, retryAfter: 0, remaining: limit }
  }

  const count = (data as number) ?? 0
  const exceeded = count > limit
  const secondsUntilNextWindow = 60 - new Date().getSeconds()

  return {
    exceeded,
    retryAfter: exceeded ? secondsUntilNextWindow : 0,
    remaining: Math.max(0, limit - count),
  }
}
