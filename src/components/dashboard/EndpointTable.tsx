import Link from 'next/link'

interface EndpointRow {
  endpoint: string
  p50: number | null
  p90: number | null
  p99: number | null
  count: number
  error_rate: number
}

interface Props {
  endpoints: EndpointRow[]
  orgSlug: string
}

export function EndpointTable({ endpoints, orgSlug }: Props) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-gray-500 border-b">
            <th className="pb-2 font-medium">Endpoint</th>
            <th className="pb-2 font-medium text-right">P50</th>
            <th className="pb-2 font-medium text-right">P90</th>
            <th className="pb-2 font-medium text-right">P99</th>
            <th className="pb-2 font-medium text-right">Reqs</th>
            <th className="pb-2 font-medium text-right">Err%</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {endpoints.map(ep => (
            <tr key={ep.endpoint} className="hover:bg-gray-50">
              <td className="py-1.5 font-mono truncate max-w-32">
                <Link href={`?endpoint=${encodeURIComponent(ep.endpoint)}`} className="text-blue-600 hover:underline">
                  {ep.endpoint}
                </Link>
              </td>
              <td className="py-1.5 text-right text-green-600">{ep.p50 ? `${Math.round(ep.p50)}ms` : '—'}</td>
              <td className="py-1.5 text-right text-amber-600">{ep.p90 ? `${Math.round(ep.p90)}ms` : '—'}</td>
              <td className={`py-1.5 text-right font-medium ${(ep.p99 ?? 0) > 1000 ? 'text-red-600' : 'text-orange-600'}`}>
                {ep.p99 ? `${Math.round(ep.p99)}ms` : '—'}
              </td>
              <td className="py-1.5 text-right text-gray-600">{ep.count.toLocaleString()}</td>
              <td className={`py-1.5 text-right ${ep.error_rate > 0.05 ? 'text-red-600 font-medium' : 'text-gray-500'}`}>
                {(ep.error_rate * 100).toFixed(1)}%
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
