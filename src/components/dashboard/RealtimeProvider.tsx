'use client'
// src/components/dashboard/RealtimeProvider.tsx
// Supabase Realtime subscription for live anomaly + issue updates.
// Falls back to 30s polling if WebSocket unavailable.

import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Anomaly, Issue } from '@/types'

interface RealtimeContextValue {
  latestAnomaly: Anomaly | null
  latestIssue: Issue | null
  connectionState: 'live' | 'polling' | 'connecting'
}

const RealtimeContext = createContext<RealtimeContextValue>({
  latestAnomaly: null,
  latestIssue: null,
  connectionState: 'connecting',
})

export function useRealtime() {
  return useContext(RealtimeContext)
}

interface Props {
  children: React.ReactNode
  orgId: string
}

export function RealtimeProvider({ children, orgId }: Props) {
  const [latestAnomaly, setLatestAnomaly] = useState<Anomaly | null>(null)
  const [latestIssue, setLatestIssue] = useState<Issue | null>(null)
  const [connectionState, setConnectionState] = useState<'live' | 'polling' | 'connecting'>('connecting')
  const pollingRef = useRef<NodeJS.Timeout | null>(null)
  const supabase = createClient()

  useEffect(() => {
    let connected = false

    const channel = supabase
      .channel(`org:${orgId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'anomalies', filter: `org_id=eq.${orgId}` },
        (payload) => {
          setLatestAnomaly(payload.new as Anomaly)
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'issues', filter: `org_id=eq.${orgId}` },
        (payload) => {
          setLatestIssue(payload.new as Issue)
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          connected = true
          setConnectionState('live')
          if (pollingRef.current) {
            clearInterval(pollingRef.current)
            pollingRef.current = null
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          connected = false
          setConnectionState('polling')
          startPolling()
        }
      })

    function startPolling() {
      if (pollingRef.current) return
      pollingRef.current = setInterval(async () => {
        const { data } = await supabase
          .from('anomalies')
          .select('*')
          .eq('org_id', orgId)
          .order('detected_at', { ascending: false })
          .limit(1)
          .single()
        if (data) setLatestAnomaly(data as Anomaly)
      }, 30_000)
    }

    // If not connected after 5s, start polling
    const connectTimeout = setTimeout(() => {
      if (!connected) {
        setConnectionState('polling')
        startPolling()
      }
    }, 5000)

    return () => {
      clearTimeout(connectTimeout)
      if (pollingRef.current) clearInterval(pollingRef.current)
      supabase.removeChannel(channel)
    }
  }, [orgId])

  return (
    <RealtimeContext.Provider value={{ latestAnomaly, latestIssue, connectionState }}>
      {children}
    </RealtimeContext.Provider>
  )
}
