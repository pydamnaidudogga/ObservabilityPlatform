// src/app/api/v1/anomalies/explain/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getAdminClient } from '@/lib/supabase/admin'
import { explainAnomaly } from '@/lib/ai/explain'

export async function POST(req: NextRequest) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { anomaly_id } = await req.json()
  if (!anomaly_id) return NextResponse.json({ error: 'anomaly_id required' }, { status: 400 })

  // Fetch anomaly — RLS ensures user can only see their own org's anomalies
  const { data: anomaly, error } = await supabase
    .from('anomalies')
    .select('*')
    .eq('id', anomaly_id)
    .single()

  if (error || !anomaly) {
    return NextResponse.json({ error: 'Anomaly not found' }, { status: 404 })
  }

  // If already explained, return cached
  if (anomaly.ai_explanation) {
    return NextResponse.json({
      explanation: anomaly.ai_explanation,
      fallback: false,
      cached: true,
    })
  }

  // Generate explanation (fails gracefully)
  const result = await explainAnomaly(anomaly)

  // Persist if successful
  if (result.explanation) {
    await getAdminClient()
      .from('anomalies')
      .update({
        ai_explanation: result.explanation,
        ai_generated_at: new Date().toISOString(),
      })
      .eq('id', anomaly_id)
      .eq('org_id', anomaly.org_id) 
  }

  return NextResponse.json({ ...result, cached: false })
}
