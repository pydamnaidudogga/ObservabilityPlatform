'use client'
// src/components/dashboard/SessionList.tsx
import Link from 'next/link'
import type { Session } from '@/types'

interface Props {
  sessions: Session[]
  selectedId?: string
  orgSlug: string
}

export function SessionList({ sessions, selectedId, orgSlug }: Props) {
  return (
    <div className="bg-white rounded-lg border overflow-hidden">
      <div className="divide-y">
        {sessions.map(s => (
          <Link
            key={s.id}
            href={`?session=${s.id}`}
            className={`flex items-center gap-3 p-3 hover:bg-gray-50 transition-colors ${
              selectedId === s.id ? 'bg-blue-50 border-l-2 border-blue-500' : ''
            }`}
          >
            <div className="w-8 h-8 rounded-full bg-gray-200 flex items-center justify-center text-sm flex-shrink-0">
              {s.user_id ? '👤' : '?'}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-gray-900 truncate">
                {s.user_id ?? `Anonymous ${s.anonymous_id.slice(0, 12)}…`}
              </div>
              <div className="flex items-center gap-2 text-xs text-gray-500 mt-0.5">
                <span>{new Date(s.started_at).toLocaleString()}</span>
                <span>·</span>
                <span>{s.event_count} events</span>
                {s.duration_seconds && <span>· {Math.round(s.duration_seconds)}s</span>}
                {s.country && <span>· {s.country}</span>}
              </div>
            </div>
            {s.identified_at && (
              <span className="text-xs px-1.5 py-0.5 bg-green-100 text-green-700 rounded flex-shrink-0">ID</span>
            )}
            {s.is_replay_ready && (
              <span className="text-xs px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded flex-shrink-0">▶</span>
            )}
          </Link>
        ))}
      </div>
    </div>
  )
}
