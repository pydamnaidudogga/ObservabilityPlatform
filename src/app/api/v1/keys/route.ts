// src/app/api/v1/keys/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import crypto from 'crypto'
import { createClient } from '@/lib/supabase/server'
import { getAdminClient } from '@/lib/supabase/admin'

const CreateKeySchema = z.object({
  name: z.string().min(1).max(100),
  org_id: z.string().uuid(),
  scopes: z.array(z.enum(['ingest','read'])).default(['ingest']),
  expires_in_days: z.number().int().min(1).max(365).optional(),
})

// GET /api/v1/keys?org_id=<uuid>  — list keys for org
export async function GET(req: NextRequest) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const orgId = req.nextUrl.searchParams.get('org_id')
  if (!orgId) return NextResponse.json({ error: 'org_id required' }, { status: 400 })

  // RLS enforces membership
  const { data, error } = await supabase
    .from('api_keys')
    .select('id, name, key_prefix, scopes, revoked_at, expires_at, last_used_at, created_at')
    .eq('org_id', orgId)
    .is('revoked_at', null)
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ keys: data })
}

// POST /api/v1/keys — create new key
export async function POST(req: NextRequest) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const parsed = CreateKeySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request', details: parsed.error.flatten() }, { status: 400 })
  }

  const { name, org_id, scopes, expires_in_days } = parsed.data

  // Verify user is admin/owner of this org (via RLS on org_members)
  const { data: membership } = await supabase
    .from('org_members')
    .select('role')
    .eq('org_id', org_id)
    .eq('user_id', user.id)
    .single()

  if (!membership || !['owner','admin'].includes(membership.role)) {
    return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 })
  }

  // Generate key
  const rawKey = `obs_live_${crypto.randomBytes(24).toString('base64url')}`
  const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex')
  const keyPrefix = rawKey.slice(0, 16)

  const expiresAt = expires_in_days
    ? new Date(Date.now() + expires_in_days * 86400_000).toISOString()
    : null

  const admin = getAdminClient()
  const { data, error } = await admin
    .from('api_keys')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .insert({ org_id, name, key_hash: keyHash, key_prefix: keyPrefix, scopes } as any)
    .select('id, name, key_prefix, scopes, expires_at, created_at')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Audit log
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (admin as any).from('audit_log').insert({ org_id, actor_id: user.id, action: 'key.create', resource_type: 'api_key', resource_id: (data as any).id, metadata: { name, scopes } })

  // Return raw key ONCE — never stored
  return NextResponse.json({ ...(data as object), raw_key: rawKey }, { status: 201 })
}

// DELETE /api/v1/keys/:id — revoke key
export async function DELETE(req: NextRequest) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const keyId = req.nextUrl.searchParams.get('id')
  if (!keyId) return NextResponse.json({ error: 'id required' }, { status: 400 })

  // First fetch to get org_id for permission check
  const { data: key } = await supabase
    .from('api_keys')
    .select('org_id')
    .eq('id', keyId)
    .single()

  if (!key) return NextResponse.json({ error: 'Key not found' }, { status: 404 })

  const admin = getAdminClient()
  await admin
    .from('api_keys')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', keyId)
    .eq('org_id', key.org_id)

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (admin as any).from('audit_log').insert({ org_id: key.org_id, actor_id: user.id, action: 'key.revoke', resource_type: 'api_key', resource_id: keyId })

  return NextResponse.json({ revoked: true })
}