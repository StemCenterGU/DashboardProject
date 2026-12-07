/**
 * Allowlist HTML sanitizer for rich-text content (report notes, email templates).
 * Pure string processing so it runs on the server (API routes) and in the browser.
 *
 * Keeps the formatting the Tiptap editors produce (paragraphs, headings, lists,
 * bold/italic/underline, links, colors, highlights, alignment) and drops everything
 * else: scripts, event handlers, iframes, images, javascript: URLs, CSS urls.
 */

export const MAX_RICH_TEXT_LENGTH = 50_000

const ALLOWED_TAGS = new Set([
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del',
  'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'code', 'pre',
  'hr', 'a', 'span', 'mark', 'div',
])

const VOID_TAGS = new Set(['br', 'hr'])

// Elements removed together with everything inside them
const DROP_WITH_CONTENT =
  /<(script|style|iframe|object|embed|noscript|template|svg|math|textarea|select|form|title|head)\b[\s\S]*?<\/\1\s*>/gi

const ALLOWED_STYLE_PROPS = new Set(['color', 'background-color', 'text-align', 'font-family'])
const SAFE_STYLE_VALUE = /^[#a-zA-Z0-9(),.\s%'"-]+$/

function escapeText(text: string): string {
  return text.replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function escapeAttr(value: string): string {
  return value
    .replace(/&(?!(amp|lt|gt|quot|#\d+|#x[0-9a-f]+);)/gi, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function isSafeUrl(url: string): boolean {
  // Strip whitespace/control characters browsers ignore inside schemes
  const cleaned = url.replace(/[\u0000- \u007f-\u009f]/g, '')
  return /^(https?:|mailto:|#)/i.test(cleaned) || /^\/(?!\/)/.test(cleaned)
}

function cleanStyle(style: string): string {
  const kept: string[] = []
  for (const decl of style.split(';')) {
    const idx = decl.indexOf(':')
    if (idx === -1) continue
    const prop = decl.slice(0, idx).trim().toLowerCase()
    const value = decl.slice(idx + 1).trim()
    if (!ALLOWED_STYLE_PROPS.has(prop) || !value) continue
    if (!SAFE_STYLE_VALUE.test(value) || /url\s*\(|expression\s*\(/i.test(value)) continue
    kept.push(`${prop}: ${value}`)
  }
  return kept.join('; ')
}

function cleanAttrs(tag: string, rawAttrs: string): string {
  const out: string[] = []
  const attrRe = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g
  let m: RegExpExecArray | null
  let hasBlankTarget = false
  while ((m = attrRe.exec(rawAttrs)) !== null) {
    const name = m[1].toLowerCase()
    const value = m[3] ?? m[4] ?? m[5] ?? ''
    if (name === 'style') {
      const style = cleanStyle(value)
      if (style) out.push(`style="${escapeAttr(style)}"`)
    } else if (tag === 'a' && name === 'href') {
      if (isSafeUrl(value)) out.push(`href="${escapeAttr(value.trim())}"`)
    } else if (tag === 'a' && name === 'target') {
      if (value === '_blank') {
        hasBlankTarget = true
        out.push('target="_blank"')
      }
    } else if (tag === 'mark' && name === 'data-color') {
      if (SAFE_STYLE_VALUE.test(value)) out.push(`data-color="${escapeAttr(value)}"`)
    } else if (tag === 'ol' && name === 'start') {
      if (/^\d{1,4}$/.test(value)) out.push(`start="${value}"`)
    }
  }
  if (tag === 'a' && hasBlankTarget) out.push('rel="noopener noreferrer nofollow"')
  return out.length > 0 ? ' ' + out.join(' ') : ''
}

/**
 * Sanitize rich-text HTML. Non-strings become ''.
 */
export function sanitizeHtml(input: unknown): string {
  if (typeof input !== 'string' || input.length === 0) return ''

  const html = input
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(DROP_WITH_CONTENT, '')

  let result = ''
  let last = 0
  const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g
  let m: RegExpExecArray | null
  while ((m = tagRe.exec(html)) !== null) {
    result += escapeText(html.slice(last, m.index))
    last = m.index + m[0].length

    const name = m[1].toLowerCase()
    if (!ALLOWED_TAGS.has(name)) continue
    if (m[0].startsWith('</')) {
      if (!VOID_TAGS.has(name)) result += `</${name}>`
    } else {
      result += `<${name}${cleanAttrs(name, m[2])}>`
    }
  }
  result += escapeText(html.slice(last))
  return result
}

/**
 * Is the HTML empty once tags are removed? ("<p></p>" from an untouched editor)
 */
export function isEmptyHtml(html: string | null | undefined): boolean {
  if (!html) return true
  return html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim().length === 0
}
