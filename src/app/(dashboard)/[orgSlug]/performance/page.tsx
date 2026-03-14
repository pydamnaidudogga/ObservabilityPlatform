// src/app/(dashboard)/[orgSlug]/performance/page.tsx
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatCard } from '@/components/ui/StatCard'
import { PercentileChart } from '@/components/charts/PercentileChart'
import { SlowTraceTable } from '@/components/dashboard/SlowTraceTable'
import { EndpointTable } from '@/components/dashboard/EndpointTable'

interface Props {
  params: { orgSlug: string }
  searchParams: { endpoint?: string; range?: string }
}

export default async function PerformancePage({ params, searchParams }: Props) {
  const supabase = createClient()

  const { data: org } = await supabase
    .from('orgs')
    .select('id, name')
    .eq('slug', params.orgSlug)
    .single()

  if (!org) notFound()

  const hours = searchParams.range === '7d' ? 168 : searchParams.range === '30d' ? 720 : 24
  const since = new Date(Date.now() - hours * 3600_000).toISOString()

  const [
    { data: percentiles },
    { data: slowTraces },
    { data: endpointSummary },
  ] = await Promise.all([
    // Hourly percentile trend
    supabase
      .from('perf_percentiles_hourly')
      .select('*')
      .eq('org_id', org.id)
      .gte('hour', since)
      .order('hour', { ascending: true })
      .then(r => ({
        ...r,
        data: searchParams.endpoint
          ? r.data?.filter(p => p.endpoint === searchParams.endpoint)
          : r.data,
      })),

    // Slowest raw traces
    supabase
      .from('traces_raw')
      .select('*')
      .eq('org_id', org.id)
      .gte('started_at', since)
      .order('duration_ms', { ascending: false })
      .limit(20),

    // Endpoint summary (p99, count, error rate)
    supabase
      .from('perf_percentiles_hourly')
      .select('endpoint, p50, p90, p99, sample_count, error_rate')
      .eq('org_id', org.id)
      .gte('hour', since)
      .order('p99', { ascending: false }),
  ])

  // Aggregate endpoint summary
  const endpointMap = new Map<string, { p50: number[]; p90: number[]; p99: number[]; count: number; errors: number }>()
  for (const row of endpointSummary ?? []) {
    if (!endpointMap.has(row.endpoint)) {
      endpointMap.set(row.endpoint, { p50: [], p90: [], p99: [], count: 0, errors: 0 })
    }
    const e = endpointMap.get(row.endpoint)!
    if (row.p50) e.p50.push(row.p50)
    if (row.p90) e.p90.push(row.p90)
    if (row.p99) e.p99.push(row.p99)
    e.count += row.sample_count
    e.errors += (row.error_rate ?? 0) * row.sample_count
  }

  const endpoints = Array.from(endpointMap.entries()).map(([ep, d]) => ({
    endpoint: ep,
    p50: d.p50.length ? d.p50.reduce((a, b) => a + b) / d.p50.length : null,
    p90: d.p90.length ? d.p90.reduce((a, b) => a + b) / d.p90.length : null,
    p99: d.p99.length ? d.p99.reduce((a, b) => a + b) / d.p99.length : null,
    count: d.count,
    error_rate: d.count > 0 ? d.errors / d.count : 0,
  })).sort((a, b) => (b.p99 ?? 0) - (a.p99 ?? 0))

  const overallP50 = percentiles?.length
    ? (percentiles.map(p => p.p50 ?? 0).reduce((a, b) => a + b) / percentiles.length).toFixed(0)
    : null
  const overallP99 = percentiles?.length
    ? Math.max(...percentiles.map(p => p.p99 ?? 0)).toFixed(0)
    : null

  return (
    <div className="p-6">
      <PageHeader
        title="Performance"
        subtitle={`${org.name} · Last ${searchParams.range ?? '24h'}`}
        actions={
          <div className="flex gap-2">
            {['24h','7d','30d'].map(r => (
              <a
                key={r}
                href={`?range=${r}`}
                className={`px-3 py-1 rounded text-sm font-medium transition-colors ${
                  (searchParams.range ?? '24h') === r
                    ? 'bg-blue-600 text-white'
                    : 'bg-white text-gray-600 border hover:bg-gray-50'
                }`}
              >
                {r}
              </a>
            ))}
          </div>
        }
      />

      <div className="grid grid-cols-4 gap-4 mb-6">
        <StatCard label="Avg P50"       value={overallP50 ? `${overallP50}ms` : '—'} color="green" />
        <StatCard label="Worst P99"     value={overallP99 ? `${overallP99}ms` : '—'} color="red" />
        <StatCard label="Endpoints"     value={endpoints.length}                        color="blue" />
        <StatCard label="Total Requests" value={endpoints.reduce((a, e) => a + e.count, 0).toLocaleString()} color="purple" />
      </div>

      {/* Percentile trend chart */}
      {percentiles && percentiles.length > 0 ? (
        <div className="bg-white rounded-lg border p-4 mb-6">
          <h2 className="font-semibold text-gray-800 mb-3">
            Latency Trend {searchParams.endpoint ? `— ${searchParams.endpoint}` : '(all endpoints)'}
          </h2>
          <PercentileChart data={percentiles} />
        </div>
      ) : (
        <div className="bg-white rounded-lg border p-8 mb-6 text-center">
          <div className="text-3xl mb-2">📊</div>
          <p className="text-gray-500">No performance data yet. Send some trace events to see latency trends.</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-6">
        {/* Endpoint breakdown */}
        <div className="bg-white rounded-lg border p-4">
          <h2 className="font-semibold text-gray-800 mb-3">Endpoint Breakdown</h2>
          {endpoints.length > 0
            ? <EndpointTable endpoints={endpoints} orgSlug={params.orgSlug} />
            : <p className="text-gray-400 text-sm py-4 text-center">No data</p>
          }
        </div>

        {/* Slowest traces */}
        <div className="bg-white rounded-lg border p-4">
          <h2 className="font-semibold text-gray-800 mb-3">Slowest Traces</h2>
          {slowTraces && slowTraces.length > 0
            ? <SlowTraceTable traces={slowTraces} />
            : <p className="text-gray-400 text-sm py-4 text-center">No slow traces</p>
          }
        </div>
      </div>
    </div>
  )
}
