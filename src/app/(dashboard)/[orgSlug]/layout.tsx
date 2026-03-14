// src/app/(dashboard)/[orgSlug]/layout.tsx
import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { RealtimeProvider } from '@/components/dashboard/RealtimeProvider'

interface Props {
  children: React.ReactNode
  params: { orgSlug: string }
}

export default async function OrgLayout({ children, params }: Props) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const { data: org } = await supabase
    .from('orgs')
    .select('id, name, slug, plan')
    .eq('slug', params.orgSlug)
    .single()

  if (!org) notFound()

  const { data: membership } = await supabase
    .from('org_members')
    .select('role')
    .eq('org_id', org.id)
    .eq('user_id', user.id)
    .single()

  // If no membership, user doesn't belong to this org
  if (!membership) notFound()

  const nav = [
    { href: `/${org.slug}/errors`,      label: 'Errors',      icon: '🔴' },
    { href: `/${org.slug}/sessions`,    label: 'Sessions',    icon: '👤' },
    { href: `/${org.slug}/performance`, label: 'Performance', icon: '⚡' },
    { href: `/${org.slug}/anomalies`,   label: 'Anomalies',   icon: '🔔' },
  ]

  return (
    <RealtimeProvider orgId={org.id}>
      <div className="flex h-screen bg-gray-50">
        {/* Sidebar */}
        <aside className="w-56 bg-slate-900 flex flex-col flex-shrink-0">
          {/* Org name */}
          <div className="p-4 border-b border-slate-700">
            <div className="text-white font-semibold truncate">{org.name}</div>
            <div className="text-slate-400 text-xs mt-0.5 capitalize">{org.plan} plan</div>
          </div>

          {/* Nav */}
          <nav className="flex-1 p-3 space-y-1">
            {nav.map(item => (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-center gap-2.5 px-3 py-2 rounded-md text-slate-300
                           hover:bg-slate-800 hover:text-white text-sm transition-colors"
              >
                <span>{item.icon}</span>
                {item.label}
              </Link>
            ))}
          </nav>

          {/* User + sign out */}
          <div className="p-3 border-t border-slate-700 space-y-2">
            <div>
              <div className="text-slate-300 text-xs truncate">{user.email}</div>
              <div className="text-slate-500 text-xs capitalize">{membership.role}</div>
            </div>
            <form action="/auth/signout" method="POST">
              <button
                type="submit"
                className="w-full text-left px-2 py-1.5 rounded text-slate-400 hover:text-white
                           hover:bg-slate-800 text-xs transition-colors"
              >
                Sign out →
              </button>
            </form>
          </div>
        </aside>

        {/* Main content */}
        <main className="flex-1 overflow-auto">
          {children}
        </main>
      </div>
    </RealtimeProvider>
  )
}
