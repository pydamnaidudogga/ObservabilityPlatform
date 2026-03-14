'use client'
// src/components/dashboard/IssueDetail.tsx
import { useState } from 'react'
import type { Issue, ErrorRaw } from '@/types'

interface Props {
  issue: Issue
  recentErrors: ErrorRaw[]
  orgSlug: string
}

export function IssueDetail({ issue, recentErrors, orgSlug }: Props) {
  const [tab, setTab] = useState<'overview' | 'events' | 'stack'>('overview')
  const latestError = recentErrors[0]

  return (
    <div className="bg-white rounded-lg border overflow-hidden h-fit">
      {/* Header */}
      <div className="p-4 border-b bg-gray-50">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="font-semibold text-gray-900 text-sm leading-tight">{issue.title}</h2>
            {issue.culprit && (
              <div className="text-xs text-gray-500 font-mono mt-0.5">{issue.culprit}</div>
            )}
          </div>
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${
            issue.status === 'open' ? 'bg-red-100 text-red-700' :
            issue.status === 'resolved' ? 'bg-green-100 text-green-700' :
            'bg-gray-100 text-gray-500'
          }`}>
            {issue.status}
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b text-sm">
        {(['overview','events','stack'] as const).map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 font-medium capitalize border-b-2 transition-colors ${
              tab === t ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="p-4">
        {tab === 'overview' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <Stat label="Occurrences"    value={issue.occurrence_count.toLocaleString()} />
              <Stat label="Affected Users" value={issue.affected_users.toString()} />
              <Stat label="First Seen"     value={new Date(issue.first_seen).toLocaleString()} />
              <Stat label="Last Seen"      value={new Date(issue.last_seen).toLocaleString()} />
              <Stat label="Level"          value={issue.level} />
              <Stat label="Environment"    value={latestError?.environment ?? '—'} />
            </div>
            {latestError?.context && (
              <div>
                <div className="text-xs font-medium text-gray-500 mb-1">Context</div>
                <pre className="text-xs bg-gray-50 p-2 rounded overflow-auto max-h-32 font-mono">
                  {JSON.stringify(latestError.context, null, 2)}
                </pre>
              </div>
            )}
          </div>
        )}

        {tab === 'events' && (
          <div className="space-y-2">
            {recentErrors.map(err => (
              <div key={err.id} className="text-xs border rounded p-2">
                <div className="flex justify-between text-gray-500 mb-1">
                  <span className="font-mono">{err.id.slice(0, 8)}</span>
                  <span>{new Date(err.occurred_at).toLocaleString()}</span>
                </div>
                <div className="text-gray-700 font-medium truncate">{err.message}</div>
                {err.user_id && (
                  <div className="text-gray-500 mt-0.5">User: {err.user_id}</div>
                )}
              </div>
            ))}
            {recentErrors.length === 0 && (
              <p className="text-gray-400 text-center py-4">No recent events</p>
            )}
          </div>
        )}

        {tab === 'stack' && (
          <div>
            {latestError?.stack_frames ? (
              <div className="space-y-1">
                {latestError.stack_frames.map((frame, i) => (
                  <div
                    key={i}
                    className={`text-xs p-2 rounded font-mono ${
                      frame.in_app ? 'bg-red-50 border border-red-100' : 'bg-gray-50 text-gray-500'
                    }`}
                  >
                    <div className={frame.in_app ? 'text-red-700 font-medium' : ''}>
                      {frame.fn ?? '<anonymous>'}
                    </div>
                    <div className="text-gray-400 mt-0.5">
                      {frame.file}:{frame.line}{frame.col ? `:${frame.col}` : ''}
                    </div>
                    {frame.context && frame.in_app && (
                      <pre className="mt-1 text-gray-600 whitespace-pre-wrap text-xs">
                        {frame.context.join('\n')}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            ) : latestError?.stack_trace ? (
              <pre className="text-xs bg-gray-900 text-gray-200 p-3 rounded overflow-auto max-h-96 font-mono">
                {latestError.stack_trace}
              </pre>
            ) : (
              <p className="text-gray-400 text-center py-4 text-sm">No stack trace available</p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-gray-500">{label}</div>
      <div className="font-medium text-gray-900">{value}</div>
    </div>
  )
}
