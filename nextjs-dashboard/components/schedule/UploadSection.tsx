"use client"

import { useState, useRef } from "react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Upload, FileSpreadsheet, X, Loader2 } from "lucide-react"
import { parseScheduleFile, ParseResult } from "@/lib/scheduleParser"
import { PreviewDialog } from "./PreviewDialog"

interface UploadSectionProps {
  onUploadSuccess: (responseData?: any) => void
}

export function UploadSection({ onUploadSuccess }: UploadSectionProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [parsing, setParsing] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [parseResult, setParseResult] = useState<ParseResult | null>(null)
  const [showPreview, setShowPreview] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (parsing || uploading) return
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true)
    } else if (e.type === "dragleave") {
      setDragActive(false)
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)
    if (parsing || uploading) return

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelect(e.dataTransfer.files[0])
    }
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleFileSelect(e.target.files[0])
    }
  }

  const handleFileSelect = async (file: File) => {
    setError(null)
    setParseResult(null)
    setShowPreview(false)
    setSelectedFile(file)

    // Auto-parse the file
    setParsing(true)
    try {
      const result = await parseScheduleFile(file)
      setParseResult(result)

      if (!result.success || result.errors.length > 0) {
        setError(result.errors.join(", "))
      } else if (result.slots.length === 0) {
        setError("No availability slots found in file")
      } else {
        // Show preview dialog
        setShowPreview(true)
      }
    } catch (err: any) {
      setError(err.message || "Failed to parse file")
    } finally {
      setParsing(false)
    }
  }

  const handleConfirmUpload = async () => {
    if (!selectedFile || !parseResult || uploading) return

    setUploading(true)
    setError(null)

    try {
      const formData = new FormData()
      formData.append("file", selectedFile)

      const response = await fetch("/api/schedule/upload", {
        method: "POST",
        body: formData,
      })

      const data = await response.json().catch(() => ({}))

      if (!response.ok) {
        throw new Error(
          response.status === 413
            ? "File is too large"
            : data.error || "Upload failed"
        )
      }

      // Success
      setShowPreview(false)
      setSelectedFile(null)
      setParseResult(null)
      if (fileInputRef.current) {
        fileInputRef.current.value = ""
      }

      // Trigger parent refresh with response data
      onUploadSuccess(data)

    } catch (err: any) {
      setError(err.message || "Failed to upload file")
      setShowPreview(false)
    } finally {
      setUploading(false)
    }
  }

  const handleRemoveFile = () => {
    setSelectedFile(null)
    setParseResult(null)
    setError(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ""
    }
  }

  return (
    <>
      <Card className="p-6">
        <h2 className="text-lg font-semibold text-foreground mb-1">Upload Schedule</h2>
        <p className="text-sm text-muted-foreground mb-4">Import availability from the WCOnline schedule export.</p>

        {/* Drag and Drop Zone */}
        <div
          role={selectedFile ? undefined : "button"}
          tabIndex={selectedFile ? undefined : 0}
          onClick={() => { if (!selectedFile) fileInputRef.current?.click() }}
          onKeyDown={(e) => {
            if (!selectedFile && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault()
              fileInputRef.current?.click()
            }
          }}
          className={`border-2 border-dashed rounded-md p-8 text-center transition-colors ${
            dragActive ? "border-primary bg-brand-50" : "border-border hover:border-stone-400"
          } ${selectedFile ? "" : "cursor-pointer"}`}
          onDragEnter={handleDrag}
          onDragLeave={handleDrag}
          onDragOver={handleDrag}
          onDrop={handleDrop}
        >
          {selectedFile ? (
            // File selected
            <div className="space-y-4">
              <div className="flex items-center justify-center gap-3">
                <FileSpreadsheet className="h-10 w-10 text-primary" />
                <div className="text-left">
                  <p className="font-semibold text-foreground break-all">{selectedFile.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {(selectedFile.size / 1024).toFixed(2)} KB
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleRemoveFile}
                  disabled={uploading}
                  aria-label="Remove file"
                  className="ml-auto"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>

              {parsing && (
                <div className="flex items-center justify-center gap-2 text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Parsing file...</span>
                </div>
              )}

              {parseResult && !parsing && parseResult.success && parseResult.slots.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm text-foreground">
                    <span className="font-medium">Ready to import:</span>{' '}
                    {parseResult.tutors.length} tutors, {parseResult.slots.length} slots
                  </p>
                  {!showPreview && (
                    <Button size="sm" onClick={() => setShowPreview(true)} disabled={uploading}>
                      Review and import
                    </Button>
                  )}
                </div>
              )}
            </div>
          ) : (
            // No file selected
            <div className="space-y-3">
              <Upload className="h-10 w-10 text-muted-foreground mx-auto" />
              <div>
                <p className="font-semibold text-foreground">Drop your schedule file here</p>
                <p className="text-sm text-muted-foreground">or click to browse</p>
              </div>
              <p className="text-xs text-muted-foreground">CSV, XLS or XLSX, up to 5 MB</p>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            accept=".csv,.xlsx,.xls"
            onChange={handleChange}
            onClick={(e) => e.stopPropagation()}
          />
        </div>

        {/* Browse Button */}
        {!selectedFile && (
          <Button
            onClick={() => fileInputRef.current?.click()}
            className="mt-4 w-full"
          >
            <Upload className="mr-2 h-4 w-4" />
            Browse Files
          </Button>
        )}

        {/* Error Message */}
        {error && (
          <div className="mt-4 p-3 bg-destructive/10 border border-destructive/30 rounded-md">
            <p className="text-sm text-destructive">{error}</p>
          </div>
        )}

        {/* Info */}
        <div className="mt-4 p-4 bg-muted/50 border border-border rounded-md">
          <p className="text-sm text-foreground font-medium">How importing works</p>
          <ul className="text-xs text-muted-foreground mt-1 list-disc list-inside space-y-0.5">
            <li>Schedules will be replaced for tutors found in the file</li>
            <li>Other tutors' schedules will not be affected</li>
            <li>Only cells marked with an X are imported as available slots</li>
          </ul>
        </div>
      </Card>

      {/* Preview Dialog */}
      {parseResult && (
        <PreviewDialog
          open={showPreview}
          onOpenChange={setShowPreview}
          slots={parseResult.slots}
          tutors={parseResult.tutors}
          warnings={parseResult.warnings}
          onConfirm={handleConfirmUpload}
          loading={uploading}
        />
      )}
    </>
  )
}
