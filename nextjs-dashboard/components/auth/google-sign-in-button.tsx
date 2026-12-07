"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"
import { supabase } from "@/lib/supabase"
import { Button } from "@/components/ui/button"

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
      <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.57-5.17 3.57-8.81z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.9l-3.88-3.02c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.11A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.29 14.28A7.2 7.2 0 0 1 4.91 12c0-.79.14-1.56.38-2.28V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4.01-3.11z" />
      <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44A11.97 11.97 0 0 0 12 0 12 12 0 0 0 1.28 6.61l4.01 3.11C6.23 6.88 8.88 4.77 12 4.77z" />
    </svg>
  )
}

/**
 * "Continue with Google" via Supabase OAuth (PKCE).
 * Google returns to /auth/callback, which creates the session and the users row
 * (new accounts always start as Student).
 */
export function GoogleSignInButton({
  label = "Continue with Google",
  disabled,
  onError,
}: {
  label?: string
  disabled?: boolean
  onError: (message: string) => void
}) {
  const [loading, setLoading] = useState(false)

  const handleClick = async () => {
    setLoading(true)
    onError("")
    try {
      // Fail with a clear message if the provider isn't switched on in Supabase,
      // instead of sending the user to a raw JSON error page.
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL
      const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      if (url && key) {
        const settings = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
        if (settings && settings.external?.google === false) {
          onError("Google sign-in isn't enabled yet. Please use your email and password for now.")
          setLoading(false)
          return
        }
      }

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: { prompt: "select_account" },
        },
      })
      if (error) {
        onError(error.message || "Could not start Google sign-in. Please try again.")
        setLoading(false)
      }
      // On success the browser navigates to Google; keep the spinner.
    } catch {
      onError("Could not start Google sign-in. Please try again.")
      setLoading(false)
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      className="h-12 w-full gap-3 text-base font-medium"
      onClick={handleClick}
      disabled={disabled || loading}
    >
      {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <GoogleMark />}
      {label}
    </Button>
  )
}

export function AuthDivider() {
  return (
    <div className="relative my-2">
      <div className="absolute inset-0 flex items-center">
        <span className="w-full border-t" />
      </div>
      <div className="relative flex justify-center text-sm">
        <span className="bg-background px-3 text-stone-600">or continue with email</span>
      </div>
    </div>
  )
}
