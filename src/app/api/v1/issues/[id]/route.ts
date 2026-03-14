// src/app/api/v1/issues/[id]/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { getAdminClient } from '@/lib/supabase/admin'

const PatchSchema = z.object({
  status: z.enum(['open', 'resolved', 'ignored']),
  assigned_to: z.string().uuid().optional(),
})

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const parsed = PatchSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }

  // Fetch issue to get org_id (RLS validates user is member)
  const { data: issue } = await supabase
    .from('issues')
    .select('org_id, status')
    .eq('id', params.id)
    .single()

  if (!issue) return NextResponse.json({ error: 'Issue not found' }, { status: 404 })

  // Check admin/owner role
  const { data: membership } = await supabase
    .from('org_members')
    .select('role')
    .eq('org_id', issue.org_id)
    .eq('user_id', user.id)
    .single()

  if (!membership || !['owner', 'admin'].includes(membership.role)) {
    return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 })
  }

  const updates: Record<string, unknown> = {
    status: parsed.data.status,
  }

  if (parsed.data.status === 'resolved') {
    updates.resolved_at = new Date().toISOString()
    updates.resolved_by = user.id
  } else if (parsed.data.status === 'open' && issue.status === 'resolved') {
    // Resurface
    updates.resolved_at = null
    updates.resolved_by = null
  }

  if (parsed.data.assigned_to !== undefined) {
    updates.assigned_to = parsed.data.assigned_to
  }

  const admin = getAdminClient()
  const { data, error } = await admin
    .from('issues')
    .update(updates)
    .eq('id', params.id)
    .eq('org_id', issue.org_id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  await admin.from('audit_log').insert({
    org_id: issue.org_id,
    actor_id: user.id,
    action: `issue.${parsed.data.status}`,
    target_type: 'issue',
    target_id: params.id,
  })

  return NextResponse.json(data)
}
