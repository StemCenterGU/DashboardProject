"use client"

import { Suspense } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { ArrowLeft, Repeat } from "lucide-react"

/**
 * Repeating an appointment now happens inside the appointment dialog
 * (Appointment Tools > Repeat Appointment). This page stays as a pointer for old links.
 */
function RepeatAppointmentContent() {
  const router = useRouter()

  return (
    <div className="container mx-auto py-10">
      <Button
        variant="ghost"
        onClick={() => router.back()}
        className="mb-6"
      >
        <ArrowLeft className="mr-2 h-4 w-4" />
        Back
      </Button>

      <div className="flex flex-col items-center justify-center gap-3 min-h-[320px] border rounded-lg bg-muted/40 p-6 text-center">
        <Repeat className="h-8 w-8 text-primary" />
        <h1 className="text-2xl font-bold">Repeat Appointment</h1>
        <p className="text-muted-foreground max-w-md">
          Open the appointment from the schedule grid, then choose
          <span className="font-medium text-foreground"> Appointment Tools &gt; Repeat Appointment </span>
          to create a repeating series.
        </p>
        <Button asChild>
          <Link href="/scheduling">Go to Schedule</Link>
        </Button>
      </div>
    </div>
  )
}

export default function RepeatAppointmentPage() {
  return (
    <Suspense fallback={null}>
      <RepeatAppointmentContent />
    </Suspense>
  )
}
