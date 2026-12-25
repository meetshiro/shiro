import type { BookTemplate, EntryTemplate, ItemTemplate } from './parse'
import { withBase } from './parse'
import { fillVariables, type TemplateVariables } from './prompts'

/**
 * What answering an entry template's relation gives (docs/world, "A new entry"): the relations to
 * write, one to each of the cast chosen, in the map's words, and the prompts that name them, where
 * `{{to}}` is their names as a list in the book's language ("Nell and Theo").
 */
export function relationAnswer(
  t: EntryTemplate,
  to: readonly string[],
  o: { language?: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'; vars?: Partial<TemplateVariables> } = {},
): { relations: { to: string; kind: string }[]; prompts: Record<string, string> } {
  const r = t.relation
  if (!r || !to.length) return { relations: [], prompts: {} }
  const names = new Intl.ListFormat(o.language ?? 'en', { type: 'conjunction' }).format(to)
  const prompts: Record<string, string> = {}
  for (const [k, p] of Object.entries(r.prompts))
    prompts[k] = fillVariables(p.replace(/\{\{\s*to\s*\}\}/g, names), o.vars)
  return { relations: to.map((name) => ({ to: `[[${name}]]`, kind: r.label })), prompts }
}

/**
 * The wounds and lies to try for an archetype of a lead (`archetypes` in the book template's
 * `outline.yaml`), found from the entry template a lead's choice makes it with (`variant`); empty
 * for a template no choice of the book's names.
 */
export function archetypeSuggestions(
  book: Pick<BookTemplate, 'ask' | 'extras'> | null,
  templateId: string,
): Record<string, string[]> {
  if (!book) return {}
  for (const q of book.ask)
    for (const c of q.choices) {
      if (!Object.values(c.variant ?? {}).includes(templateId)) continue
      const a = book.extras.archetypes[c.id]
      if (!a) continue
      const out: Record<string, string[]> = {}
      for (const key of ['wound', 'lie'] as const) {
        const all = [...new Set(a.wounds.map((x) => x[key]).filter(Boolean))]
        if (all.length) out[key] = all
      }
      return out
    }
  return {}
}

/** An archetype's siblings: the base and every variant of it, in the order given. */
export function archetypesOf(t: EntryTemplate, all: readonly ItemTemplate[]): EntryTemplate[] {
  const base = t.base ?? t.id
  return all.filter(
    (x): x is EntryTemplate =>
      x.kind === 'entry' && x.entryKind === t.entryKind && (x.id === base || x.base === base),
  )
}

/**
 * The change an entry takes to another archetype of the same base: its `template`, and the new
 * one's prompts in every field still empty, a field it adds empty too. What the writer wrote is
 * never touched, nor the prompt of a field written in.
 */
export function retemplate(
  data: Record<string, unknown>,
  to: EntryTemplate,
  all: readonly ItemTemplate[],
): Record<string, unknown> {
  const t = withBase(to, all)
  const was = (data.prompts && typeof data.prompts === 'object' ? data.prompts : {}) as Record<
    string,
    string
  >
  const prompts = { ...was }
  const patch: Record<string, unknown> = { template: to.id }
  for (const f of t.fields) {
    const v = data[f.key]
    const empty = v === undefined || v === null || (typeof v === 'string' && !v.trim())
    if (!empty) continue
    if (f.prompt) prompts[f.key] = f.prompt
    if (v === undefined && !f.property) patch[f.key] = ''
  }
  patch.prompts = prompts
  return patch
}
