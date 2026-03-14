// src/app/(dashboard)/[orgSlug]/anomalies/page.tsx
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/ui/PageHeader'
import { AnomalyCard } from '@/components/dashboard/AnomalyCard'
import { AnomalyFeed } from '@/components/dashboard/AnomalyFeed'

interface Props {
  params: { orgSlug: string }
}

export default async function AnomaliesPage({ params }: Props) {
  const supabase = createClient()

  const { data: org } = await supabase
    .from('orgs')
    .select('id, name')
    .eq('slug', params.orgSlug)
    .single()

  if (!org) notFound()

  const { data: anomalies } = await supabase
    .from('anomalies')
    .select('*')
    .eq('org_id', org.id)
    .is('resolved_at', null)
    .order('detected_at', { ascending: false })
    .limit(50)

  const critical = anomalies?.filter(a => a.severity === 'critical') ?? []
  const warnings  = anomalies?.filter(a => a.severity === 'warning') ?? []

  return (
    <div className="p-6">
      <PageHeader
        title="Anomaly Detection"
        subtitle={`${org.name} · ${anomalies?.length ?? 0} active anomalies`}
      />

      {!anomalies || anomalies.length === 0 ? (
        <div className="text-center py-24">
          <div className="text-5xl mb-4">🎉</div>
          <h3 className="text-lg font-medium text-gray-900">No anomalies detected</h3>
          <p className="text-gray-500 mt-1 max-w-md mx-auto">
            The system is monitoring error rates, latency, and session activity.
            Anomalies are detected when metrics deviate more than 3σ from the 7-day baseline.
          </p>
          <div className="mt-6 p-4 bg-blue-50 rounded-lg inline-block text-left">
            <p className="text-blue-700 text-sm font-medium">Detection thresholds</p>
            <ul className="text-blue-600 text-sm mt-1 space-y-1">
              <li>• Error spike: &gt;3σ from hourly baseline + min 100 events</li>
              <li>• Latency drift: p99 &gt;3σ per endpoint + min 10 requests</li>
              <li>• Activity drop: sessions &gt;3σ below same hour last 4 weeks</li>
            </ul>
          </div>
        </div>
      ) : (
        <>
          {critical.length > 0 && (
            <div className="mb-6">
              <h2 className="text-sm font-semibold text-red-700 uppercase tracking-wide mb-3">
                🔴 Critical ({critical.length})
              </h2>
              <div className="space-y-3">
                {critical.map(a => (
                  <AnomalyCard key={a.id} anomaly={a} orgSlug={params.orgSlug} />
                ))}
              </div>
            </div>
          )}

          {warnings.length > 0 && (
            <div>
              <h2 className="text-sm font-semibold text-amber-700 uppercase tracking-wide mb-3">
                ⚠️ Warnings ({warnings.length})
              </h2>
              <div className="space-y-3">
                {warnings.map(a => (
                  <AnomalyCard key={a.id} anomaly={a} orgSlug={params.orgSlug} />
                ))}
              </div>
            </div>
          )}

          {/* Realtime feed — client component */}
          <AnomalyFeed orgId={org.id} initialAnomalies={anomalies} />
        </>
      )}
    </div>
  )
}
