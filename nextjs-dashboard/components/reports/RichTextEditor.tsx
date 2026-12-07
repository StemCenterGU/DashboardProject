'use client'

import { useEffect } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import { Button } from '@/components/ui/button'
import {
  Bold,
  Italic,
  List,
  ListOrdered,
  Heading2,
  Undo,
  Redo,
} from 'lucide-react'

interface RichTextEditorProps {
  content: string
  onChange: (html: string) => void
  placeholder?: string
  className?: string
  readOnly?: boolean
}

const ACTIVE = 'bg-brand-100 text-brand-900'

export function RichTextEditor({
  content,
  onChange,
  placeholder = 'Start typing...',
  className = '',
  readOnly = false,
}: RichTextEditorProps) {
  const editor = useEditor({
    immediatelyRender: false, // Avoid SSR hydration mismatch
    editable: !readOnly,
    extensions: [
      StarterKit.configure({
        link: { openOnClick: false, protocols: ['http', 'https', 'mailto'] },
      }),
      Placeholder.configure({
        placeholder,
      }),
    ],
    content,
    onUpdate: ({ editor }) => {
      // An untouched editor reports "<p></p>"; store that as empty
      onChange(editor.isEmpty ? '' : editor.getHTML())
    },
    editorProps: {
      attributes: {
        class: 'prose prose-sm max-w-none p-4 focus:outline-none min-h-[200px]',
      },
    },
  })

  // Show content that arrives after mount (e.g. when an existing report finishes loading)
  useEffect(() => {
    if (!editor) return
    const current = editor.isEmpty ? '' : editor.getHTML()
    if ((content || '') !== current) {
      editor.commands.setContent(content || '')
    }
  }, [content, editor])

  useEffect(() => {
    editor?.setEditable(!readOnly)
  }, [editor, readOnly])

  if (!editor) {
    return <div className={`border rounded-md min-h-[200px] ${className}`} />
  }

  return (
    <div className={`border rounded-md ${readOnly ? 'bg-muted/30' : 'bg-card'} ${className}`}>
      {!readOnly && (
        <div className="border-b bg-muted/50 p-2 flex gap-1 flex-wrap">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Bold"
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={editor.isActive('bold') ? ACTIVE : ''}
          >
            <Bold className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Italic"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={editor.isActive('italic') ? ACTIVE : ''}
          >
            <Italic className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Heading"
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            className={editor.isActive('heading', { level: 2 }) ? ACTIVE : ''}
          >
            <Heading2 className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Bullet list"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            className={editor.isActive('bulletList') ? ACTIVE : ''}
          >
            <List className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Numbered list"
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            className={editor.isActive('orderedList') ? ACTIVE : ''}
          >
            <ListOrdered className="h-4 w-4" />
          </Button>
          <div className="border-l mx-1" />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Undo"
            onClick={() => editor.chain().focus().undo().run()}
            disabled={!editor.can().undo()}
          >
            <Undo className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Redo"
            onClick={() => editor.chain().focus().redo().run()}
            disabled={!editor.can().redo()}
          >
            <Redo className="h-4 w-4" />
          </Button>
        </div>
      )}

      <EditorContent editor={editor} />
    </div>
  )
}
