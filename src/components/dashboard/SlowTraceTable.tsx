import type { TraceRaw } from '@/types'

interface Props { traces: TraceRaw[] }

export function SlowTraceTable({ traces }: Props) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-gray-500 border-b">
            <th className="pb-2 font-medium">Endpoint</th>
            <th className="pb-2 font-medium text-right">Duration</th>
            <th className="pb-2 font-medium text-right">Status</th>
            <th className="pb-2 font-medium text-right">Time</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {traces.map(t => (
            <tr key={t.id} className="hover:bg-gray-50">
              <td className="py-1.5 font-mono truncate max-w-40">
                <span className="text-gray-400 mr-1">{t.http_method}</span>
                {t.endpoint}
              </td>
              <td className={`py-1.5 text-right font-medium ${t.duration_ms > 1000 ? 'text-red-600' : 'text-orange-600'}`}>
                {t.duration_ms > 1000
                  ? `${(t.duration_ms / 1000).toFixed(2)}s`
                  : `${Math.round(t.duration_ms)}ms`}
              </td>
              <td className={`py-1.5 text-right ${(t.http_status ?? 0) >= 500 ? 'text-red-600' : 'text-gray-500'}`}>
                {t.http_status ?? '—'}
              </td>
              <td className="py-1.5 text-right text-gray-400">
                {new Date(t.started_at).toLocaleTimeString()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
