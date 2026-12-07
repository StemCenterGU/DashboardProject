import { questionKey } from '@/lib/question-key'
/**
 * Helpers for the admin question tables (appointment_form_questions,
 * registration_form_questions). Both have UNIQUE(question_number) and
 * CHECK (question_number BETWEEN 1 AND 20), so renumbering has to move rows
 * one at a time through free slots instead of deleting and re-inserting
 * (re-inserting would cascade-delete every stored answer).
 */

export const MAX_QUESTIONS = 20
const MAX_QUESTION_TEXT = 1000
const MAX_POSSIBLE_ANSWERS = 200_000

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

export class QuestionError extends Error {
  constructor(message: string, public status: 400 | 409 | 500 = 400) {
    super(message)
  }
}

export interface ValidatedQuestion {
  id?: string
  fields: Record<string, unknown>
}

/**
 * Validate the fields shared by every question table. Extra per-table
 * fields are added by `extra`.
 */
export function validateQuestionList(
  input: unknown,
  extra: (raw: Record<string, unknown>, index: number) => Record<string, unknown>
): ValidatedQuestion[] {
  if (!Array.isArray(input)) {
    throw new QuestionError('questions must be an array')
  }
  if (input.length > MAX_QUESTIONS) {
    throw new QuestionError(`A form can have at most ${MAX_QUESTIONS} questions`)
  }

  const seenIds = new Set<string>()
  const seenText = new Set<string>()

  return input.map((raw, index) => {
    if (!raw || typeof raw !== 'object') {
      throw new QuestionError(`Question #${index + 1} is invalid`)
    }
    const q = raw as Record<string, unknown>

    const text = typeof q.question_text === 'string' ? q.question_text.trim() : ''
    if (!text) throw new QuestionError(`Question #${index + 1} needs question text`)
    if (text.length > MAX_QUESTION_TEXT) {
      throw new QuestionError(`Question #${index + 1} text is too long (max ${MAX_QUESTION_TEXT} characters)`)
    }
    let answers: string | null = null
    if (q.possible_answers !== null && q.possible_answers !== undefined) {
      if (typeof q.possible_answers !== 'string') {
        throw new QuestionError(`Question #${index + 1} possible answers must be text`)
      }
      answers = q.possible_answers.trim() || null
      if (answers && answers.length > MAX_POSSIBLE_ANSWERS) {
        throw new QuestionError(`Question #${index + 1} has too many possible answers`)
      }
    }

    const key = questionKey(text, answers)
    if (seenText.has(key)) {
      throw new QuestionError(`Question #${index + 1} duplicates an earlier question (same text and answer options)`)
    }
    seenText.add(key)

    let id: string | undefined
    if (q.id !== undefined && q.id !== null && q.id !== '') {
      if (typeof q.id !== 'string' && typeof q.id !== 'number') {
        throw new QuestionError(`Question #${index + 1} has an invalid id`)
      }
      id = String(q.id)
      if (seenIds.has(id)) throw new QuestionError('The same question appears twice')
      seenIds.add(id)
    }

    return {
      id,
      fields: {
        question_text: text,
        possible_answers: answers,
        is_required: q.is_required === true,
        ...extra(q, index),
      },
    }
  })
}

/**
 * Move existing rows to their target question numbers without ever breaking
 * the UNIQUE / 1..20 constraints. Rows not listed in `targets` keep their number.
 */
export async function applyQuestionNumbers(
  supabase: Db,
  table: string,
  targets: Map<string, number>
): Promise<void> {
  const { data, error } = await supabase.from(table).select('id, question_number')
  if (error) throw new QuestionError('Failed to load questions', 500)

  const current = new Map<string, number>()
  const occupied = new Map<number, string>()
  for (const row of (data ?? []) as { id: string | number; question_number: number }[]) {
    current.set(String(row.id), row.question_number)
    occupied.set(row.question_number, String(row.id))
  }

  const finalNumbers = new Set<number>()
  for (const [id, n] of targets) {
    if (!current.has(id)) throw new QuestionError('Unknown question id')
    if (!Number.isInteger(n) || n < 1 || n > MAX_QUESTIONS) {
      throw new QuestionError(`question_number must be between 1 and ${MAX_QUESTIONS}`)
    }
    if (finalNumbers.has(n)) throw new QuestionError('Two questions cannot share a number')
    finalNumbers.add(n)
  }
  // Rows that are not being moved keep their number; targets cannot collide with them
  for (const [id, n] of current) {
    if (!targets.has(id) && finalNumbers.has(n)) {
      throw new QuestionError(`Question number ${n} is already taken`)
    }
  }

  const move = async (id: string, n: number) => {
    const { error: updateError } = await supabase.from(table).update({ question_number: n }).eq('id', id)
    if (updateError) throw new QuestionError('Failed to renumber questions', 500)
    occupied.delete(current.get(id)!)
    occupied.set(n, id)
    current.set(id, n)
  }

  const pending = new Set([...targets.keys()].filter((id) => current.get(id) !== targets.get(id)))
  let guard = 0
  while (pending.size > 0) {
    if (guard++ > MAX_QUESTIONS * 4) throw new QuestionError('Could not reorder questions', 500)

    let progressed = false
    for (const id of [...pending]) {
      const target = targets.get(id)!
      if (!occupied.has(target)) {
        await move(id, target)
        pending.delete(id)
        progressed = true
      }
    }
    if (progressed) continue

    // Every target is taken by another pending row (a cycle): park one row in a free slot
    let free = 0
    for (let n = 1; n <= MAX_QUESTIONS; n++) {
      if (!occupied.has(n)) {
        free = n
        break
      }
    }
    if (!free) {
      throw new QuestionError('All 20 question slots are in use. Delete a question, save, then reorder.', 409)
    }
    const parked = pending.values().next().value as string
    await move(parked, free)
  }
}

/**
 * Make the table match the submitted list: delete removed rows, update kept
 * rows in place (so their answers survive), insert new rows, renumber 1..n.
 */
export async function syncQuestions(
  supabase: Db,
  table: string,
  questions: ValidatedQuestion[]
): Promise<void> {
  const { data: existing, error } = await supabase.from(table).select('id')
  if (error) throw new QuestionError('Failed to load questions', 500)

  const existingIds = new Set<string>(((existing ?? []) as { id: string | number }[]).map((r) => String(r.id)))
  for (const q of questions) {
    if (q.id && !existingIds.has(q.id)) {
      throw new QuestionError('A question was removed by someone else. Reload the page and try again.', 409)
    }
  }

  const keptIds = new Set(questions.filter((q) => q.id).map((q) => q.id as string))
  const toDelete = [...existingIds].filter((id) => !keptIds.has(id))
  if (toDelete.length > 0) {
    const { error: deleteError } = await supabase.from(table).delete().in('id', toDelete)
    if (deleteError) throw new QuestionError('Failed to delete removed questions', 500)
  }

  // Update kept rows (everything except the number)
  for (const q of questions) {
    if (!q.id) continue
    const { error: updateError } = await supabase.from(table).update(q.fields).eq('id', q.id)
    if (updateError) throw new QuestionError('Failed to update questions', 500)
  }

  const targets = new Map<string, number>()
  questions.forEach((q, index) => {
    if (q.id) targets.set(q.id, index + 1)
  })
  await applyQuestionNumbers(supabase, table, targets)

  const inserts = questions
    .map((q, index) => ({ q, number: index + 1 }))
    .filter(({ q }) => !q.id)
    .map(({ q, number }) => ({ ...q.fields, question_number: number }))
  if (inserts.length > 0) {
    const { error: insertError } = await supabase.from(table).insert(inserts)
    if (insertError) throw new QuestionError('Failed to add new questions', 500)
  }
}
