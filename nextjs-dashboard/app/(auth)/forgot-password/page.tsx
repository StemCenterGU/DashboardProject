"use client"

import { Suspense, useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { AlertCircle, ArrowLeft, ArrowRight, KeyRound, Loader2, MailCheck } from "lucide-react"
import { supabase } from "@/lib/supabase"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { AuthShell } from "@/components/auth/auth-shell"

const ICON_CLASS = "flex h-14 w-14 items-center justify-center rounded-full bg-brand-50"

function ForgotPasswordForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [email, setEmail] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [sentTo, setSentTo] = useState<string | null>(null)

  // ?error=link_invalid comes from /auth/callback when a reset link can't be used
  useEffect(() => {
    if (searchParams.get("error") === "link_invalid") {
      setError(
        "That reset link has expired or was already used. Links also only work in the browser where you asked for them. Request a new one below."
      )
      router.replace("/forgot-password", { scroll: false })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    const address = email.toLowerCase().trim()
    setLoading(true)
    setError("")
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(address, {
        redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
      })
      if (resetError) {
        const tooMany = resetError.status === 429 || /rate limit|security purposes/i.test(resetError.message)
        setError(
          tooMany
            ? "Too many requests. Please wait a minute, then try again."
            : resetError.message || "Could not send the reset email. Please try again."
        )
        return
      }
      // Same message whether or not the account exists, so this form can't be used to look up accounts
      setSentTo(address)
    } catch {
      setError("Could not send the reset email. Check your connection and try again.")
    } finally {
      setLoading(false)
    }
  }

  if (sentTo) {
    return (
      <AuthShell
        title="Check your email"
        icon={
          <span className={ICON_CLASS}>
            <MailCheck className="h-7 w-7 text-primary" aria-hidden />
          </span>
        }
        description={
          <>
            If an account exists for <span className="font-semibold text-foreground">{sentTo}</span>, we sent it a link
            to set a new password. The link works once and expires after an hour.
          </>
        }
      >
        <div className="space-y-4">
          <Button asChild className="h-12 w-full text-base font-semibold">
            <Link href="/login">Back to sign in</Link>
          </Button>
          <p className="text-center text-base text-stone-700">
            Didn&apos;t get it? Check your spam folder, or{" "}
            <button
              type="button"
              onClick={() => setSentTo(null)}
              className="font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            >
              try a different email
            </button>
            .
          </p>
          <p className="text-center text-sm text-stone-600">
            Signed up with Google? You don&apos;t need a password. Use &ldquo;Continue with Google&rdquo; instead.
          </p>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      title="Forgot your password?"
      icon={
        <span className={ICON_CLASS}>
          <KeyRound className="h-7 w-7 text-primary" aria-hidden />
        </span>
      }
      description="Enter the email you use for the STEM Center and we'll send you a link to set a new one."
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <Alert variant="destructive" role="alert">
            <AlertCircle className="h-5 w-5" />
            <AlertDescription className="text-base">{error}</AlertDescription>
          </Alert>
        )}
        <div className="space-y-2">
          <Label htmlFor="email" className="text-base">
            Email
          </Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="you@gannon.edu"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoFocus
            disabled={loading}
            className="h-12 text-base"
          />
        </div>
        <Button type="submit" className="h-12 w-full text-base font-semibold" disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              Sending link...
            </>
          ) : (
            <>
              Send reset link
              <ArrowRight className="h-5 w-5" />
            </>
          )}
        </Button>
        <p className="pt-2 text-center text-base">
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 font-semibold text-primary underline-offset-4 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Back to sign in
          </Link>
        </p>
      </form>
    </AuthShell>
  )
}

export default function ForgotPasswordPage() {
  return (
    <Suspense
      fallback={
        <AuthShell title="Forgot your password?">
          <div className="flex justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-label="Loading" />
          </div>
        </AuthShell>
      }
    >
      <ForgotPasswordForm />
    </Suspense>
  )
}
