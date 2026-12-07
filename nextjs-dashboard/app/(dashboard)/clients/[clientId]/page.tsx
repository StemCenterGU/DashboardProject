"use client"

import { useRouter } from "next/navigation"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { ArrowLeft, UserRound } from "lucide-react"

export default function ManageClientAccountPage() {
  const router = useRouter()

  return (
    <div className="container mx-auto py-10">
      <Button variant="ghost" onClick={() => router.back()} className="mb-6">
        <ArrowLeft className="mr-2 h-4 w-4" />
        Back
      </Button>

      <div className="flex flex-col items-center justify-center min-h-[400px] rounded-lg border bg-muted/40 p-6 text-center">
        <UserRound className="mb-4 h-10 w-10 text-primary" />
        <h1 className="text-2xl font-semibold mb-2">Client accounts</h1>
        <p className="text-muted-foreground max-w-md">
          Managing client accounts from here is not available yet. Client reports are available on the
          reports page.
        </p>
        <Button variant="outline" className="mt-6" asChild>
          <Link href="/reports">Go to client reports</Link>
        </Button>
      </div>
    </div>
  )
}
