// src/components/ui/StatCard.tsx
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

// src/components/ui/PageHeader.tsx
interface PageHeaderProps {
  title: string
  subtitle?: string
  actions?: React.ReactNode
}

export function PageHeader({ title, subtitle, actions }: PageHeaderProps) {
  return (
    <div className="flex items-start justify-between mb-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900">{title}</h1>
        {subtitle && <p className="text-sm text-gray-500 mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div>{actions}</div>}
    </div>
  )
}

// src/components/ui/LoadingSkeleton.tsx
interface SkeletonProps { rows?: number }

export function LoadingSkeleton({ rows = 5 }: SkeletonProps) {
  return (
    <div className="space-y-3 animate-pulse">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="bg-gray-200 rounded h-12" />
      ))}
    </div>
  )
}

// src/components/ui/ErrorState.tsx
interface ErrorStateProps { message?: string; retry?: () => void }

export function ErrorState({ message = 'Something went wrong', retry }: ErrorStateProps) {
  return (
    <div className="text-center py-16">
      <div className="text-4xl mb-3">⚠️</div>
      <p className="text-gray-600">{message}</p>
      {retry && (
        <button
          onClick={retry}
          className="mt-3 px-4 py-2 bg-blue-600 text-white rounded text-sm hover:bg-blue-700"
        >
          Try again
        </button>
      )}
    </div>
  )
}
