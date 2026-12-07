'use client'

import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { TextStyle, FontFamily } from '@tiptap/extension-text-style'
import { Color } from '@tiptap/extension-color'
import Highlight from '@tiptap/extension-highlight'
import TextAlign from '@tiptap/extension-text-align'
import Placeholder from '@tiptap/extension-placeholder'
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  AlignLeft,
  AlignCenter,
  AlignRight,
  List,
  ListOrdered,
  Link as LinkIcon,
  ChevronDown,
  HelpCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { useState, useEffect } from 'react'
import { toast } from 'sonner'

interface RichTextEditorProps {
  content: string
  onChange: (content: string) => void
  placeholder?: string
  showVariableInsertion?: boolean
}

// Available variable codes for email templates
const VARIABLE_CODES = [
  { code: '[date]', description: 'Appointment date' },
  { code: '[start]', description: 'Start time' },
  { code: '[end]', description: 'End time' },
  { code: '[username]', description: 'Student name/username' },
  { code: '[resource]', description: 'Tutor/consultant name' },
  { code: '[q26_response]', description: 'Tutoring department' },
  { code: '[q73_response]', description: 'Question 3 response (Course)' },
  { code: '[q27_response]', description: 'Question 4 response (Instructor)' },
  { code: '[q71_response]', description: 'Question 7 response (Topics)' },
  { code: '[q30_response]', description: 'Question 11 response (Summary)' },
]

const FONT_OPTIONS = [
  { label: 'Default font', value: 'default' },
  { label: 'Arial', value: 'Arial, sans-serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Times New Roman', value: '"Times New Roman", serif' },
]

const ACTIVE = 'bg-brand-100 text-brand-900'

function isSafeLink(url: string): boolean {
  return /^(https?:\/\/|mailto:)/i.test(url.trim())
}

export default function RichTextEditor({
  content,
  onChange,
  placeholder = 'Start typing...',
  showVariableInsertion = false,
}: RichTextEditorProps) {
  const [selectedColor, setSelectedColor] = useState('#000000')
  const [selectedHighlight, setSelectedHighlight] = useState('#fff3b0')

  const editor = useEditor({
    immediatelyRender: false, // Avoid SSR hydration mismatch
    extensions: [
      // StarterKit v3 already includes Underline and Link
      StarterKit.configure({
        link: { openOnClick: false, autolink: true, protocols: ['http', 'https', 'mailto'] },
      }),
      TextStyle,
      FontFamily,
      Color,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      Placeholder.configure({
        placeholder,
      }),
    ],
    content,
    onUpdate: ({ editor }) => {
      onChange(editor.getHTML())
    },
    editorProps: {
      attributes: {
        class:
          'prose prose-sm max-w-none min-h-[200px] max-h-[400px] overflow-y-auto p-4 focus:outline-none',
      },
    },
  })

  // Update editor content when the prop changes (e.g. loaded from the server, reset to default)
  useEffect(() => {
    if (editor && content !== editor.getHTML()) {
      editor.commands.setContent(content || '')
    }
  }, [content, editor])

  if (!editor) {
    return <div className="border rounded-md p-4 text-muted-foreground">Loading editor...</div>
  }

  const insertVariable = (code: string) => {
    editor.chain().focus().insertContent(code + ' ').run()
  }

  const setLink = () => {
    const previousUrl = editor.getAttributes('link').href
    const url = window.prompt('Link address (https://...)', previousUrl)

    if (url === null) {
      return
    }

    if (url.trim() === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run()
      return
    }

    if (!isSafeLink(url)) {
      toast.error('Links must start with https://, http:// or mailto:')
      return
    }

    editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run()
  }

  const currentFont = (editor.getAttributes('textStyle').fontFamily as string | undefined) ?? 'default'
  const fontValue = FONT_OPTIONS.some((f) => f.value === currentFont) ? currentFont : 'default'

  const toolButton = (active: boolean) => (active ? ACTIVE : '')

  return (
    <div className="border rounded-md bg-card">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1 p-2 border-b bg-muted/50">
        <Select
          value={fontValue}
          onValueChange={(value) => {
            if (value === 'default') {
              editor.chain().focus().unsetFontFamily().run()
            } else {
              editor.chain().focus().setFontFamily(value).run()
            }
          }}
        >
          <SelectTrigger className="w-[150px] h-8" aria-label="Font">
            <SelectValue placeholder="Font" />
          </SelectTrigger>
          <SelectContent>
            {FONT_OPTIONS.map((f) => (
              <SelectItem key={f.value} value={f.value}>
                {f.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="h-6 w-px bg-border mx-1" />

        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Bold"
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={toolButton(editor.isActive('bold'))}
        >
          <Bold className="h-4 w-4" />
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Italic"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={toolButton(editor.isActive('italic'))}
        >
          <Italic className="h-4 w-4" />
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Underline"
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          className={toolButton(editor.isActive('underline'))}
        >
          <UnderlineIcon className="h-4 w-4" />
        </Button>

        <div className="h-6 w-px bg-border mx-1" />

        <label className="flex items-center gap-1 text-xs text-muted-foreground" title="Text color">
          <input
            type="color"
            value={selectedColor}
            onChange={(e) => {
              setSelectedColor(e.target.value)
              editor.chain().focus().setColor(e.target.value).run()
            }}
            className="h-8 w-8 cursor-pointer rounded border"
            aria-label="Text color"
          />
          A
        </label>

        <input
          type="color"
          value={selectedHighlight}
          onChange={(e) => {
            setSelectedHighlight(e.target.value)
            editor.chain().focus().toggleHighlight({ color: e.target.value }).run()
          }}
          className="h-8 w-8 cursor-pointer rounded border"
          title="Highlight"
          aria-label="Highlight color"
        />

        <div className="h-6 w-px bg-border mx-1" />

        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Align left"
          onClick={() => editor.chain().focus().setTextAlign('left').run()}
          className={toolButton(editor.isActive({ textAlign: 'left' }))}
        >
          <AlignLeft className="h-4 w-4" />
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Align center"
          onClick={() => editor.chain().focus().setTextAlign('center').run()}
          className={toolButton(editor.isActive({ textAlign: 'center' }))}
        >
          <AlignCenter className="h-4 w-4" />
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Align right"
          onClick={() => editor.chain().focus().setTextAlign('right').run()}
          className={toolButton(editor.isActive({ textAlign: 'right' }))}
        >
          <AlignRight className="h-4 w-4" />
        </Button>

        <div className="h-6 w-px bg-border mx-1" />

        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Bullet list"
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          className={toolButton(editor.isActive('bulletList'))}
        >
          <List className="h-4 w-4" />
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Numbered list"
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          className={toolButton(editor.isActive('orderedList'))}
        >
          <ListOrdered className="h-4 w-4" />
        </Button>

        <div className="h-6 w-px bg-border mx-1" />

        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Link"
          onClick={setLink}
          className={toolButton(editor.isActive('link'))}
        >
          <LinkIcon className="h-4 w-4" />
        </Button>

        {/* Variable Insertion */}
        {showVariableInsertion && (
          <>
            <div className="h-6 w-px bg-border mx-1" />
            <Popover>
              <PopoverTrigger asChild>
                <Button type="button" variant="outline" size="sm" className="gap-1">
                  Insert variable <ChevronDown className="h-3 w-3" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-80">
                <div className="space-y-2">
                  <p className="text-sm font-semibold">Insert a variable</p>
                  <div className="space-y-1 max-h-60 overflow-y-auto">
                    {VARIABLE_CODES.map((variable) => (
                      <button
                        key={variable.code}
                        type="button"
                        onClick={() => insertVariable(variable.code)}
                        className="w-full text-left px-3 py-2 text-sm hover:bg-muted rounded flex flex-col"
                      >
                        <span className="font-mono text-primary">{variable.code}</span>
                        <span className="text-xs text-muted-foreground">{variable.description}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </PopoverContent>
            </Popover>

            <Popover>
              <PopoverTrigger asChild>
                <Button type="button" variant="ghost" size="sm" aria-label="Variable help">
                  <HelpCircle className="h-4 w-4 text-primary" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-96">
                <div className="space-y-2">
                  <p className="font-semibold text-sm">Available variable codes</p>
                  <div className="space-y-2 text-sm max-h-80 overflow-y-auto">
                    {VARIABLE_CODES.map((variable) => (
                      <div key={variable.code} className="border-b pb-2">
                        <p className="font-mono text-primary">{variable.code}</p>
                        <p className="text-xs text-muted-foreground">{variable.description}</p>
                      </div>
                    ))}
                    <p className="pt-2 text-xs text-muted-foreground">
                      Variables are replaced with the real values when the email is sent.
                    </p>
                  </div>
                </div>
              </PopoverContent>
            </Popover>
          </>
        )}
      </div>

      {/* Editor Content */}
      <EditorContent editor={editor} />
    </div>
  )
}
