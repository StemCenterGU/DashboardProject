"use client"

import { Suspense, useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { AlertCircle, ArrowRight, CheckCircle2, Loader2 } from "lucide-react"
import { AuthShell } from "@/components/auth/auth-shell"
import { PasswordInput } from "@/components/auth/password-input"
import { AuthDivider, GoogleSignInButton } from "@/components/auth/google-sign-in-button"

// Messages for ?error= codes set by /auth/callback
const CALLBACK_ERRORS: Record<string, string> = {
  oauth_cancelled: "Google sign-in was cancelled.",
  oauth_failed: "Google sign-in failed. Please try again.",
  inactive: "Your account has been deactivated. Contact the STEM Center if you think this is a mistake.",
  not_configured: "Sign-in is not configured on this server.",
}

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState(false)

  useEffect(() => {
    const registered = searchParams.get("registered") === "true"
    const errorCode = searchParams.get("error")
    if (registered) setSuccess(true)
    if (errorCode) setError(CALLBACK_ERRORS[errorCode] ?? "Sign-in failed. Please try again.")
    if (registered || errorCode) {
      router.replace("/login", { scroll: false })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    setSuccess(false)
    setLoading(true)
    setError("")

    try {
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: email.toLowerCase().trim(),
        password,
      })

      if (authError) {
        let errorMessage = "Invalid email or password"
        if (authError.message.includes("Email not confirmed")) {
          errorMessage = "Please verify your email before signing in"
        } else if (authError.message.includes("Invalid login credentials")) {
          errorMessage = "Invalid email or password"
        } else if (authError.message) {
          errorMessage = authError.message
        }
        setError(errorMessage)
        setLoading(false)
        return
      }

      if (!authData.session) {
        setError("Failed to create session. Please try again.")
        setLoading(false)
        return
      }

      // "/" sends each role to its own home page
      router.replace("/")
      router.refresh()
    } catch (err) {
      console.error("Login error:", err)
      setError("An error occurred. Please try again.")
      setLoading(false)
    }
  }

  return (
    <AuthShell title="Welcome back" description="Sign in to book sessions and manage your schedule.">
      <form onSubmit={handleLogin} className="space-y-5">
        {success && (
          <Alert className="border-brand-200 bg-brand-50">
            <CheckCircle2 className="h-5 w-5 text-brand-700" />
            <AlertDescription className="text-base text-brand-800">Account created. You can sign in now.</AlertDescription>
          </Alert>
        )}
        {error && (
          <Alert variant="destructive" role="alert">
            <AlertCircle className="h-5 w-5" />
            <AlertDescription className="text-base">{error}</AlertDescription>
          </Alert>
        )}

        <GoogleSignInButton disabled={loading} onError={setError} />
        <p className="-mt-2 text-center text-sm text-stone-600">Recommended for Gannon students and staff</p>
        <AuthDivider />

        <div className="space-y-2">
          <Label htmlFor="email" className="text-base">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="you@gannon.edu"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            disabled={loading}
            className="h-12 text-base"
          />
        </div>
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-3">
            <Label htmlFor="password" className="text-base">Password</Label>
            <Link
              href="/forgot-password"
              className="rounded-sm text-base font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Forgot password?
            </Link>
          </div>
          <PasswordInput
            id="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            disabled={loading}
            className="h-12 text-base"
          />
        </div>

        <Button type="submit" className="h-12 w-full text-base font-semibold" disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              Signing in...
            </>
          ) : (
            <>
              Sign in
              <ArrowRight className="h-5 w-5" />
            </>
          )}
        </Button>

        <p className="pt-2 text-center text-base text-stone-700">
          New to the STEM Center?{" "}
          <Link href="/register" className="font-semibold text-primary underline-offset-4 hover:underline">
            Create an account
          </Link>
        </p>
      </form>
    </AuthShell>
  )
}

function LoginFallback() {
  return (
    <AuthShell title="Welcome back" description="Sign in to book sessions and manage your schedule.">
      <div className="flex justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-label="Loading" />
      </div>
    </AuthShell>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginFallback />}>
      <LoginForm />
    </Suspense>
  )
}
