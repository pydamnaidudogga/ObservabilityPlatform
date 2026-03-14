interface Props { rows?: number }

export function LoadingSkeleton({ rows = 5 }: Props) {
  return (
    <div className="space-y-3 animate-pulse">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="bg-gray-200 rounded h-12" />
      ))}
    </div>
  )
}
