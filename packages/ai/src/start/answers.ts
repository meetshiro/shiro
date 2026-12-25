import type { BookTemplate } from '@shiro/core'

/**
 * A template's questions as a checklist for Shiro (docs/start-with-ai, "What the material settles,
 * what a template fills"): the roles its cast needs, what it asks of each, and what it asks of the
 * story. The writer never answers them; Shiro reads them to know what a book of the genre needs.
 */
export interface Checklist {
  /** Roles the cast needs: a name question each, by the slot its answer names. */
  roles: { slot: string; question: string; asks: string; called?: string }[]
  /** What it asks of each role: text questions into `cast.<slot>.<field>`. */
  facts: { slot: string; question: string; asks: string }[]
  /** What it asks of the story: text questions into a note (`note.premise`). */
  story: { question: string; asks: string; into: string }[]
}

/** The slot an answer names: `cast.lead-1` → `lead-1`, `cast.lead-1.wound` → `lead-1`. */
const slotOf = (into: string) => into.split('.')[1] ?? ''

export function checklistOf(t: BookTemplate | null): Checklist {
  const out: Checklist = { roles: [], facts: [], story: [] }
  for (const q of t?.ask ?? []) {
    const into = q.into ?? ''
    if (q.type === 'name' && into.startsWith('cast.'))
      out.roles.push({
        slot: slotOf(into),
        question: q.id,
        asks: q.question,
        ...(q.called ? { called: q.called } : {}),
      })
    else if (q.type === 'text' && into.startsWith('cast.') && into.split('.').length > 2)
      out.facts.push({ slot: slotOf(into), question: q.id, asks: q.question })
    else if (q.type === 'text' && into.startsWith('note.'))
      out.story.push({ question: q.id, asks: q.question, into })
  }
  return out
}

/** A character as kept on the Characters step. */
export interface KeptCharacter {
  name: string
  slot: string | null
  facts: { question: string | null; value: string }[]
}

/**
 * The template's answers, from what the writer kept (no model call): each role's name from the
 * character that fills it, each fact from the card that answers it, the premise from the synopsis,
 * and the choices Reading found. A question nothing answers keeps the template's default.
 */
export function templateAnswers(
  t: BookTemplate,
  o: { characters: KeptCharacter[]; premise?: string; choices?: Record<string, string> },
): Record<string, string> {
  const list = checklistOf(t)
  const out: Record<string, string> = {}
  for (const r of list.roles) {
    const c = o.characters.find((x) => x.slot === r.slot)
    if (c?.name.trim()) out[r.question] = c.name.trim()
  }
  for (const f of list.facts) {
    const v = o.characters
      .flatMap((c) => c.facts)
      .find((x) => x.question === f.question)
      ?.value.trim()
    if (v) out[f.question] = v
  }
  const premise = list.story.find((s) => s.into === 'note.premise')
  if (premise && o.premise?.trim()) out[premise.question] = o.premise.trim()
  for (const [q, choice] of Object.entries(o.choices ?? {}))
    if (t.ask.some((x) => x.id === q && x.choices.some((c) => c.id === choice))) out[q] = choice
  return out
}
