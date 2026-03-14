// src/app/(dashboard)/[orgSlug]/errors/page.tsx
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { IssueList } from '@/components/dashboard/IssueList'
import { IssueDetail } from '@/components/dashboard/IssueDetail'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatCard } from '@/components/ui/StatCard'
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton'
import type { Issue } from '@/types'

interface Props {
  params: { orgSlug: string }
  searchParams: { issue?: string; status?: string; q?: string; page?: string }
}

export default async function ErrorsPage({ params, searchParams }: Props) {
  const supabase = createClient()

  const { data: org } = await supabase
    .from('orgs')
    .select('id, name')
    .eq('slug', params.orgSlug)
    .single()

  if (!org) notFound()

  // Build query
  let query = supabase
    .from('issues')
    .select('*', { count: 'exact' })
    .eq('org_id', org.id)
    .order('last_seen', { ascending: false })
    .limit(50)

  if (searchParams.status && searchParams.status !== 'all') {
    query = query.eq('status', searchParams.status)
  } else if (!searchParams.status) {
    query = query.eq('status', 'open')
  }

  if (searchParams.q) {
    query = query.ilike('title', `%${searchParams.q}%`)
  }

  const [{ data: issues, count }, { data: stats }] = await Promise.all([
    query,
    supabase.rpc('get_error_stats', { p_org_id: org.id }),
  ])

  // Fetch selected issue detail
  let selectedIssue: Issue | null = null
  let recentErrors: unknown[] = []
  if (searchParams.issue) {
    const [{ data: issue }, { data: errors }] = await Promise.all([
      supabase.from('issues').select('*').eq('id', searchParams.issue).eq('org_id', org.id).single(),
      supabase.from('errors_raw').select('*').eq('issue_id', searchParams.issue).eq('org_id', org.id)
        .order('occurred_at', { ascending: false }).limit(10),
    ])
    selectedIssue = issue
    recentErrors = errors ?? []
  }

  const s = (stats as { open: number; resolved: number; errors_24h: number; affected_users: number } | null)

  return (
    <div className="p-6">
      <PageHeader
        title="Error Tracking"
        subtitle={`${org.name} · ${count ?? 0} issues`}
      />

      {/* Stats row */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        <StatCard label="Open Issues"     value={s?.open ?? 0}          color="red" />
        <StatCard label="Errors (24h)"    value={s?.errors_24h ?? 0}    color="orange" />
        <StatCard label="Affected Users"  value={s?.affected_users ?? 0} color="blue" />
        <StatCard label="Resolved Today"  value={s?.resolved ?? 0}      color="green" />
      </div>

      <div className="flex gap-6">
        {/* Issue list */}
        <div className={`${selectedIssue ? 'w-1/2' : 'w-full'}`}>
          <Suspense fallback={<LoadingSkeleton rows={10} />}>
            <IssueList
              issues={issues ?? []}
              selectedId={searchParams.issue}
              orgSlug={params.orgSlug}
              currentStatus={searchParams.status ?? 'open'}
            />
          </Suspense>
        </div>

        {/* Issue detail panel */}
        {selectedIssue && (
          <div className="w-1/2">
            <Suspense fallback={<LoadingSkeleton rows={15} />}>
              <IssueDetail
                issue={selectedIssue}
                recentErrors={recentErrors as never[]}
                orgSlug={params.orgSlug}
              />
            </Suspense>
          </div>
        )}
      </div>

      {/* Empty state */}
      {(!issues || issues.length === 0) && (
        <div className="text-center py-24">
          <div className="text-5xl mb-4">✅</div>
          <h3 className="text-lg font-medium text-gray-900">No issues found</h3>
          <p className="text-gray-500 mt-1">
            {searchParams.status === 'open' || !searchParams.status
              ? 'All clear — no open issues in this project.'
              : 'No issues match your current filters.'}
          </p>
        </div>
      )}
    </div>
  )
}
