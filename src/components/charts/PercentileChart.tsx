'use client'
// src/components/charts/PercentileChart.tsx
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ResponsiveContainer,
} from 'recharts'
import type { PerfPercentileHourly } from '@/types'

interface Props {
  data: PerfPercentileHourly[]
}

export function PercentileChart({ data }: Props) {
  const chartData = data.map(row => ({
    hour: new Date(row.hour).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    p50:  row.p50  != null ? Math.round(row.p50)  : null,
    p90:  row.p90  != null ? Math.round(row.p90)  : null,
    p99:  row.p99  != null ? Math.round(row.p99)  : null,
  }))

  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
        <XAxis dataKey="hour" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
        <YAxis tick={{ fontSize: 11 }} unit="ms" />
        <Tooltip
          formatter={(v: number, name: string) => [`${v}ms`, name.toUpperCase()]}
          contentStyle={{ fontSize: 12, borderRadius: 6 }}
        />
        <Legend iconType="circle" iconSize={8} />
        <Line type="monotone" dataKey="p50" stroke="#22c55e" strokeWidth={2} dot={false} name="p50" connectNulls />
        <Line type="monotone" dataKey="p90" stroke="#f59e0b" strokeWidth={2} dot={false} name="p90" connectNulls />
        <Line type="monotone" dataKey="p99" stroke="#ef4444" strokeWidth={2} dot={false} name="p99" connectNulls />
      </LineChart>
    </ResponsiveContainer>
  )
}
