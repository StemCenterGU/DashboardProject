import Link from "next/link"
import { Wordmark } from "./wordmark"

const CONTACT_EMAIL = "stemcenter@gannon.edu"

export function SiteFooter() {
  return (
    <footer className="border-t bg-background">
      <div className="mx-auto max-w-6xl px-5 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-10 md:flex-row md:justify-between">
          <div className="max-w-xs">
            <Wordmark />
            <p className="mt-4 text-base leading-relaxed text-stone-600">
              Tutoring scheduling for the Gannon University STEM Center.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-10 sm:gap-16">
            <nav aria-label="Account">
              <h2 className="text-base font-semibold text-foreground">Account</h2>
              <ul className="mt-3 space-y-2.5 text-base">
                <li><Link href="/login" className="text-stone-600 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">Sign in</Link></li>
                <li><Link href="/register" className="text-stone-600 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">Create account</Link></li>
              </ul>
            </nav>
            <div>
              <h2 className="text-base font-semibold text-foreground">Contact</h2>
              <ul className="mt-3 space-y-2.5 text-base">
                <li>
                  <a href={`mailto:${CONTACT_EMAIL}`} className="text-stone-600 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
                    {CONTACT_EMAIL}
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>
        <div className="mt-12 border-t pt-6 text-base text-stone-600">
          <p>&copy; {new Date().getFullYear()} Gannon University STEM Center</p>
        </div>
      </div>
    </footer>
  )
}
