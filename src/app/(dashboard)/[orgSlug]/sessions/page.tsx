// src/app/(dashboard)/[orgSlug]/sessions/page.tsx
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatCard } from '@/components/ui/StatCard'
import { SessionList } from '@/components/dashboard/SessionList'
import { SessionReplay } from '@/components/dashboard/SessionReplay'

interface Props {
  params: { orgSlug: string }
  searchParams: { session?: string; identified?: string }
}

export default async function SessionsPage({ params, searchParams }: Props) {
  const supabase = createClient()

  const { data: org } = await supabase
    .from('orgs')
    .select('id, name')
    .eq('slug', params.orgSlug)
    .single()

  if (!org) notFound()

  let query = supabase
    .from('sessions')
    .select('*', { count: 'exact' })
    .eq('org_id', org.id)
    .order('started_at', { ascending: false })
    .limit(50)

  if (searchParams.identified === 'true') {
    query = query.not('user_id', 'is', null)
  }

  const [
    { data: sessions, count },
    { data: stats },
    selectedSession,
    sessionEvents,
  ] = await Promise.all([
    query,
    supabase.rpc('get_session_stats', { p_org_id: org.id }),
    searchParams.session
      ? supabase.from('sessions').select('*').eq('id', searchParams.session).eq('org_id', org.id).single().then(r => r.data)
      : Promise.resolve(null),
    searchParams.session
      ? supabase.from('session_events').select('*').eq('session_id', searchParams.session).eq('org_id', org.id)
          .order('occurred_at', { ascending: true }).then(r => r.data ?? [])
      : Promise.resolve([]),
  ])

  const s = stats as { total_24h: number; identified: number; anonymous: number; avg_duration: number } | null

  return (
    <div className="p-6">
      <PageHeader
        title="Sessions"
        subtitle={`${org.name} · ${count ?? 0} total sessions`}
      />

      <div className="grid grid-cols-4 gap-4 mb-6">
        <StatCard label="Sessions (24h)"  value={s?.total_24h ?? 0}                        color="blue" />
        <StatCard label="Identified"      value={s?.identified ?? 0}                       color="green" />
        <StatCard label="Anonymous"       value={s?.anonymous ?? 0}                        color="gray" />
        <StatCard label="Avg Duration"    value={s?.avg_duration ? `${Math.round(s.avg_duration)}s` : '—'} color="purple" />
      </div>

      {/* Stitching callout */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 mb-4 text-sm text-blue-700">
        <strong>Anonymous → Identified stitching:</strong> Sessions started anonymously are linked to a user
        when <code className="bg-blue-100 px-1 rounded">identify(userId)</code> is called.
        Historical events in the session are retroactively attributed.
      </div>

      <div className="flex gap-6">
        <div className={selectedSession ? 'w-1/2' : 'w-full'}>
          <SessionList
            sessions={sessions ?? []}
            selectedId={searchParams.session}
            orgSlug={params.orgSlug}
          />
        </div>

        {selectedSession && (
          <div className="w-1/2">
            <SessionReplay
              session={selectedSession}
              events={sessionEvents as never[]}
            />
          </div>
        )}
      </div>

      {(!sessions || sessions.length === 0) && (
        <div className="text-center py-24">
          <div className="text-5xl mb-4">👤</div>
          <h3 className="text-lg font-medium text-gray-900">No sessions yet</h3>
          <p className="text-gray-500 mt-1">
            Initialise the SDK and call <code>obs.session.start()</code> to begin tracking.
          </p>
        </div>
      )}
    </div>
  )
}
