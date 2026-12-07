"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { AlertCircle, ArrowRight, Loader2, MailCheck } from "lucide-react"
import { AuthShell } from "@/components/auth/auth-shell"
import { PasswordInput } from "@/components/auth/password-input"
import { AuthDivider, GoogleSignInButton } from "@/components/auth/google-sign-in-button"

export default function RegisterPage() {
  const router = useRouter()
  const [formData, setFormData] = useState({
    email: "",
    password: "",
    confirmPassword: "",
    fullName: "",
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [checkEmail, setCheckEmail] = useState(false)

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    setError("")

    const fullName = formData.fullName.trim()
    const email = formData.email.toLowerCase().trim()

    if (fullName.length < 2) {
      setError("Please enter your full name")
      return
    }
    if (formData.password.length < 8) {
      setError("Password must be at least 8 characters")
      return
    }
    if (formData.password !== formData.confirmPassword) {
      setError("Passwords do not match")
      return
    }

    setLoading(true)
    try {
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email,
        password: formData.password,
        options: {
          // Role is never taken from sign-up data; every new account starts as Student
          data: { full_name: fullName },
          emailRedirectTo: `${window.location.origin}/`,
        },
      })

      if (authError) {
        const msg = authError.message || ""
        setError(
          msg.toLowerCase().includes("already registered")
            ? "An account with this email already exists. Try signing in instead."
            : msg || "Registration failed. Please try again."
        )
        setLoading(false)
        return
      }

      if (!authData.user) {
        setError("Failed to create account. Please try again.")
        setLoading(false)
        return
      }

      // Supabase may return a user with no identities when the email is already taken
      if (authData.user.identities && authData.user.identities.length === 0) {
        setError("An account with this email already exists. Try signing in instead.")
        setLoading(false)
        return
      }

      if (authData.session) {
        // Email confirmation is off: already signed in
        router.replace("/")
        router.refresh()
        return
      }

      // Email confirmation is on: ask the user to confirm first
      setCheckEmail(true)
      setLoading(false)
    } catch (err) {
      console.error("Registration error:", err)
      setError("An error occurred. Please try again.")
      setLoading(false)
    }
  }

  if (checkEmail) {
    return (
      <AuthShell
        title="Check your email"
        icon={
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-50">
            <MailCheck className="h-7 w-7 text-primary" aria-hidden />
          </span>
        }
        description={
          <>
            We sent a confirmation link to <span className="font-semibold text-foreground">{formData.email.trim()}</span>.
            Open it to finish creating your account.
          </>
        }
      >
        <div className="space-y-4">
          <Button asChild className="h-12 w-full text-base font-semibold">
            <Link href="/login">Back to sign in</Link>
          </Button>
          <p className="text-center text-base text-stone-700">
            Didn&apos;t get it? Check your spam folder, or wait a minute and try again.
          </p>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Create your account" description="Book one-on-one tutoring for your STEM courses.">
      <form onSubmit={handleRegister} className="space-y-5">
        {error && (
          <Alert variant="destructive" role="alert">
            <AlertCircle className="h-5 w-5" />
            <AlertDescription className="text-base">{error}</AlertDescription>
          </Alert>
        )}

        <GoogleSignInButton label="Sign up with Google" disabled={loading} onError={setError} />
        <p className="-mt-2 text-center text-sm text-stone-600">Recommended for Gannon students and staff</p>
        <AuthDivider />

        <div className="space-y-2">
          <Label htmlFor="fullName" className="text-base">Full name</Label>
          <Input
            id="fullName"
            type="text"
            autoComplete="name"
            placeholder="Jane Doe"
            value={formData.fullName}
            onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
            required
            maxLength={120}
            disabled={loading}
            className="h-12 text-base"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="email" className="text-base">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="you@gannon.edu"
            value={formData.email}
            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            required
            disabled={loading}
            className="h-12 text-base"
          />
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="password" className="text-base">Password</Label>
            <PasswordInput
              id="password"
              autoComplete="new-password"
              placeholder="8+ characters"
              value={formData.password}
              onChange={(e) => setFormData({ ...formData, password: e.target.value })}
              required
              minLength={8}
              disabled={loading}
              className="h-12 text-base"
              aria-describedby="password-hint"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirmPassword" className="text-base">Confirm password</Label>
            <PasswordInput
              id="confirmPassword"
              autoComplete="new-password"
              placeholder="Re-enter it"
              value={formData.confirmPassword}
              onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
              required
              disabled={loading}
              className="h-12 text-base"
            />
          </div>
        </div>
        <p id="password-hint" className="-mt-2 text-sm text-stone-600">
          Use at least 8 characters.
        </p>

        <Button type="submit" className="h-12 w-full text-base font-semibold" disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              Creating account...
            </>
          ) : (
            <>
              Create account
              <ArrowRight className="h-5 w-5" />
            </>
          )}
        </Button>

        <p className="pt-2 text-center text-base text-stone-700">
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-primary underline-offset-4 hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    </AuthShell>
  )
}
