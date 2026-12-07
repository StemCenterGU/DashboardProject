import type { ReactNode } from "react"

/**
 * Shared layout for the sign-in and sign-up screens:
 * plain neutral background, a maroon wordmark and a single card.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-muted/50 px-4 py-10">
      <div className="mb-8 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary text-primary-foreground font-semibold">
          GU
        </div>
        <div className="leading-tight">
          <p className="text-base font-semibold text-foreground">STEM Center</p>
          <p className="text-xs text-muted-foreground">Gannon University Tutoring</p>
        </div>
      </div>
      <div className="w-full max-w-md">{children}</div>
    </div>
  )
}
