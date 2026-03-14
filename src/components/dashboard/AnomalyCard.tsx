'use client'
// src/components/dashboard/AnomalyCard.tsx
import { useState } from 'react'
import type { Anomaly } from '@/types'

const TYPE_ICONS = {
  error_spike:    '🔴',
  latency_drift:  '⚡',
  activity_drop:  '📉',
}

const SEVERITY_STYLES = {
  critical: 'border-red-300 bg-red-50',
  warning:  'border-amber-300 bg-amber-50',
}

interface Props {
  anomaly: Anomaly
  orgSlug: string
}

export function AnomalyCard({ anomaly, orgSlug }: Props) {
  const [explanation, setExplanation] = useState<string | null>(anomaly.ai_explanation)
  const [loading, setLoading] = useState(false)
  const [fallback, setFallback] = useState(false)
  const [expanded, setExpanded] = useState(false)

  async function requestExplanation() {
    if (explanation || loading) return
    setLoading(true)
    try {
      const res = await fetch('/api/v1/anomalies/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ anomaly_id: anomaly.id }),
      })
      const data = await res.json()
      setExplanation(data.explanation)
      setFallback(data.fallback)
    } catch {
      setFallback(true)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className={`border rounded-lg p-4 ${SEVERITY_STYLES[anomaly.severity]}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 flex-1">
          <span className="text-xl mt-0.5">{TYPE_ICONS[anomaly.type]}</span>
          <div className="flex-1 min-w-0">
            <div className="font-medium text-gray-900">{anomaly.title}</div>
            <div className="text-sm text-gray-600 mt-0.5">{anomaly.description}</div>
            <div className="flex items-center gap-3 mt-1.5 text-xs text-gray-500">
              <span>{new Date(anomaly.detected_at).toLocaleString()}</span>
              {anomaly.z_score && (
                <span className="font-mono">z={anomaly.z_score.toFixed(2)}</span>
              )}
              {anomaly.affected_entity && (
                <span className="font-mono truncate max-w-xs">{anomaly.affected_entity}</span>
              )}
            </div>

            {/* AI Explanation */}
            <div className="mt-3">
              {!explanation && !fallback && (
                <button
                  onClick={requestExplanation}
                  disabled={loading}
                  className="text-xs px-2.5 py-1 bg-violet-100 text-violet-700 rounded hover:bg-violet-200 transition-colors disabled:opacity-50"
                >
                  {loading ? '✨ Generating explanation…' : '✨ Explain with AI'}
                </button>
              )}

              {explanation && (
                <div className="mt-2 p-3 bg-white rounded border border-violet-200">
                  <div className="text-xs font-medium text-violet-700 mb-1">✨ AI Analysis</div>
                  <p className="text-sm text-gray-700">{explanation}</p>
                </div>
              )}

              {fallback && !explanation && (
                <div className="mt-2 p-2.5 bg-gray-100 rounded text-xs text-gray-500">
                  AI explanation unavailable — see raw statistics above.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Metrics */}
        <div className="text-right flex-shrink-0">
          {anomaly.metric_value != null && anomaly.baseline_value != null && (
            <div className="text-sm">
              <div className="font-mono font-semibold">{Math.round(anomaly.metric_value)}</div>
              <div className="text-gray-400 text-xs">vs {Math.round(anomaly.baseline_value)} baseline</div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
