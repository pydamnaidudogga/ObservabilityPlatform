'use client'
// src/components/dashboard/IssueList.tsx
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { Issue } from '@/types'

const LEVEL_COLORS = {
  fatal:   'bg-red-100 text-red-700',
  error:   'bg-orange-100 text-orange-700',
  warning: 'bg-yellow-100 text-yellow-700',
  info:    'bg-blue-100 text-blue-700',
}

const STATUS_COLORS = {
  open:     'text-red-600',
  resolved: 'text-green-600',
  ignored:  'text-gray-400',
}

interface Props {
  issues: Issue[]
  selectedId?: string
  orgSlug: string
  currentStatus: string
}

export function IssueList({ issues, selectedId, orgSlug, currentStatus }: Props) {
  const router = useRouter()
  const [updating, setUpdating] = useState<string | null>(null)

  const statusTabs = [
    { value: 'open',     label: 'Open' },
    { value: 'resolved', label: 'Resolved' },
    { value: 'ignored',  label: 'Ignored' },
    { value: 'all',      label: 'All' },
  ]

  async function updateStatus(issueId: string, newStatus: string) {
    setUpdating(issueId)
    await fetch(`/api/v1/issues/${issueId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    })
    setUpdating(null)
    router.refresh()
  }

  return (
    <div className="bg-white rounded-lg border overflow-hidden">
      {/* Filter tabs */}
      <div className="flex border-b">
        {statusTabs.map(tab => (
          <Link
            key={tab.value}
            href={`?status=${tab.value}`}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              currentStatus === tab.value
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </div>

      {/* Issue rows */}
      <div className="divide-y">
        {issues.map(issue => (
          <div
            key={issue.id}
            className={`flex items-start gap-3 p-3 hover:bg-gray-50 cursor-pointer transition-colors ${
              selectedId === issue.id ? 'bg-blue-50 border-l-2 border-l-blue-500' : ''
            }`}
          >
            <Link
              href={`?status=${currentStatus}&issue=${issue.id}`}
              className="flex-1 min-w-0"
            >
              <div className="flex items-center gap-2 mb-0.5">
                <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${LEVEL_COLORS[issue.level]}`}>
                  {issue.level}
                </span>
                <span className={`text-xs font-medium ${STATUS_COLORS[issue.status]}`}>
                  {issue.status}
                </span>
              </div>
              <div className="text-sm font-medium text-gray-900 truncate">{issue.title}</div>
              <div className="flex items-center gap-3 mt-1 text-xs text-gray-500">
                <span>{issue.occurrence_count.toLocaleString()} events</span>
                <span>{issue.affected_users} users</span>
                <span>{relativeTime(issue.last_seen)}</span>
              </div>
            </Link>

            {/* Quick actions */}
            <div className="flex gap-1 flex-shrink-0">
              {issue.status === 'open' && (
                <button
                  onClick={() => updateStatus(issue.id, 'resolved')}
                  disabled={updating === issue.id}
                  className="text-xs px-2 py-1 bg-green-100 text-green-700 rounded hover:bg-green-200 disabled:opacity-50"
                  title="Resolve"
                >
                  ✓
                </button>
              )}
              {issue.status === 'resolved' && (
                <button
                  onClick={() => updateStatus(issue.id, 'open')}
                  disabled={updating === issue.id}
                  className="text-xs px-2 py-1 bg-orange-100 text-orange-700 rounded hover:bg-orange-200 disabled:opacity-50"
                  title="Reopen"
                >
                  ↩
                </button>
              )}
              {issue.status !== 'ignored' && (
                <button
                  onClick={() => updateStatus(issue.id, 'ignored')}
                  disabled={updating === issue.id}
                  className="text-xs px-2 py-1 bg-gray-100 text-gray-500 rounded hover:bg-gray-200 disabled:opacity-50"
                  title="Ignore"
                >
                  —
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function relativeTime(ts: string): string {
  const diff = Date.now() - new Date(ts).getTime()
  const mins = Math.floor(diff / 60_000)
  if (mins < 1)   return 'just now'
  if (mins < 60)  return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24)   return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  return `${days}d ago`
}
