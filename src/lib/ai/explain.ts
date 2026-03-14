// src/lib/ai/explain.ts
// Anthropic wrapper for anomaly explanation.
// ALWAYS fails gracefully — null explanation is a valid, expected state.

import type { Anomaly } from '@/types'

interface ExplainResult {
  explanation: string | null
  fallback: boolean
  model: string | null
}

export async function explainAnomaly(anomaly: Anomaly): Promise<ExplainResult> {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    return { explanation: null, fallback: true, model: null }
  }

  const prompt = buildPrompt(anomaly)

  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 5000)  // 5s timeout

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 300,
        messages: [{ role: 'user', content: prompt }],
        system: `You are an observability expert. Given anomaly statistics, provide a concise 2-3 sentence 
explanation of what likely caused the anomaly and what engineers should investigate. 
Be specific and actionable. Do not use jargon. Focus on likely root causes.`,
      }),
      signal: controller.signal,
    })

    clearTimeout(timeout)

    if (!res.ok) {
      console.error(`Anthropic API error: ${res.status}`)
      return { explanation: null, fallback: true, model: null }
    }

    const data = await res.json()
    const text = data.content?.[0]?.text ?? null

    return { explanation: text, fallback: false, model: data.model }
  } catch (err) {
    if ((err as Error).name === 'AbortError') {
      console.error('Anthropic API timeout (5s)')
    } else {
      console.error('Anthropic API error:', err)
    }
    return { explanation: null, fallback: true, model: null }
  }
}

function buildPrompt(anomaly: Anomaly): string {
  const typeDescriptions = {
    error_spike: 'sudden increase in error rate',
    latency_drift: 'significant increase in response latency',
    activity_drop: 'unexpected drop in user activity',
  }

  return `Anomaly type: ${typeDescriptions[anomaly.type]}
Title: ${anomaly.title}
Statistics: ${anomaly.description}
Metric value: ${anomaly.metric_value}
Baseline value: ${anomaly.baseline_value}
Z-score: ${anomaly.z_score?.toFixed(2)}
${anomaly.affected_entity ? `Affected endpoint: ${anomaly.affected_entity}` : ''}
Detected at: ${anomaly.detected_at}

What likely caused this anomaly and what should engineers investigate?`
}

// src/app/api/v1/anomalies/explain/route.ts
// POST endpoint to generate AI explanation for an anomaly
