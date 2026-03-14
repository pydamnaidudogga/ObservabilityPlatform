import { Suspense } from 'react'
import InviteContent from './InviteContent'

export default function InvitePage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="animate-spin w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full" />
      </div>
    }>
      <InviteContent />
    </Suspense>
  )
}
