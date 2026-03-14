import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export default async function RootPage() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    redirect('/auth/login')
  }

  // Find first org membership and redirect there
 
  const { data: membership } = await (supabase as any)
    .from('org_members')
    .select('org_id')
    .eq('user_id', user!.id)
    .not('accepted_at', 'is', null)
    .limit(1)
    .single() as { data: { org_id: string } | null; error: unknown }


  if (!membership?.org_id) redirect('/auth/login')

  const { data: org } = await supabase
    .from('orgs')
    .select('slug')
    .eq('id', membership.org_id)
    .single()

  if (org?.slug) redirect(`/${org.slug}/errors`)

  
  // Logged in but no org — show a simple no-org state
  redirect('/auth/login')
}
