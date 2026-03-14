import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import crypto from 'crypto'
import { createClient } from '@/lib/supabase/server'
import { getAdminClient } from '@/lib/supabase/admin'

const InviteSchema = z.object({
  org_id: z.string().uuid(),
  email: z.string().email(),
  role: z.enum(['admin','member']).default('member'),
})

export async function POST(req: NextRequest) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const parsed = InviteSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })

  const { org_id, email, role } = parsed.data

  const { data: membership } = await supabase
    .from('org_members')
    .select('role')
    .eq('org_id', org_id)
    .eq('user_id', user.id)
    .single()

  if (!membership || !['owner','admin'].includes(membership.role)) {
    return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 })
  }

  const { data: orgRow } = await supabase.from('orgs').select('name').eq('id', org_id).single()
  const orgName = orgRow?.name ?? 'your team'

  const rawToken = crypto.randomBytes(32).toString('base64url')
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex')

  const admin = getAdminClient()
  const expiresAt = new Date(Date.now() + 7 * 86400_000).toISOString()

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: invite, error } = await (admin as any)
    .from('invitations')
    .insert({ org_id, email, role, token: tokenHash, invited_by: user.id, expires_at: expiresAt })
    .select('id, email, role, expires_at')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const inviteUrl = `${process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'}/auth/invite?token=${rawToken}`
  await sendInviteEmail({ to: email, orgName, inviteUrl })
    .catch(err => console.error('Email send failed (non-fatal):', err))

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (admin as any).from('audit_log').insert({
    org_id, actor_id: user.id, action: 'member.invite',
    resource_type: 'invitation', resource_id: invite.id,
    metadata: { email, role },
  })

  return NextResponse.json({ ...invite, invite_url: inviteUrl }, { status: 201 })
}

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token')
  if (!token) return NextResponse.json({ error: 'Token required' }, { status: 400 })

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
  const admin = getAdminClient()

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: invite, error } = await (admin as any)
    .from('invitations')
    .select('org_id, email, role, expires_at')
    .eq('token', tokenHash)
    .is('accepted_at', null)
    .gt('expires_at', new Date().toISOString())
    .single()

  if (error || !invite) {
    return NextResponse.json({ error: 'Invalid or expired invitation' }, { status: 404 })
  }

  return NextResponse.json(invite)
}

async function sendInviteEmail(opts: { to: string; orgName: string; inviteUrl: string }) {
  const RESEND_KEY = process.env.RESEND_API_KEY
  if (!RESEND_KEY) {
    console.log(`[INVITE EMAIL — no Resend key]\nTo: ${opts.to}\nURL: ${opts.inviteUrl}`)
    return
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'Observability Platform <invites@yourdomain.com>',
      to: opts.to,
      subject: `You've been invited to ${opts.orgName}`,
      html: `<h2>You're invited to join ${opts.orgName}</h2><p><a href="${opts.inviteUrl}">Accept Invitation</a></p><p>Expires in 7 days.</p>`,
    }),
  })
  if (!res.ok) throw new Error(`Resend error: ${res.status}`)
}