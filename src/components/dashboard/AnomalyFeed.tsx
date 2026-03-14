'use client'
// src/components/dashboard/AnomalyFeed.tsx
// Client component that listens for new anomalies via Realtime context.
import { useEffect, useState } from 'react'
import { useRealtime } from './RealtimeProvider'
import { AnomalyCard } from './AnomalyCard'
import type { Anomaly } from '@/types'

interface Props {
  orgId: string
  initialAnomalies: Anomaly[]
}

export function AnomalyFeed({ orgId, initialAnomalies }: Props) {
  const { latestAnomaly, connectionState } = useRealtime()
  const [newAnomalies, setNewAnomalies] = useState<Anomaly[]>([])

  useEffect(() => {
    if (
      latestAnomaly &&
      latestAnomaly.org_id === orgId &&
      !initialAnomalies.find(a => a.id === latestAnomaly.id) &&
      !newAnomalies.find(a => a.id === latestAnomaly.id)
    ) {
      setNewAnomalies(prev => [latestAnomaly, ...prev])
    }
  }, [latestAnomaly])

  return (
    <div className="mt-4">
      {/* Connection state badge */}
      <div className="flex items-center gap-2 mb-3">
        <div className={`w-2 h-2 rounded-full ${
          connectionState === 'live' ? 'bg-green-500 animate-pulse' :
          connectionState === 'polling' ? 'bg-amber-500' :
          'bg-gray-400'
        }`} />
        <span className="text-xs text-gray-500">
          {connectionState === 'live' ? 'Live updates' :
           connectionState === 'polling' ? 'Polling every 30s' :
           'Connecting…'}
        </span>
      </div>

      {/* New anomalies received via Realtime */}
      {newAnomalies.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-blue-700 uppercase tracking-wide mb-2">
            🆕 New ({newAnomalies.length})
          </h3>
          <div className="space-y-3">
            {newAnomalies.map(a => (
              <AnomalyCard key={a.id} anomaly={a} orgSlug="" />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
