"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Loader2, MailCheck } from "lucide-react"
import { AuthShell } from "@/components/auth/auth-shell"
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
      <AuthShell>
        <Card>
          <CardHeader className="space-y-2 text-center">
            <MailCheck className="mx-auto h-10 w-10 text-primary" />
            <CardTitle className="text-xl font-semibold">Check your email</CardTitle>
            <CardDescription>
              We sent a confirmation link to <span className="font-medium text-foreground">{formData.email.trim()}</span>.
              Open it to finish creating your account.
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Button asChild variant="outline" className="w-full">
              <Link href="/login">Back to sign in</Link>
            </Button>
          </CardFooter>
        </Card>
      </AuthShell>
    )
  }

  return (
    <AuthShell>
      <Card>
        <CardHeader className="space-y-1">
          <CardTitle className="text-2xl font-semibold">Create an account</CardTitle>
          <CardDescription>Book tutoring sessions at the STEM Center.</CardDescription>
        </CardHeader>
        <form onSubmit={handleRegister}>
          <CardContent className="space-y-4">
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <GoogleSignInButton label="Sign up with Google" disabled={loading} onError={setError} />
            <AuthDivider />
            <div className="space-y-2">
              <Label htmlFor="fullName">Full name</Label>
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
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="you@gannon.edu"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                required
                disabled={loading}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                placeholder="At least 8 characters"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                required
                minLength={8}
                disabled={loading}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirm password</Label>
              <Input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                placeholder="Re-enter your password"
                value={formData.confirmPassword}
                onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
                required
                disabled={loading}
              />
            </div>
          </CardContent>
          <CardFooter className="flex flex-col space-y-4">
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Creating account...
                </>
              ) : (
                "Create account"
              )}
            </Button>
            <p className="text-sm text-center text-muted-foreground">
              Already have an account?{" "}
              <Link href="/login" className="font-medium text-primary hover:underline">
                Sign in
              </Link>
            </p>
          </CardFooter>
        </form>
      </Card>
    </AuthShell>
  )
}
