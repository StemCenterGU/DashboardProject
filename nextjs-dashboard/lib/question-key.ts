/**
 * Two form questions are duplicates only if both the text and the answer options match.
 * The same title can legitimately appear twice with different options
 * (e.g. "Purpose(s) of appointment" for STEM tutoring and for the writing center).
 */
export function questionKey(text: string, possibleAnswers: string | null | undefined): string {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')
  return `${norm(text)}\u0000${norm(possibleAnswers ?? '')}`
}
