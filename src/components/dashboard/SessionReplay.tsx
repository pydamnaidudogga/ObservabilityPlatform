'use client'
// src/components/dashboard/SessionReplay.tsx
// Skeleton replay player — shows event timeline for a session.
// Full DOM recording is a v2 feature; this demonstrates the data model.
import { useState } from 'react'
import type { Session, SessionEvent } from '@/types'

const EVENT_ICONS: Record<string, string> = {
  pageview:    '📄',
  click:       '🖱️',
  identify:    '👤',
  error:       '🔴',
  custom:      '⚡',
}

interface Props {
  session: Session
  events: SessionEvent[]
}

export function SessionReplay({ session, events }: Props) {
  const [playing, setPlaying] = useState(false)
  const [currentIndex, setCurrentIndex] = useState(0)

  const duration = session.duration_seconds ?? 0
  const progress = events.length > 0 ? (currentIndex / Math.max(events.length - 1, 1)) * 100 : 0

  function handlePlay() {
    if (events.length === 0) return
    setPlaying(true)
    setCurrentIndex(0)
    let i = 0
    const interval = setInterval(() => {
      i++
      setCurrentIndex(i)
      if (i >= events.length - 1) {
        clearInterval(interval)
        setPlaying(false)
      }
    }, 300)
  }

  return (
    <div className="bg-white rounded-lg border overflow-hidden">
      <div className="p-4 border-b bg-gray-50">
        <div className="flex items-start justify-between">
          <div>
            <div className="font-semibold text-sm">
              {session.user_id ? `User: ${session.user_id}` : `Anonymous: ${session.anonymous_id.slice(0, 16)}…`}
            </div>
            <div className="text-xs text-gray-500 mt-0.5">
              {new Date(session.started_at).toLocaleString()}
              {duration > 0 && ` · ${Math.round(duration)}s`}
              {session.country && ` · ${session.country}`}
            </div>
          </div>
          {session.identified_at && (
            <span className="text-xs px-2 py-0.5 bg-green-100 text-green-700 rounded-full">
              Identified
            </span>
          )}
        </div>

        {/* Anonymous → Identified stitching indicator */}
        {session.identified_at && (
          <div className="mt-2 flex items-center gap-2 text-xs">
            <span className="text-gray-400">👤 Anonymous</span>
            <span className="text-gray-300">→</span>
            <span className="text-green-600">✓ {session.user_id}</span>
            <span className="text-gray-400">at {new Date(session.identified_at).toLocaleTimeString()}</span>
          </div>
        )}
      </div>

      {/* Replay controls */}
      <div className="p-4 border-b">
        <div className="flex items-center gap-3 mb-2">
          <button
            onClick={handlePlay}
            disabled={playing || events.length === 0}
            className="px-3 py-1.5 bg-blue-600 text-white rounded text-sm disabled:opacity-50 hover:bg-blue-700"
          >
            {playing ? '⏸ Playing…' : '▶ Replay Session'}
          </button>
          <span className="text-xs text-gray-500">{events.length} events</span>
        </div>
        {/* Progress bar */}
        <div className="h-1.5 bg-gray-200 rounded overflow-hidden">
          <div
            className="h-full bg-blue-500 transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {/* Event timeline */}
      <div className="p-4 max-h-80 overflow-auto">
        <div className="space-y-1.5">
          {events.slice(0, currentIndex + 1).map((ev, i) => (
            <div
              key={ev.id}
              className={`flex items-start gap-2.5 text-xs p-2 rounded transition-colors ${
                i === currentIndex && playing ? 'bg-blue-50 border border-blue-200' : 'bg-gray-50'
              }`}
            >
              <span className="text-base leading-none mt-0.5">
                {EVENT_ICONS[ev.event_type] ?? '⚡'}
              </span>
              <div className="flex-1 min-w-0">
                <div className="font-medium text-gray-700">{ev.event_type}</div>
                {ev.properties && (
                  <div className="text-gray-400 truncate">
                    {JSON.stringify(ev.properties).slice(0, 80)}
                  </div>
                )}
              </div>
              <span className="text-gray-400 flex-shrink-0">
                {new Date(ev.occurred_at).toLocaleTimeString()}
              </span>
            </div>
          ))}
        </div>

        {events.length === 0 && (
          <p className="text-gray-400 text-center text-sm py-4">No events recorded</p>
        )}
      </div>
    </div>
  )
}
