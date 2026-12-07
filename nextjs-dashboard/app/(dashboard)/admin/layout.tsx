/**
 * Admin Layout
 * Protects all /admin routes - only accessible to admins
 */

'use client'

import { useUser } from '@/contexts/AuthContext'
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { isFullAccess, getHomePath } from '@/lib/roles'
import { Loader2 } from 'lucide-react'

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const { role, isLoading } = useUser()
  const router = useRouter()

  useEffect(() => {
    // Send non-admin users to their own landing page (tutors cannot open /dashboard)
    if (!isLoading && !isFullAccess(role)) {
      router.replace(getHomePath(role))
    }
  }, [role, isLoading, router])

  // Show loading while checking auth
  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  // Don't render if not admin
  if (!isFullAccess(role)) {
    return null
  }

  // Render admin content
  return <>{children}</>
}
