/**
 * Return URL for Google sign-in and password-reset emails (Supabase, PKCE).
 * Exchanges the one-time code for a session cookie, makes sure the user has a
 * users row (new accounts start as the default Student role), then sends them
 * to their role's home page, or to ?next= when it is an allowed in-app page.
 */
import { NextResponse, type NextRequest } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { ensureUserRow } from '@/lib/ensure-user'
import { DEFAULT_ROLE, getHomePath, isValidRole } from '@/lib/roles'

// Only these pages may be used as ?next= (prevents open redirects)
const ALLOWED_NEXT = new Set(['/reset-password'])

function toLogin(request: NextRequest, error: string) {
  const url = new URL('/login', request.url)
  url.search = ''
  url.searchParams.set('error', error)
  return NextResponse.redirect(url)
}

/** Reset link that could not be used: back to the request form with an explanation */
function toForgot(request: NextRequest) {
  const url = new URL('/forgot-password', request.url)
  url.search = ''
  url.searchParams.set('error', 'link_invalid')
  return NextResponse.redirect(url)
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const nextParam = params.get('next')
  const next = nextParam && ALLOWED_NEXT.has(nextParam) ? nextParam : null
  const isRecovery = next === '/reset-password'

  // User cancelled at Google, or the provider returned an error
  if (params.get('error')) {
    if (isRecovery) return toForgot(request)
    return toLogin(request, params.get('error') === 'access_denied' ? 'oauth_cancelled' : 'oauth_failed')
  }

  const code = params.get('code')
  if (!code) {
    return isRecovery ? toForgot(request) : toLogin(request, 'oauth_failed')
  }

  const supabase = await createServerClient()
  if (!supabase) {
    return toLogin(request, 'not_configured')
  }

  const { data, error } = await supabase.auth.exchangeCodeForSession(code)
  if (error || !data.user) {
    console.error('Auth code exchange failed:', error?.message)
    // Expired/used link, or opened in a different browser from the one that asked for it
    return isRecovery ? toForgot(request) : toLogin(request, 'oauth_failed')
  }

  const row = await ensureUserRow(supabase, data.user)
  if (row?.active === false) {
    await supabase.auth.signOut()
    return toLogin(request, 'inactive')
  }

  if (next) return NextResponse.redirect(new URL(next, request.url))

  const role = row?.role && isValidRole(row.role) ? row.role : DEFAULT_ROLE
  return NextResponse.redirect(new URL(getHomePath(role), request.url))
}
