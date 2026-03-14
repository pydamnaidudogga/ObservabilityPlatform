// src/middleware.ts
import { NextRequest, NextResponse } from 'next/server'
import { createServerClient, type CookieMethodsServer  } from '@supabase/ssr'

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  // ── Auth check for dashboard routes ────────────────────────
  if (pathname.startsWith('/(dashboard)') || pathname.match(/^\/[a-z0-9-]+\/(errors|sessions|performance|anomalies)/)) {
    const response = NextResponse.next()

    const cookieMethods: CookieMethodsServer = {
      getAll() { return request.cookies.getAll() },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options))
      },
    }
 
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { cookies: cookieMethods }
    )

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.redirect(new URL('/auth/login', request.url))
    }
    return response
  }

  // ── Ingest endpoint: body size guard ───────────────────────
  if (pathname === '/api/v1/ingest') {
    const contentLength = request.headers.get('content-length')
    if (contentLength && parseInt(contentLength) > 1_048_576) {
      return NextResponse.json(
        { error: 'Payload too large. Maximum 1MB per batch.' },
        { status: 413 }
      )
    }
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    '/api/v1/ingest',
    '/api/v1/(.*)',
    '/:orgSlug/(errors|sessions|performance|anomalies)/:path*',
  ],
}
