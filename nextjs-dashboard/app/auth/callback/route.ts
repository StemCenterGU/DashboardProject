/**
 * OAuth return URL (Google sign-in via Supabase).
 * Exchanges the one-time code for a session cookie, makes sure the user has a
 * users row (new accounts start as the default Student role), then sends them
 * to their role's home page.
 */
import { NextResponse, type NextRequest } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { ensureUserRow } from '@/lib/ensure-user'
import { DEFAULT_ROLE, getHomePath, isValidRole } from '@/lib/roles'

function toLogin(request: NextRequest, error: string) {
  const url = new URL('/login', request.url)
  url.search = ''
  url.searchParams.set('error', error)
  return NextResponse.redirect(url)
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams

  // User cancelled at Google, or the provider returned an error
  if (params.get('error')) {
    return toLogin(request, params.get('error') === 'access_denied' ? 'oauth_cancelled' : 'oauth_failed')
  }

  const code = params.get('code')
  if (!code) {
    return toLogin(request, 'oauth_failed')
  }

  const supabase = await createServerClient()
  if (!supabase) {
    return toLogin(request, 'not_configured')
  }

  const { data, error } = await supabase.auth.exchangeCodeForSession(code)
  if (error || !data.user) {
    console.error('OAuth code exchange failed:', error?.message)
    return toLogin(request, 'oauth_failed')
  }

  const row = await ensureUserRow(supabase, data.user)
  if (row?.active === false) {
    await supabase.auth.signOut()
    return toLogin(request, 'inactive')
  }

  const role = row?.role && isValidRole(row.role) ? row.role : DEFAULT_ROLE
  return NextResponse.redirect(new URL(getHomePath(role), request.url))
}
