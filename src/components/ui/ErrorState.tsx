interface Props {
  message?: string
  retry?: () => void
}

export function ErrorState({ message = 'Something went wrong', retry }: Props) {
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
