'use client'
import { useState, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export default function InviteContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const token = searchParams?.get('token') ?? null

  const [invite, setInvite] = useState<{ email: string; role: string; org_id: string } | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [accepting, setAccepting] = useState(false)
  const [password, setPassword] = useState('')
  const [isNewUser, setIsNewUser] = useState(false)

  useEffect(() => {
    if (!token) { setError('Invalid invitation link'); setLoading(false); return }

    fetch(`/api/v1/invitations?token=${token}`)
      .then(r => r.json())
      .then(data => {
        if (data.error) { setError(data.error); return }
        setInvite(data)
        const supabase = createClient()
        supabase.auth.getUser().then(({ data: { user } }) => setIsNewUser(!user))
      })
      .catch(() => setError('Failed to load invitation'))
      .finally(() => setLoading(false))
  }, [token])

  async function handleAccept(e: React.FormEvent) {
    e.preventDefault()
    if (!invite || !token) return
    setAccepting(true)
    setError('')

    const supabase = createClient()

    if (isNewUser && password) {
      const { error: signupError } = await supabase.auth.signUp({ email: invite.email, password })
      if (signupError) { setError(signupError.message); setAccepting(false); return }
    }

    const res = await fetch('/api/v1/invitations/accept', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })

    const data = await res.json()
    if (data.error) { setError(data.error); setAccepting(false); return }

    router.push('/')
    router.refresh()
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="animate-spin w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full" />
      </div>
    )
  }

  if (error && !invite) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="bg-slate-900 rounded-xl border border-slate-800 p-8 max-w-sm w-full text-center">
          <div className="text-4xl mb-4">❌</div>
          <h2 className="text-white font-semibold mb-2">Invalid Invitation</h2>
          <p className="text-slate-400 text-sm">{error}</p>
          <button onClick={() => router.push('/auth/login')}
            className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-500">
            Go to Login
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-blue-600 mb-4">
            <svg className="w-7 h-7 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-white">You&apos;re invited!</h1>
          <p className="text-slate-400 text-sm mt-1">
            Join as <span className="text-white font-medium">{invite?.role}</span>
          </p>
        </div>

        <div className="bg-slate-900 rounded-xl border border-slate-800 p-6">
          <div className="mb-4 p-3 bg-slate-800 rounded-lg">
            <p className="text-slate-400 text-xs">Invited email</p>
            <p className="text-white text-sm font-medium mt-0.5">{invite?.email}</p>
          </div>

          <form onSubmit={handleAccept} className="space-y-4">
            {isNewUser && (
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1.5">
                  Create a password
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                  minLength={6}
                  placeholder="At least 6 characters"
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white
                             placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}
            {error && <p className="text-red-400 text-sm">{error}</p>}
            <button
              type="submit"
              disabled={accepting}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 disabled:bg-blue-800
                         text-white font-medium rounded-lg text-sm transition-colors"
            >
              {accepting ? 'Accepting…' : 'Accept Invitation'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
