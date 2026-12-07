"use client"

import { useState, useEffect, useRef } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Loader2, Paperclip, X, Repeat } from "lucide-react"
import { User, RecurrencePattern } from "@/types"
import { RecurringAppointmentDialog } from "@/components/recurring-appointment-dialog"
import { hasPermission, isStudent } from "@/lib/roles"

interface FocusOption {
  focus_id: string
  course_code: string | null
  focus_label: string
}

interface AppointmentBookingDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  tutorId: string
  tutorName: string
  date: string
  startTime: string
  onSuccess?: () => void
}

export function AppointmentBookingDialog({
  open,
  onOpenChange,
  tutorId,
  tutorName,
  date,
  startTime,
  onSuccess,
}: AppointmentBookingDialogProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Form fields
  const [studentName, setStudentName] = useState("")
  const [studentEmail, setStudentEmail] = useState("")
  const [endTime, setEndTime] = useState("")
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
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [notes, setNotes] = useState("")
  const [courseCorrect, setCourseCorrect] = useState("")
  const [courseFocus, setCourseFocus] = useState("")
  const [focusOptions, setFocusOptions] = useState<FocusOption[]>([])

  // Administrative options
  const [isWalkIn, setIsWalkIn] = useState(false)
  const [isNoShow, setIsNoShow] = useState(false)
  const [isPlaceholder, setIsPlaceholder] = useState(false)
  const [notifyClient, setNotifyClient] = useState(false)

  // User role for access control
  const [currentUser, setCurrentUser] = useState<User | null>(null)
  const [userLoaded, setUserLoaded] = useState(false)

  // Recurring appointments
  const [showRecurringDialog, setShowRecurringDialog] = useState(false)
  const [recurrencePattern, setRecurrencePattern] = useState<RecurrencePattern | null>(null)
  const [recurrenceEndDate, setRecurrenceEndDate] = useState<string | null>(null)

  // Fetch focus options when dialog opens
  useEffect(() => {
    if (open) {
      fetch("/api/scheduling/focus-options")
        .then((res) => res.ok ? res.json() : { options: [] })
        .then((data) => setFocusOptions(data.options ?? []))
        .catch(() => setFocusOptions([]))
    }
  }, [open])

  // Fetch current user for role-based access control
  useEffect(() => {
    if (!open) return
    let cancelled = false
    setUserLoaded(false)
    fetch("/api/user-info")
      .then((res) => res.ok ? res.json() : null)
      .then((data) => {
        if (cancelled) return
        setCurrentUser(data)
        // Students always book for themselves
        if (data && isStudent(data.role)) {
          setStudentName(data.full_name || data.email)
          setStudentEmail(data.email)
        }
      })
      .catch(() => {
        if (!cancelled) setCurrentUser(null)
      })
      .finally(() => {
        if (!cancelled) setUserLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [open])

  // Unknown role (still loading or failed) is treated as a student: no staff options
  const bookingAsStudent = !currentUser || isStudent(currentUser.role)

  // Each time the dialog opens for a slot: clear old errors/repeat options and
  // default the end time to 1 hour after the start
  useEffect(() => {
    if (!open) return
    setError(null)
    setUploadError(null)
    setRecurrencePattern(null)
    setRecurrenceEndDate(null)
    if (startTime) {
      const [hours, minutes] = startTime.split(":").map(Number)
      const endHours = Math.min(hours + 1, 21)
      const endMinutes = hours + 1 > 21 ? 0 : minutes || 0
      setEndTime(`${String(endHours).padStart(2, "0")}:${String(endMinutes).padStart(2, "0")}`)
    }
  }, [open, startTime, date, tutorId])

  // End-time choices: whole hours after the start, up to 4 hours, last slot ends 9:00 pm
  const endTimeOptions = (() => {
    const [h, m] = startTime.split(":").map(Number)
    const options: string[] = []
    for (let i = 1; i <= 4; i++) {
      const endH = h + i
      if (endH > 21 || (endH === 21 && (m || 0) > 0)) break
      options.push(`${String(endH).padStart(2, "0")}:${String(m || 0).padStart(2, "0")}`)
    }
    return options
  })()

  const handleApplyRecurrence = (pattern: RecurrencePattern, endDate: string) => {
    setRecurrencePattern(pattern)
    setRecurrenceEndDate(endDate)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    setError(null)

    if (!userLoaded) {
      setError("Still loading your account details. Please try again in a moment.")
      return
    }
    if (!studentName.trim()) {
      setError("Client name is required")
      return
    }

    // Validate required fields
    if (!academicIntegrity) {
      setError("You must affirm the Academic Integrity statement")
      return
    }
    if (!confidentiality) {
      setError("You must accept the Confidentiality statement")
      return
    }
    if (!Object.values(purposes).some((v) => v)) {
      setError("Please select at least one purpose for the appointment")
      return
    }
    // The course/topic is what analytics and reports use; only staff placeholders may skip it
    if (!courseFocus && !(isPlaceholder && !bookingAsStudent)) {
      setError("Please choose the course or topic for this appointment")
      return
    }

    // Validate that the appointment is not in the past
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const appointmentDate = new Date(date + "T00:00:00")

    if (appointmentDate < today) {
      setError("Cannot book appointments for past dates. Please select a future date.")
      return
    }

    // If booking for today, check if the time is in the past
    if (appointmentDate.getTime() === today.getTime()) {
      const now = new Date()
      const [startHours, startMinutes] = startTime.split(":").map(Number)
      const appointmentDateTime = new Date()
      appointmentDateTime.setHours(startHours, startMinutes || 0, 0, 0)

      if (appointmentDateTime < now) {
        setError("Cannot book appointments for past times. Please select a future time slot.")
        return
      }
    }

    setLoading(true)
    setUploadError(null)

    try {
      // Upload file first (if one was selected)
      let attachmentPath: string | undefined
      if (selectedFile) {
        const fd = new FormData()
        fd.append("file", selectedFile)
        const uploadRes = await fetch("/api/scheduling/appointments/upload", {
          method: "POST",
          body: fd,
        })
        const uploadData = await uploadRes.json().catch(() => ({}))
        if (!uploadRes.ok) {
          throw new Error(uploadData.error || "File upload failed")
        }
        attachmentPath = uploadData.path
      }

      // Build notes with all the details
      const purposesList = Object.entries(purposes)
        .filter(([, checked]) => checked)
        .map(([key]) => key)
        .join(", ")

      const detailedNotes = [
        `Course Instructor: ${courseInstructor || "N/A"}`,
        `Purpose: ${purposesList}`,
        courseFocus ? `Course Focus: ${courseFocus}` : "",
        courseCorrect ? `Course Correction: ${courseCorrect}` : "",
        classmates ? `Classmates: ${classmates}` : "",
        notes ? `Notes: ${notes}` : "",
      ].filter(Boolean).join("\n").slice(0, 2000)

      const response = await fetch("/api/scheduling/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tutor_id: tutorId,
          tutor_name: tutorName,
          student_name: studentName.trim(),
          student_email: studentEmail.trim() || undefined,
          appointment_date: date,
          start_time: startTime,
          end_time: endTime,
          status: "scheduled",
          is_online: meetingType === "online",
          is_walk_in: !bookingAsStudent && isWalkIn,
          is_placeholder: !bookingAsStudent && isPlaceholder,
          is_no_show: !bookingAsStudent && isNoShow,
          notify_client: !bookingAsStudent && notifyClient,
          notes: detailedNotes,
          focus: courseFocus || undefined,
          course_instructor: courseInstructor.trim() || undefined,
          attachment_path: attachmentPath,
          recurrence_pattern: !bookingAsStudent && recurrencePattern ? JSON.stringify(recurrencePattern) : undefined,
          recurrence_end_date: !bookingAsStudent && recurrencePattern ? recurrenceEndDate || undefined : undefined,
        }),
      })

      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        if (response.status === 409) {
          // Someone else took the slot: refresh the grid so it shows as booked
          onSuccess?.()
        }
        throw new Error(data.error || "Failed to create appointment")
      }

      // Success - reset form and close
      setStudentName("")
      setStudentEmail("")
      setCourseInstructor("")
      setAcademicIntegrity(false)
      setConfidentiality(false)
      setPurposes({
        orientation: false,
        homework: false,
        study: false,
        lecture: false,
        prepare: false,
        other: false,
      })
      setClassmates("")
      setNotes("")
      setMeetingType("face-to-face")
      setCourseCorrect("")
      setCourseFocus("")
      setSelectedFile(null)
      setUploadError(null)
      setIsWalkIn(false)
      setIsNoShow(false)
      setIsPlaceholder(false)
      setNotifyClient(false)
      setRecurrencePattern(null)
      setRecurrenceEndDate(null)
      onOpenChange(false)

      if (onSuccess) {
        onSuccess()
      }
    } catch (err: any) {
      setError(err.message || "An error occurred")
    } finally {
      setLoading(false)
    }
  }

  // Format date for display
  const formatDate = (dateStr: string) => {
    try {
      const date = new Date(dateStr + "T00:00:00")
      return date.toLocaleDateString("en-US", {
        weekday: "long",
        month: "short",
        day: "numeric",
        year: "numeric"
      })
    } catch {
      return dateStr
    }
  }

  // Format time for display
  const formatTime = (time: string) => {
    const [hours, minutes] = time.split(":").map(Number)
    const period = hours >= 12 ? "pm" : "am"
    const displayHours = hours > 12 ? hours - 12 : hours === 0 ? 12 : hours
    return `${displayHours}:${String(minutes || 0).padStart(2, "0")} ${period}`
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl text-primary">Create New Appointment</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Client Section */}
          <div className="border rounded-lg p-4">
            <div className="flex items-center gap-2 mb-3">
              <Label className="text-base font-semibold">Client</Label>
              {bookingAsStudent && userLoaded && (
                <span className="text-xs text-muted-foreground">Booked under your account</span>
              )}
            </div>
            <div className="space-y-2">
              <Input
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="Client name"
                required
                readOnly={bookingAsStudent && !!currentUser}
                maxLength={255}
                className="bg-muted/50"
              />
              <Input
                type="email"
                value={studentEmail}
                onChange={(e) => setStudentEmail(e.target.value)}
                placeholder="name@gannon.edu"
                readOnly={bookingAsStudent && !!currentUser}
                maxLength={255}
                className="bg-muted/50"
              />
            </div>
          </div>

          {/* Date/Time Section */}
          <div className="border rounded-lg p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex-1">
                <p className="text-lg font-bold">
                  {formatDate(date)} | {formatTime(startTime)} to{" "}
                  <select
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="inline-block border rounded px-2 py-1 ml-1"
                    required
                  >
                    {endTimeOptions.map((t) => (
                      <option key={t} value={t}>
                        {formatTime(t)}
                      </option>
                    ))}
                  </select>
                </p>
                <p className="text-sm text-muted-foreground">{tutorName} | STEM Center</p>
                {recurrencePattern && recurrenceEndDate && (
                  <p className="text-sm text-brand-800 mt-1 flex items-center gap-2">
                    <Repeat className="h-3.5 w-3.5" />
                    Repeats {recurrencePattern.frequency === "daily"
                      ? "daily"
                      : `weekly on ${(recurrencePattern.daysOfWeek ?? []).map((d) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]).join(", ")}`}{" "}
                    until {formatDate(recurrenceEndDate)}
                    <button
                      type="button"
                      className="text-xs underline text-muted-foreground hover:text-foreground"
                      onClick={() => {
                        setRecurrencePattern(null)
                        setRecurrenceEndDate(null)
                      }}
                    >
                      Remove
                    </button>
                  </p>
                )}
              </div>
              {!bookingAsStudent && (
                <Button
                  type="button"
                  variant="link"
                  onClick={() => setShowRecurringDialog(true)}
                  className="text-primary flex items-center gap-1"
                >
                  <Repeat className="h-4 w-4" />
                  Repeating Options
                </Button>
              )}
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
                  required
                  maxLength={255}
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
                    required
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
                    required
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
                  maxLength={255}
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
                  maxLength={255}
                  className="mt-1"
                />
              </div>

              {/* Course Focus */}
              <div>
                <Label htmlFor="courseFocus">
                  What is the main focus or topic of this course?{" "}
                  {!(isPlaceholder && !bookingAsStudent) && <span className="text-destructive">*</span>}
                </Label>
                <select
                  id="courseFocus"
                  value={courseFocus}
                  onChange={(e) => setCourseFocus(e.target.value)}
                  required={!(isPlaceholder && !bookingAsStudent)}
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

              {/* Notes */}
              <div>
                <Label htmlFor="notes">
                  Brief notes/comments, such as the topic(s) you would like to work on or anything else you would like us to know about your appointment <span className="text-destructive">*</span>
                </Label>
                <textarea
                  id="notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  required
                  className="w-full min-h-[100px] mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
                  maxLength={1000}
                />
              </div>
            </div>
          </div>

          {/* File Attachments Section */}
          <div className="border rounded-lg p-4">
            <h3 className="text-lg font-semibold mb-2">File Attachments</h3>
            <p className="text-sm text-muted-foreground mb-4">
              To attach a file to this appointment, use the option below. <strong>Files must be 10 MB or less and one of: PDF, Word (.doc, .docx), Excel (.xls, .xlsx), plain text, or an image (.jpg, .png, .gif, .webp).</strong> If making a repeating appointment, the file is only attached to the first appointment.
            </p>
            <div>
              <Label className="font-semibold mb-2 block">Files</Label>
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
                <label className="inline-flex items-center gap-2 px-4 py-2 border rounded cursor-pointer hover:bg-muted bg-background">
                  <span className="text-sm font-medium">Choose Files</span>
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
              {!selectedFile && <span className="text-sm text-muted-foreground ml-2">No file chosen</span>}
              {uploadError && (
                <p className="text-sm text-destructive mt-2">{uploadError}</p>
              )}
            </div>
          </div>

          {/* Administrative Options Section (staff only) */}
          {!bookingAsStudent && (
          <div className="border border-dashed border-stone-300 bg-muted/40 rounded-lg p-4">
            <h3 className="text-lg font-semibold mb-3">Administrative Options</h3>
            <div className="grid grid-cols-2 gap-3">
              {/* Walk-In / Drop-In - Available to all staff */}
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isWalkIn}
                  onChange={(e) => setIsWalkIn(e.target.checked)}
                  className="h-4 w-4"
                />
                <span className="text-sm">Walk-In / Drop-In</span>
              </label>

              {/* No-Show / Missed - roles with MARK_NO_SHOW */}
              {hasPermission(currentUser?.role, "MARK_NO_SHOW") && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isNoShow}
                    onChange={(e) => setIsNoShow(e.target.checked)}
                    className="h-4 w-4"
                  />
                  <span className="text-sm">No-Show / Missed</span>
                </label>
              )}

              {/* Placeholder - Available to all staff */}
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPlaceholder}
                  onChange={(e) => setIsPlaceholder(e.target.checked)}
                  className="h-4 w-4"
                />
                <span className="text-sm">Placeholder</span>
              </label>

              {/* Notify Client - Available to all staff */}
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyClient}
                  onChange={(e) => setNotifyClient(e.target.checked)}
                  className="h-4 w-4"
                />
                <span className="text-sm">Notify Client</span>
              </label>
            </div>
          </div>
          )}

          {error && (
            <div className="p-4 bg-destructive/10 border border-destructive/30 rounded-md" role="alert">
              <p className="text-sm text-destructive">{error}</p>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={loading}
            >
              Close
            </Button>
            <Button
              type="submit"
              disabled={loading || !userLoaded}
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Creating Appointment...
                </>
              ) : (
                "Create Appointment"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>

      {/* Recurring Appointment Dialog */}
      <RecurringAppointmentDialog
        open={showRecurringDialog}
        onOpenChange={setShowRecurringDialog}
        startDate={date}
        onApply={handleApplyRecurrence}
      />
    </Dialog>
  )
}
