import Link from "next/link"
import { cn } from "@/lib/utils"

export function Wordmark({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <Link
      href="/"
      className={cn(
        "group inline-flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        className,
      )}
      aria-label="STEM Center home"
    >
      <span
        className={cn(
          "flex h-9 w-9 items-center justify-center rounded-md text-xs font-bold tracking-wide",
          inverted ? "bg-white text-primary" : "bg-primary text-primary-foreground",
        )}
        aria-hidden="true"
      >
        GU
      </span>
      <span className={cn("text-base font-semibold sm:text-[17px] tracking-tight", inverted ? "text-white" : "text-foreground")}>
        STEM Center
      </span>
    </Link>
  )
}
