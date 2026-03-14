// src/lib/ingestion/auth.ts
import crypto from 'crypto'
import { getAdminClient } from '@/lib/supabase/admin'

interface VerifiedKey {
  orgId: string
  plan: string
  scopes: string[]
}

export async function verifyApiKey(rawKey: string): Promise<VerifiedKey> {
  if (!rawKey || rawKey.length < 20) {
    throw new Error('Invalid key format')
  }

  const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex')
  const supabase = getAdminClient()

  const { data, error } = await supabase
    .from('api_keys')
    .select('org_id, scopes, orgs(plan)')
    .eq('key_hash', keyHash)
    .is('revoked_at', null)
    .or('expires_at.is.null,expires_at.gt.' + new Date().toISOString())
    .single()

  if (error || !data) {
    throw new Error('Invalid or revoked API key')
  }

  return {
    orgId: data.org_id,
    plan: (data.orgs as { plan: string } | null)?.plan ?? 'free',
    scopes: data.scopes,
  }
}

// src/lib/ingestion/ratelimit.ts — Rate limiting with Postgres fallback
