"use client"

import { useState, useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Loader2, ChevronDown, AlertCircle, XCircle, Send, Paperclip, X, Calendar, Printer, Repeat, FilePlus, FileText, FileEdit, RotateCcw } from "lucide-react"
import { RecurringAppointmentDialog } from "@/components/recurring-appointment-dialog"
import type { RecurrencePattern } from "@/types"

/** Escape text before writing it into the print window's HTML */
function escapeHtml(value: string | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

/** Local YYYY-MM-DD for a Date */
function toDateString(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

interface FocusOption {
  focus_id: string
  course_code: string | null
  focus_label: string
}

export interface AppointmentDetailData {
  appointment_id: string
  tutor_id: string
  tutor_name: string | null
  student_name: string
  student_email: string | null
  course_name: string | null
  course_code: string | null
  start_time: string
  end_time: string
  status: string
  is_online: boolean | null
  is_walk_in: boolean | null
  notes: string | null
  /** Set by the API: false = read-only (e.g. student manager viewing another tutor's appointment) */
  can_edit?: boolean
  /** Set by the API: false = owner without staff tools (students can only cancel) */
  can_use_staff_tools?: boolean
}

interface AppointmentDetailDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  appointment: AppointmentDetailData | null
  tutorName: string
  date: string
  onUpdate?: () => void
}

interface ParsedNotes {
  courseInstructor: string
  purposes: string[]
  courseFocus: string
  courseCorrect: string
  classmates: string
  notes: string
  /** "Attachment: path" lines, kept so re-saving doesn't drop them */
  attachments: string[]
}

function parseNotesField(rawNotes: string): ParsedNotes {
  const result: ParsedNotes = {
    courseInstructor: "",
    purposes: [],
    courseFocus: "",
    courseCorrect: "",
    classmates: "",
    notes: "",
    attachments: [],
  }

  const extraLines: string[] = []
  let inNotes = false
  const lines = rawNotes.split("\n")
  for (const line of lines) {
    const isKnownField = /^(Course Instructor|Purpose|Course Focus|Course Correction|Classmates|Notes|Attachment):/.test(line)
    if (inNotes && !isKnownField) {
      // Continuation of a multi-line "Notes:" entry
      result.notes += `\n${line}`
      continue
    }
    inNotes = false
    if (line.startsWith("Course Instructor:")) {
      result.courseInstructor = line.replace("Course Instructor:", "").trim()
      if (result.courseInstructor === "N/A") result.courseInstructor = ""
    } else if (line.startsWith("Purpose:")) {
      const purposeStr = line.replace("Purpose:", "").trim()
      result.purposes = purposeStr.split(",").map(p => p.trim()).filter(Boolean)
    } else if (line.startsWith("Course Focus:")) {
      result.courseFocus = line.replace("Course Focus:", "").trim()
    } else if (line.startsWith("Course Correction:")) {
      result.courseCorrect = line.replace("Course Correction:", "").trim()
    } else if (line.startsWith("Classmates:")) {
      result.classmates = line.replace("Classmates:", "").trim()
    } else if (line.startsWith("Notes:")) {
      result.notes = line.replace("Notes:", "").trim()
      inNotes = true
    } else if (line.startsWith("Attachment:")) {
      const path = line.replace("Attachment:", "").trim()
      if (path) result.attachments.push(path)
    } else if (line.trim()) {
      // Free-form notes (e.g. imported appointments) that don't follow the form layout
      extraLines.push(line)
    }
  }

  if (extraLines.length > 0) {
    result.notes = [extraLines.join("\n"), result.notes].filter(Boolean).join("\n")
  }
  result.notes = result.notes.trim()

  return result
}

export function AppointmentDetailDialog({
  open,
  onOpenChange,
  appointment,
  tutorName,
  date,
  onUpdate,
}: AppointmentDetailDialogProps) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showCancelConfirm, setShowCancelConfirm] = useState(false)
  const [isEditing, setIsEditing] = useState(false)

  // Form fields for edit mode
  const [studentName, setStudentName] = useState("")
  const [studentEmail, setStudentEmail] = useState("")
  const [endTime, setEndTime] = useState("")
  const [startTime, setStartTime] = useState("")
  const [meetingType, setMeetingType] = useState<"face-to-face" | "online">("face-to-face")
  const [courseInstructor, setCourseInstructor] = useState("")
  const [academicIntegrity, setAcademicIntegrity] = useState(false)
  const [confidentiality, setConfidentiality] = useState(false)
  const [purposes, setPurposes] = useState({
    orientation: false,
    homework: false,
    study: false,
    lecture: false,
    prepare: false,
    other: false,
  })
  const [classmates, setClassmates] = useState("")
  const [courseCorrect, setCourseCorrect] = useState("")
  const [courseFocus, setCourseFocus] = useState("")
  const [notes, setNotes] = useState("")
  const [focusOptions, setFocusOptions] = useState<FocusOption[]>([])
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [showRepeatDialog, setShowRepeatDialog] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  // Parsed data for view mode
  const [parsedData, setParsedData] = useState<ParsedNotes | null>(null)

  // Fetch focus options when dialog opens
  useEffect(() => {
    if (open) {
      fetch("/api/scheduling/focus-options")
        .then((res) => res.ok ? res.json() : { options: [] })
        .then((data) => setFocusOptions(data.options ?? []))
        .catch(() => setFocusOptions([]))
    }
  }, [open])

  // Parse appointment data
  useEffect(() => {
    if (appointment && open) {
      const parsed = parseNotesField(appointment.notes || "")
      setParsedData(parsed)

      // Set form fields for edit mode
      setStudentName(appointment.student_name || "")
      setStudentEmail(appointment.student_email || "")
      setStartTime(appointment.start_time.slice(0, 5))
      setEndTime(appointment.end_time.slice(0, 5))
      setMeetingType(appointment.is_online ? "online" : "face-to-face")
      setCourseInstructor(parsed.courseInstructor)
      setCourseFocus(parsed.courseFocus)
      setCourseCorrect(parsed.courseCorrect)
      setClassmates(parsed.classmates)
      setNotes(parsed.notes)

      // Set purpose checkboxes
      const purposeLower = parsed.purposes.map(p => p.toLowerCase())
      setPurposes({
        orientation: purposeLower.includes("orientation"),
        homework: purposeLower.includes("homework"),
        study: purposeLower.includes("study"),
        lecture: purposeLower.includes("lecture"),
        prepare: purposeLower.includes("prepare"),
        other: purposeLower.includes("other"),
      })

      setAcademicIntegrity(true)
      setConfidentiality(true)
      setIsEditing(false)
      setError(null)
      setShowCancelConfirm(false)
      setSelectedFile(null)
      setUploadError(null)
      setNotice(null)
    }
  }, [appointment, open])

  if (!appointment) {
    return null
  }

  const displayTutorName = appointment.tutor_name || tutorName
  const isAppointmentCancelled = appointment.status.toLowerCase() === "cancelled"
  const isAppointmentNoShow = appointment.status.toLowerCase() === "no_show" || appointment.status.toLowerCase() === "missed"

  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr + "T00:00:00")
      return d.toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric"
      })
    } catch {
      return dateStr
    }
  }

  const formatTime = (time: string) => {
    const [hours, minutes] = time.split(":").map(Number)
    const period = hours >= 12 ? "pm" : "am"
    const displayHours = hours > 12 ? hours - 12 : hours === 0 ? 12 : hours
    return `${displayHours}:${String(minutes || 0).padStart(2, "0")} ${period}`
  }

  /** Upload the selected file (if any) and return its storage path */
  const uploadSelectedFile = async (): Promise<string | undefined> => {
    if (!selectedFile) return undefined
    const fd = new FormData()
    fd.append("file", selectedFile)
    const uploadRes = await fetch("/api/scheduling/appointments/upload", {
      method: "POST",
      body: fd,
    })
    const uploadData = await uploadRes.json().catch(() => ({}))
    if (!uploadRes.ok) {
      throw new Error(uploadData.error || "Failed to upload file")
    }
    return uploadData.path as string
  }

  /** Rebuild the notes field in the same layout the booking form writes */
  const buildNotes = (fields: {
    courseInstructor: string
    purposesList: string
    courseFocus: string
    courseCorrect: string
    classmates: string
    notes: string
    attachments: string[]
  }) => [
    `Course Instructor: ${fields.courseInstructor || "N/A"}`,
    `Purpose: ${fields.purposesList || "N/A"}`,
    fields.courseFocus ? `Course Focus: ${fields.courseFocus}` : "",
    fields.courseCorrect ? `Course Correction: ${fields.courseCorrect}` : "",
    fields.classmates ? `Classmates: ${fields.classmates}` : "",
    fields.notes ? `Notes: ${fields.notes}` : "",
    ...fields.attachments.map((a) => `Attachment: ${a}`),
  ].filter(Boolean).join("\n").slice(0, 2000)

  const handleSave = async () => {
    if (loading) return
    setLoading(true)
    setError(null)

    try {
      // Upload file first (if one was selected)
      const attachmentPath = await uploadSelectedFile()

      const purposesList = Object.entries(purposes)
        .filter(([, checked]) => checked)
        .map(([key]) => key)
        .join(", ")

      const combinedNotes = buildNotes({
        courseInstructor,
        purposesList,
        courseFocus,
        courseCorrect,
        classmates,
        notes,
        attachments: [...(parsedData?.attachments ?? []), ...(attachmentPath ? [attachmentPath] : [])],
      })

      const response = await fetch("/api/scheduling/appointments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appointment_id: appointment.appointment_id,
          student_name: studentName,
          student_email: studentEmail || null,
          start_time: startTime,
          end_time: endTime,
          is_online: meetingType === "online",
          notes: combinedNotes || null,
        }),
      })

      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || "Failed to update appointment")
      }

      onUpdate?.()
      onOpenChange(false)
    } catch (err: any) {
      setError(err.message || "Failed to save changes")
    } finally {
      setLoading(false)
    }
  }

  /** View mode "Attach Files": upload and append the file to the appointment's notes */
  const handleAttachOnly = async () => {
    if (loading || !selectedFile) return
    setLoading(true)
    setError(null)
    try {
      const attachmentPath = await uploadSelectedFile()
      const base = appointment.notes ? appointment.notes.trim() : ""
      const combined = [base, attachmentPath ? `Attachment: ${attachmentPath}` : ""].filter(Boolean).join("\n")
      if (combined.length > 2000) {
        throw new Error("Notes are too long to add another attachment")
      }
      const response = await fetch("/api/scheduling/appointments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appointment_id: appointment.appointment_id, notes: combined }),
      })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || "Failed to attach file")
      }
      setSelectedFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ""
      onUpdate?.()
      onOpenChange(false)
    } catch (err: any) {
      setError(err.message || "Failed to attach file")
    } finally {
      setLoading(false)
    }
  }

  /** Create a repeating series copying this appointment (staff only; the API re-checks) */
  const handleRepeat = async (pattern: RecurrencePattern, endDate: string, seriesStart: string) => {
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      const response = await fetch("/api/scheduling/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tutor_id: appointment.tutor_id,
          tutor_name: displayTutorName,
          student_name: appointment.student_name,
          student_email: appointment.student_email || undefined,
          course_name: appointment.course_name || undefined,
          course_code: appointment.course_code || undefined,
          appointment_date: seriesStart,
          start_time: appointment.start_time.slice(0, 5),
          end_time: appointment.end_time.slice(0, 5),
          status: "scheduled",
          is_online: !!appointment.is_online,
          notes: appointment.notes || undefined,
          recurrence_pattern: JSON.stringify(pattern),
          recurrence_end_date: endDate,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(data.error || "Failed to create repeating appointments")
      }
      setNotice(`Created ${data.count ?? ""} repeating appointment${data.count === 1 ? "" : "s"}.`)
      onUpdate?.()
    } catch (err: any) {
      setError(err.message || "Failed to create repeating appointments")
    } finally {
      setLoading(false)
    }
  }

  /** Download an .ics file for this appointment */
  const handleAddToCalendar = () => {
    const stamp = (d: string, t: string) => `${d.replace(/-/g, "")}T${t.replace(/:/g, "").slice(0, 4)}00`
    const icsEscape = (v: string) => v.replace(/\\/g, "\\\\").replace(/[,;]/g, (m) => `\\${m}`).replace(/\n/g, "\\n")
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Gannon STEM Center//Scheduling//EN",
      "BEGIN:VEVENT",
      `UID:${appointment.appointment_id}@stem-center`,
      `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").split(".")[0]}Z`,
      `DTSTART:${stamp(date, startTime)}`,
      `DTEND:${stamp(date, endTime)}`,
      `SUMMARY:${icsEscape(`STEM Center tutoring with ${displayTutorName}`)}`,
      `LOCATION:${appointment.is_online ? "Online" : "STEM Center"}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n")
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }))
    const link = document.createElement("a")
    link.href = url
    link.download = `appointment-${date}.ics`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  const handleStatusUpdate = async (newStatus: string) => {
    if (loading) return
    setLoading(true)
    setError(null)

    try {
      const response = await fetch("/api/scheduling/appointments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appointment_id: appointment.appointment_id,
          status: newStatus,
        }),
      })

      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || "Failed to update status")
      }

      onUpdate?.()
      onOpenChange(false)
    } catch (err: any) {
      setError(err.message || "Failed to update status")
    } finally {
      setLoading(false)
      setShowCancelConfirm(false)
    }
  }

  const handleCancelAppointment = () => {
    handleStatusUpdate("cancelled")
  }

  const handleMarkNoShow = () => {
    handleStatusUpdate("no_show")
  }

  const handleEmailClient = () => {
    if (appointment.student_email) {
      const subject = encodeURIComponent(`Regarding your appointment on ${formatDate(date)}`)
      const body = encodeURIComponent(`Dear ${appointment.student_name},\n\nRegarding your appointment scheduled for ${formatDate(date)} at ${formatTime(appointment.start_time)}.\n\n`)
      window.open(`mailto:${appointment.student_email}?subject=${subject}&body=${body}`, "_blank")
    }
  }

  const handlePrint = () => {
    const printWindow = window.open('', '_blank')
    if (!printWindow) return

    const purposesList = escapeHtml(parsedData?.purposes?.join("; ") || "N/A")
    
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Appointment - ${escapeHtml(appointment.student_name)}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 20px; max-width: 800px; margin: 0 auto; }
            .header { background: #fbf4f5; border: 1px solid #ebc9cf; border-radius: 8px; padding: 16px; margin-bottom: 20px; }
            .header h1 { color: #4a1d28; margin: 0 0 8px 0; font-size: 18px; }
            .header p { color: #5c2230; margin: 4px 0; }
            .title { color: #722a39; font-size: 20px; margin: 20px 0 16px 0; }
            .field { margin-bottom: 16px; }
            .field-label { font-weight: 600; color: #1f2937; margin-bottom: 4px; }
            .field-value { color: #4b5563; }
            .status-cancelled { background: #fef2f2; border: 1px solid #fecaca; padding: 12px; border-radius: 4px; color: #dc2626; }
            .status-noshow { background: #fef2f2; border: 1px solid #fecaca; padding: 12px; border-radius: 4px; color: #b91c1c; }
            @media print { body { print-color-adjust: exact; -webkit-print-color-adjust: exact; } }
          </style>
        </head>
        <body>
          <h2 style="color: #1f2937; margin-bottom: 4px;">Existing Appointment</h2>
          <p style="color: #6b7280; font-size: 14px;">Printed on ${new Date().toLocaleString()}</p>
          
          <div class="header">
            <h1>${escapeHtml(appointment.student_name)}</h1>
            <p><strong>${formatDate(date)}</strong> | ${formatTime(startTime)} to ${formatTime(endTime)}</p>
            <p>${escapeHtml(displayTutorName)} | STEM Center</p>
          </div>

          ${isAppointmentCancelled ? '<div class="status-cancelled"><strong>This appointment has been cancelled.</strong></div>' : ''}
          ${isAppointmentNoShow ? '<div class="status-noshow"><strong>This appointment was marked as No-Show.</strong></div>' : ''}

          <h3 class="title">Appointment Details</h3>

          ${parsedData?.courseInstructor ? `
            <div class="field">
              <p class="field-label">Course instructor</p>
              <p class="field-value">${escapeHtml(parsedData.courseInstructor)}</p>
            </div>
          ` : ''}

          <div class="field">
            <p class="field-label">Academic Integrity</p>
            <p class="field-value">I affirm that I am not attempting to directly or indirectly get help with an online exam (or similar assessment) after it has been opened and its content is visible to me or others.</p>
          </div>

          <div class="field">
            <p class="field-label">Confidentiality</p>
            <p class="field-value">I understand that the academic material I go over with the tutor may be shared with my course instructor in order to help maintain academic integrity. Appointments cannot be strictly confidential at this time.</p>
          </div>

          ${parsedData?.purposes && parsedData.purposes.length > 0 ? `
            <div class="field">
              <p class="field-label">Purpose(s) of appointment</p>
              <p class="field-value">${purposesList}</p>
            </div>
          ` : ''}

          ${parsedData?.notes ? `
            <div class="field">
              <p class="field-label">Brief notes/comments</p>
              <p class="field-value" style="white-space: pre-wrap">${escapeHtml(parsedData.notes)}</p>
            </div>
          ` : ''}

          ${parsedData?.courseCorrect ? `
            <div class="field">
              <p class="field-label">Is the course listing correct?</p>
              <p class="field-value">${escapeHtml(parsedData.courseCorrect)}</p>
            </div>
          ` : ''}

          ${parsedData?.courseFocus ? `
            <div class="field">
              <p class="field-label">Course or Focus</p>
              <p class="field-value">${escapeHtml(parsedData.courseFocus)}</p>
            </div>
          ` : ''}

          ${parsedData?.classmates ? `
            <div class="field">
              <p class="field-label">Classmates</p>
              <p class="field-value">${escapeHtml(parsedData.classmates)}</p>
            </div>
          ` : ''}
        </body>
      </html>
    `)
    printWindow.document.close()
    printWindow.focus()
    setTimeout(() => {
      printWindow.print()
      printWindow.close()
    }, 250)
  }

  const handleCancelEdit = () => {
    if (parsedData) {
      setCourseInstructor(parsedData.courseInstructor)
      setCourseFocus(parsedData.courseFocus)
      setCourseCorrect(parsedData.courseCorrect)
      setClassmates(parsedData.classmates)
      setNotes(parsedData.notes)
      const purposeLower = parsedData.purposes.map(p => p.toLowerCase())
      setPurposes({
        orientation: purposeLower.includes("orientation"),
        homework: purposeLower.includes("homework"),
        study: purposeLower.includes("study"),
        lecture: purposeLower.includes("lecture"),
        prepare: purposeLower.includes("prepare"),
        other: purposeLower.includes("other"),
      })
    }
    setStudentName(appointment.student_name || "")
    setStudentEmail(appointment.student_email || "")
    setStartTime(appointment.start_time.slice(0, 5))
    setEndTime(appointment.end_time.slice(0, 5))
    setMeetingType(appointment.is_online ? "online" : "face-to-face")
    setIsEditing(false)
    setError(null)
  }

  // A repeat series starts the day after this appointment (or today, if that's already past)
  const repeatStartDate = (() => {
    const d = new Date(date + "T00:00:00")
    d.setDate(d.getDate() + 1)
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    return toDateString(d < today ? today : d)
  })()

  // What this user may do (defaults to allowed when the API doesn't say)
  const canEdit = appointment.can_edit !== false
  const canUseStaffTools = canEdit && appointment.can_use_staff_tools !== false

  // VIEW MODE
  if (!isEditing) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto" data-print-content>
          <DialogHeader>
            <div className="flex items-center justify-between">
              <DialogTitle className="text-2xl">Existing Appointment</DialogTitle>
              {!isAppointmentCancelled && canUseStaffTools && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="default" size="sm" disabled={loading}>
                      Appointment Tools
                      <ChevronDown className="ml-1 h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {!isAppointmentNoShow ? (
                      <DropdownMenuItem onClick={handleMarkNoShow} disabled={loading}>
                        <AlertCircle className="mr-2 h-4 w-4" />
                        Mark as a No-Show
                      </DropdownMenuItem>
                    ) : (
                      <DropdownMenuItem
                        onClick={() => handleStatusUpdate("booked")}
                        disabled={loading}
                      >
                        <RotateCcw className="mr-2 h-4 w-4" />
                        Restore Appointment
                      </DropdownMenuItem>
                    )}
                    {appointment.student_email && (
                      <DropdownMenuItem onClick={handleEmailClient}>
                        <Send className="mr-2 h-4 w-4" />
                        Email Client
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onClick={() => setShowRepeatDialog(true)} disabled={loading}>
                      <Repeat className="mr-2 h-4 w-4" />
                      Repeat Appointment
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Client Report Forms
                    </DropdownMenuLabel>
                    <DropdownMenuItem onClick={() => router.push(`/reports/new?appointment_id=${encodeURIComponent(appointment.appointment_id)}`)}>
                      <FilePlus className="mr-2 h-4 w-4" />
                      Add New Report
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => router.push("/reports")}>
                      <FileText className="mr-2 h-4 w-4" />
                      View Existing Reports
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem 
                      onClick={() => setShowCancelConfirm(true)}
                      className="text-destructive focus:text-destructive"
                    >
                      <XCircle className="mr-2 h-4 w-4" />
                      Cancel Appointment
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </DialogHeader>

          {error && (
            <div className="p-4 bg-destructive/10 border border-destructive/30 rounded-md">
              <p className="text-sm text-destructive">{error}</p>
            </div>
          )}

          {notice && (
            <div className="p-3 bg-brand-50 border border-brand-200 rounded-md">
              <p className="text-sm text-brand-800">{notice}</p>
            </div>
          )}

          {showCancelConfirm && (
            <div className="bg-destructive/10 border border-destructive/20 p-4 rounded-md space-y-3">
              <p className="text-sm font-medium text-destructive">
                Are you sure you want to cancel this appointment?
              </p>
              <div className="flex gap-2">
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={handleCancelAppointment}
                  disabled={loading}
                >
                  {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Yes, Cancel Appointment
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowCancelConfirm(false)}
                  disabled={loading}
                >
                  No, Keep It
                </Button>
              </div>
            </div>
          )}

          {/* Header banner */}
          <div className="bg-brand-50 border border-brand-200 rounded-lg p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-lg font-bold text-brand-900">{appointment.student_name}</p>
                <p className="text-brand-800">
                  <span className="font-semibold">{formatDate(date)}</span> | {formatTime(startTime)} to {formatTime(endTime)}
                </p>
                <p className="text-brand-700">{displayTutorName} | STEM Center</p>
              </div>
              <Button variant="outline" size="sm" onClick={handleAddToCalendar} disabled={isAppointmentCancelled}>
                <Calendar className="mr-1 h-4 w-4" />
                Add to Calendar (.ics)
              </Button>
            </div>
          </div>

          {/* Appointment Details - Read Only */}
          <div className="space-y-4">
            <h3 className="text-xl font-semibold text-primary">Appointment Details</h3>

            {parsedData?.courseInstructor && (
              <div>
                <p className="font-semibold text-foreground">Course instructor</p>
                <p className="text-muted-foreground">{parsedData.courseInstructor}</p>
              </div>
            )}

            <div>
              <p className="font-semibold text-foreground">Academic Integrity</p>
              <p className="text-muted-foreground text-sm">
                I affirm that I am not attempting to directly or indirectly get help with an online exam (or similar assessment) after it has been opened and its content is visible to me or others.
              </p>
            </div>

            <div>
              <p className="font-semibold text-foreground">Confidentiality</p>
              <p className="text-muted-foreground text-sm">
                I understand that the academic material I go over with the tutor may be shared with my course instructor in order to help maintain academic integrity. Appointments cannot be strictly confidential at this time.
              </p>
            </div>

            {parsedData?.purposes && parsedData.purposes.length > 0 && (
              <div>
                <p className="font-semibold text-foreground">Purpose(s) of appointment</p>
                <p className="text-muted-foreground">{parsedData.purposes.join("; ")}</p>
              </div>
            )}

            {parsedData?.notes && (
              <div>
                <p className="font-semibold text-foreground">Brief notes/comments, such as the topic(s) you would like to work on or anything else you would like us to know about your appointment</p>
                <p className="text-muted-foreground whitespace-pre-wrap">{parsedData.notes}</p>
              </div>
            )}

            {parsedData?.courseCorrect && (
              <div>
                <p className="font-semibold text-foreground">Is the course listed below EXACTLY the course you want to get help with?</p>
                <p className="text-muted-foreground">{parsedData.courseCorrect}</p>
              </div>
            )}

            {parsedData?.courseFocus && (
              <div>
                <p className="font-semibold text-foreground">Course or Focus:</p>
                <p className="text-muted-foreground">{parsedData.courseFocus}</p>
              </div>
            )}

            {parsedData?.classmates && (
              <div>
                <p className="font-semibold text-foreground">Classmates</p>
                <p className="text-muted-foreground">{parsedData.classmates}</p>
              </div>
            )}

            {appointment.is_online !== null && (
              <div>
                <p className="font-semibold text-foreground">Meeting Type</p>
                <p className="text-muted-foreground">{appointment.is_online ? "Online" : "Face-to-Face"}</p>
              </div>
            )}

            {isAppointmentCancelled && (
              <div className="bg-stone-100 border border-stone-200 rounded p-3">
                <p className="text-stone-600 font-semibold">This appointment has been cancelled.</p>
              </div>
            )}

            {isAppointmentNoShow && (
              <div className="bg-destructive/10 border border-destructive/30 rounded p-3">
                <p className="text-destructive font-semibold">This appointment was marked as No-Show.</p>
              </div>
            )}

            {/* File Attachment Section */}
            {!isAppointmentCancelled && (
              <div className="border rounded-lg p-4">
                <h4 className="font-semibold text-foreground mb-2">Attached Files</h4>
                {(parsedData?.attachments.length ?? 0) > 0 && (
                  <ul className="mb-2 space-y-1">
                    {parsedData!.attachments.map((a) => (
                      <li key={a} className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Paperclip className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{a.split("/").pop()?.replace(/^\d+-/, "")}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {selectedFile ? (
                  <div className="flex items-center gap-2 p-2 border rounded bg-brand-50">
                    <Paperclip className="h-4 w-4 text-primary shrink-0" />
                    <span className="text-sm truncate flex-1">{selectedFile.name}</span>
                    <span className="text-xs text-muted-foreground shrink-0">
                      {(selectedFile.size / 1024).toFixed(0)} KB
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFile(null)
                        setUploadError(null)
                        if (fileInputRef.current) fileInputRef.current.value = ""
                      }}
                      className="text-muted-foreground hover:text-destructive"
                      aria-label="Remove file"
                    >
                      <X className="h-4 w-4" />
                    </button>
                    <Button size="sm" onClick={handleAttachOnly} disabled={loading}>
                      {loading && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                      Save attachment
                    </Button>
                  </div>
                ) : (parsedData?.attachments.length ?? 0) === 0 ? (
                  <p className="text-sm text-muted-foreground">No files attached.</p>
                ) : null}
                {uploadError && (
                  <p className="text-sm text-destructive mt-1">{uploadError}</p>
                )}
              </div>
            )}
          </div>

          {/* Hidden file input */}
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.jpg,.jpeg,.png,.gif,.webp"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null
              setUploadError(null)
              if (f && f.size > 10 * 1024 * 1024) {
                setUploadError("File too large. Maximum size is 10 MB.")
                e.target.value = ""
                return
              }
              setSelectedFile(f)
            }}
          />

          {/* Bottom Buttons */}
          <DialogFooter className="flex flex-wrap gap-2 justify-center sm:justify-end">
            {canUseStaffTools && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => router.push(`/reports/new?appointment_id=${encodeURIComponent(appointment.appointment_id)}`)}
                  disabled={isAppointmentCancelled}
                >
                  <FileEdit className="mr-1 h-4 w-4" />
                  Create Report
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isAppointmentCancelled || loading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Paperclip className="mr-1 h-4 w-4" />
                  Attach Files
                </Button>
                <Button
                  size="sm"
                  onClick={() => setIsEditing(true)}
                  disabled={isAppointmentCancelled || loading}
                >
                  Edit Appointment
                </Button>
              </>
            )}
            {canEdit && (
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setShowCancelConfirm(true)}
                disabled={isAppointmentCancelled || loading}
              >
                Cancel Appointment
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={handlePrint}
            >
              <Printer className="mr-1 h-4 w-4" />
              Print
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>

        {canUseStaffTools && (
          <RecurringAppointmentDialog
            open={showRepeatDialog}
            onOpenChange={setShowRepeatDialog}
            startDate={repeatStartDate}
            onApply={(pattern, endDate) => handleRepeat(pattern, endDate, repeatStartDate)}
          />
        )}
      </Dialog>
    )
  }

  // EDIT MODE - Full booking form layout
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto" data-print-content>
        <DialogHeader>
          <DialogTitle className="text-2xl text-primary">Edit Appointment</DialogTitle>
        </DialogHeader>

        {error && (
          <div className="p-4 bg-destructive/10 border border-destructive/30 rounded-md">
            <p className="text-sm text-destructive">{error}</p>
          </div>
        )}

        <div className="space-y-6">
          {/* Client Section */}
          <div className="border rounded-lg p-4">
            <div className="flex items-center gap-2 mb-3">
              <Label className="text-base font-semibold">Client</Label>
            </div>
            <div className="space-y-2">
              <Input
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="Your Name (name@gannon.edu)"
                required
                className="bg-muted/50"
              />
              <Input
                type="email"
                value={studentEmail}
                onChange={(e) => setStudentEmail(e.target.value)}
                placeholder="your.email@gannon.edu"
                className="bg-muted/50"
              />
            </div>
          </div>

          {/* Date/Time Section */}
          <div className="border rounded-lg p-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <p className="text-lg font-bold">
                  {formatDate(date)} | {formatTime(startTime)} to{" "}
                  <select
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="inline-block border rounded px-2 py-1 ml-1"
                  >
                    {(() => {
                      const [h, m] = startTime.split(":").map(Number)
                      const options: string[] = []
                      for (let i = 1; i <= 4; i++) {
                        const endH = h + i
                        // Last slot ends at 9:00 pm
                        if (endH > 21 || (endH === 21 && (m || 0) > 0)) break
                        options.push(`${String(endH).padStart(2, "0")}:${String(m || 0).padStart(2, "0")}`)
                      }
                      // Keep the saved end time selectable even if it isn't on the hour grid
                      if (endTime && !options.includes(endTime)) options.unshift(endTime)
                      return options.map((t) => (
                        <option key={t} value={t}>
                          {formatTime(t)}
                        </option>
                      ))
                    })()}
                  </select>
                </p>
                <p className="text-sm text-muted-foreground">{displayTutorName} | STEM Center</p>
              </div>
            </div>
            <div className="p-3 bg-brand-50 border border-brand-200 rounded text-sm">
              <p className="font-semibold text-brand-900">Appointment limits: <span className="font-normal">We encourage 1-hour appointments.</span></p>
            </div>
          </div>

          {/* Meet Online Section */}
          <div className="border rounded-lg p-4">
            <h3 className="text-xl font-semibold text-primary mb-3">Meet Online?</h3>
            <div className="space-y-2">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="meetingType"
                  checked={meetingType === "face-to-face"}
                  onChange={() => setMeetingType("face-to-face")}
                  className="mt-1"
                />
                <span>No. Schedule <strong>Face-to-Face</strong> appointment.</span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="meetingType"
                  checked={meetingType === "online"}
                  onChange={() => setMeetingType("online")}
                  className="mt-1"
                />
                <div>
                  <span>Yes. Schedule <strong>Online</strong> appointment.</span>
                  <p className="text-sm text-muted-foreground ml-6 mt-1">
                    If you choose an online appointment, log back in to this website approximately five to ten minutes before the start of your appointment. Then, open this appointment and click &quot;Start or Join Online Consultation.&quot;
                  </p>
                </div>
              </label>
            </div>
          </div>

          {/* Appointment Details */}
          <div className="border rounded-lg p-4">
            <h3 className="text-xl font-semibold text-primary mb-2">Appointment Details</h3>
            <p className="text-sm mb-4">
              Questions marked with a <span className="text-destructive">*</span> are required.
            </p>

            <div className="space-y-4">
              {/* Course Instructor */}
              <div>
                <Label htmlFor="instructor">
                  Course instructor <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="instructor"
                  value={courseInstructor}
                  onChange={(e) => setCourseInstructor(e.target.value)}
                  className="mt-1"
                />
              </div>

              {/* Academic Integrity */}
              <div>
                <Label className="font-semibold">
                  Academic Integrity <span className="text-destructive">*</span> <span className="font-normal">(check all that apply)</span>
                </Label>
                <label className="flex items-start gap-2 mt-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={academicIntegrity}
                    onChange={(e) => setAcademicIntegrity(e.target.checked)}
                    className="mt-1"
                  />
                  <span className="text-sm">
                    I affirm that I am not attempting to directly or indirectly get help with an online exam (or similar assessment) after it has been opened and its content is visible to me or others.
                  </span>
                </label>
              </div>

              {/* Confidentiality */}
              <div>
                <Label className="font-semibold">
                  Confidentiality <span className="text-destructive">*</span> <span className="font-normal">(check all that apply)</span>
                </Label>
                <label className="flex items-start gap-2 mt-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confidentiality}
                    onChange={(e) => setConfidentiality(e.target.checked)}
                    className="mt-1"
                  />
                  <span className="text-sm">
                    I understand that the academic material I go over with the tutor may be shared with my course instructor in order to help maintain academic integrity. Appointments cannot be strictly confidential at this time.
                  </span>
                </label>
              </div>

              {/* Purpose */}
              <div>
                <Label className="font-semibold">
                  Purpose(s) of appointment <span className="text-destructive">*</span> <span className="font-normal">(check all that apply)</span>
                </Label>
                <div className="space-y-2 mt-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={purposes.orientation}
                      onChange={(e) => setPurposes({ ...purposes, orientation: e.target.checked })}
                    />
                    <span>Orientation</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={purposes.homework}
                      onChange={(e) => setPurposes({ ...purposes, homework: e.target.checked })}
                    />
                    <span>Complete homework (or other assessment)</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={purposes.study}
                      onChange={(e) => setPurposes({ ...purposes, study: e.target.checked })}
                    />
                    <span>Study for quiz/test/exam/gateway</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={purposes.lecture}
                      onChange={(e) => setPurposes({ ...purposes, lecture: e.target.checked })}
                    />
                    <span>Go over class lecture/notes</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={purposes.prepare}
                      onChange={(e) => setPurposes({ ...purposes, prepare: e.target.checked })}
                    />
                    <span>Prepare for future class lectures</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={purposes.other}
                      onChange={(e) => setPurposes({ ...purposes, other: e.target.checked })}
                    />
                    <span>Other</span>
                  </label>
                </div>
              </div>

              {/* Classmates */}
              <div>
                <Label htmlFor="classmates">
                  Are you bringing any classmates? If so, list full names or their network IDs here.
                </Label>
                <Input
                  id="classmates"
                  value={classmates}
                  onChange={(e) => setClassmates(e.target.value)}
                  className="mt-1"
                />
              </div>

              {/* Course Correct */}
              <div>
                <Label htmlFor="courseCorrect">
                  Is the course listing correct? If not, what should it be?
                </Label>
                <Input
                  id="courseCorrect"
                  value={courseCorrect}
                  onChange={(e) => setCourseCorrect(e.target.value)}
                  placeholder="Leave blank if correct"
                  className="mt-1"
                />
              </div>

              {/* Course Focus */}
              <div>
                <Label htmlFor="courseFocus">
                  What is the main focus or topic of this course?
                </Label>
                <select
                  id="courseFocus"
                  value={courseFocus}
                  onChange={(e) => setCourseFocus(e.target.value)}
                  className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                >
                  <option value="">-- please select --</option>
                  {focusOptions.map((option) => (
                    <option key={option.focus_id} value={option.focus_label}>
                      {option.focus_label}
                    </option>
                  ))}
                </select>
              </div>

              {/* File Attachment */}
              <div>
                <Label className="font-semibold">
                  Attach a file to share with your tutor{" "}
                  <span className="font-normal text-muted-foreground">(optional - PDF, Word, Excel, images, up to 10 MB)</span>
                </Label>
                <div className="mt-2">
                  {selectedFile ? (
                    <div className="flex items-center gap-2 p-2 border rounded bg-brand-50">
                      <Paperclip className="h-4 w-4 text-primary shrink-0" />
                      <span className="text-sm truncate flex-1">{selectedFile.name}</span>
                      <span className="text-xs text-muted-foreground shrink-0">
                        {(selectedFile.size / 1024).toFixed(0)} KB
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedFile(null)
                          setUploadError(null)
                          if (fileInputRef.current) fileInputRef.current.value = ""
                        }}
                        className="text-muted-foreground hover:text-destructive"
                        aria-label="Remove file"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex items-center gap-2 w-fit px-3 py-2 border rounded cursor-pointer hover:bg-muted text-sm">
                      <Paperclip className="h-4 w-4 text-muted-foreground" />
                      <span>Choose file</span>
                      <input
                        ref={fileInputRef}
                        type="file"
                        className="hidden"
                        accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.jpg,.jpeg,.png,.gif,.webp"
                        onChange={(e) => {
                          const f = e.target.files?.[0] ?? null
                          setUploadError(null)
                          if (f && f.size > 10 * 1024 * 1024) {
                            setUploadError("File too large. Maximum size is 10 MB.")
                            e.target.value = ""
                            return
                          }
                          setSelectedFile(f)
                        }}
                      />
                    </label>
                  )}
                  {uploadError && (
                    <p className="text-sm text-destructive mt-1">{uploadError}</p>
                  )}
                </div>
              </div>

              {/* Notes */}
              <div>
                <Label htmlFor="notes">
                  Brief notes/comments, such as the topic(s) you would like to work on or anything else you would like us to know about your appointment <span className="text-destructive">*</span>
                </Label>
                <textarea
                  id="notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full min-h-[100px] mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
                  maxLength={1000}
                />
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleCancelEdit}
            disabled={loading}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleSave}
            disabled={loading || !studentName.trim()}
          >
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Saving Changes...
              </>
            ) : (
              "Save Changes"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
