const COLOR_MAP = {
  red:    'bg-red-50 text-red-700 border-red-200',
  orange: 'bg-orange-50 text-orange-700 border-orange-200',
  green:  'bg-green-50 text-green-700 border-green-200',
  blue:   'bg-blue-50 text-blue-700 border-blue-200',
  purple: 'bg-purple-50 text-purple-700 border-purple-200',
  gray:   'bg-gray-50 text-gray-700 border-gray-200',
}

interface Props {
  label: string
  value: string | number
  color?: keyof typeof COLOR_MAP
  delta?: string
}

export function StatCard({ label, value, color = 'blue', delta }: Props) {
  return (
    <div className={`rounded-lg border p-4 ${COLOR_MAP[color]}`}>
      <div className="text-xs font-medium opacity-70 uppercase tracking-wide">{label}</div>
      <div className="text-2xl font-bold mt-1">{value}</div>
      {delta && <div className="text-xs mt-1 opacity-60">{delta}</div>}
    </div>
  )
}
