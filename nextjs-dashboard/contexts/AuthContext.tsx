/**
 * Authentication Context Provider
 * Global access to the signed-in user and their role.
 *
 * The role always comes from the server (/api/auth/get-role → users table),
 * never from the Supabase session or user_metadata. UI checks are for display
 * only; every rule is enforced again in the API routes.
 *
 * const { user, role, isLoading } = useUser()
 */

'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from 'react'
import { createClient } from '@/lib/supabase-client'
import { User } from '@supabase/supabase-js'
import { isValidRole, type Role } from '@/lib/roles'

interface AuthContextType {
  user: User | null
  role: Role | null
  isLoading: boolean
  error: Error | null
  refreshRole: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

// How often to re-check the role (picks up role changes made by an admin)
const ROLE_REFRESH_MS = 60_000

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [role, setRole] = useState<Role | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)

  const supabase = useMemo(() => createClient(), [])

  const fetchRole = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/get-role', { cache: 'no-store' })
      if (!res.ok) {
        setRole(null)
        return
      }
      const data = await res.json()
      setRole(typeof data.role === 'string' && isValidRole(data.role) ? data.role : null)
      setError(null)
    } catch (err) {
      // Network blip: keep the last known role rather than flashing the UI
      console.error('Error fetching role:', err)
      setError(err as Error)
    }
  }, [])

  // Initial session + role
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (cancelled) return
        setUser(session?.user ?? null)
        if (session?.user) await fetchRole()
        else setRole(null)
      } catch (err) {
        if (!cancelled) {
          setUser(null)
          setRole(null)
        }
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [supabase, fetchRole])

  // Sign in / sign out in this or another tab
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      // The initial session is handled by the effect above, which only clears
      // isLoading once the role is known. Clearing it here first would let pages
      // see "loaded, no role" for a moment and redirect away.
      if (event === 'INITIAL_SESSION') return
      setUser(session?.user ?? null)
      if (!session?.user) {
        setRole(null)
      } else if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        await fetchRole()
      }
      setIsLoading(false)
    })
    return () => subscription.unsubscribe()
  }, [supabase, fetchRole])

  // Keep the role fresh: poll, and re-check when the tab regains focus
  useEffect(() => {
    if (!user) return
    const interval = setInterval(fetchRole, ROLE_REFRESH_MS)
    const onFocus = () => {
      if (document.visibilityState === 'visible') fetchRole()
    }
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [user, fetchRole])

  const refreshRole = useCallback(async () => {
    if (user) await fetchRole()
  }, [user, fetchRole])

  const value = useMemo(
    () => ({ user, role, isLoading, error, refreshRole }),
    [user, role, isLoading, error, refreshRole]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

/**
 * Access the signed-in user and role. Must be used inside <AuthProvider>.
 */
export function useUser() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useUser must be used within an AuthProvider')
  }
  return context
}

export function useIsAuthenticated(): boolean {
  const { user, isLoading } = useUser()
  return !isLoading && user !== null
}

export function useHasRole(allowedRoles: Role[]): boolean {
  const { role, isLoading } = useUser()
  return !isLoading && role !== null && allowedRoles.includes(role)
}
