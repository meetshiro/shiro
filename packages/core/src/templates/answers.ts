import {
  builtinItemLibrary,
  withBase,
  type ItemTemplate,
  type TemplateChoice,
  type TemplateQuestion,
} from './parse'
import { fillVariables, type TemplateVariables } from './prompts'

/**
 * Questions when an item is made (docs/templates/README.md, “Questions when an item is made”): a
 * chapter, scene, entry or note template can ask (`ask`), as a book template's setup does, and its
 * answers fill its variables (`into: var.<name>`), name what is made (`into: title`), set a scene's
 * point of view and label (`into: pov`, `into: label`) or pick another template of the same kind in
 * its place (a choice's `variant`). The answers are given once, when the item is made, and kept
 * nowhere: what they filled is filled for good, as every variable is (4.1). Without answers, the
 * defaults.
 */

/** Answers by question id: a choice's id, or the text written. */
export type ItemAnswers = Record<string, string>

/** Whether a template asks anything before its item is made. */
export const asksQuestions = (t: { ask?: readonly TemplateQuestion[] } | null | undefined) =>
  !!t?.ask?.length

/**
 * Each question's answer: the one given, else the question's `default`, else for a choice its
 * first, else empty text. A choice answered with an id it does not have takes its default.
 */
export function answersWithDefaults(
  t: { ask?: readonly TemplateQuestion[] },
  answers: ItemAnswers = {},
): ItemAnswers {
  const out: ItemAnswers = {}
  for (const q of t.ask ?? []) {
    const given = answers[q.id]
    if (q.type === 'choice')
      out[q.id] = q.choices.some((c) => c.id === given)
        ? given!
        : q.choices.some((c) => c.id === q.default)
          ? q.default
          : (q.choices[0]?.id ?? '')
    else out[q.id] = given ?? q.default ?? ''
  }
  return out
}

/** The choice a choice question's answer picks; undefined for a text or name question. */
export function pickedChoice(
  q: TemplateQuestion,
  answers: ItemAnswers,
): TemplateChoice | undefined {
  if (q.type !== 'choice') return undefined
  const full = answersWithDefaults({ ask: [q] }, answers)
  return q.choices.find((c) => c.id === full[q.id])
}

/** What a template's answers make of it (`answeredTemplate`). */
export interface AnsweredTemplate<T extends ItemTemplate = ItemTemplate> {
  /** The template the item is made from: the variant a choice picked, else the one asked. */
  template: T
  /** Every question's answer, its default where none was given. */
  answers: ItemAnswers
  /** The values `{{<name>}}` reads, by name (`into: var.<name>`). */
  values: Record<string, string>
  /** What is made is named this (`into: title`); none when the answer is empty. */
  title?: string
  /** A scene's point of view (`into: pov`): a name, or a cast slot read from the book's cast. */
  pov?: string
  /** A scene's label (`into: label`). */
  label?: string
}

/** One question's answer as it goes where `into` says: a choice's value or label, else the text. */
function answerText(q: TemplateQuestion, answers: ItemAnswers, vars: Partial<TemplateVariables>) {
  if (q.type !== 'choice') return (answers[q.id] ?? '').trim()
  const c = pickedChoice(q, answers)
  // A choice's value can name the cast, `{{cast.lead-1}}`, read from the book as it is now.
  return c ? fillVariables(c.value ?? c.label, vars).trim() : ''
}

/** What one template's questions set, from answers that hold every one of them. */
function effects(
  ask: readonly TemplateQuestion[],
  answers: ItemAnswers,
  vars: Partial<TemplateVariables>,
): Omit<AnsweredTemplate, 'template' | 'answers'> {
  const out: Omit<AnsweredTemplate, 'template' | 'answers'> = { values: {} }
  for (const q of ask) {
    if (!q.into) continue
    const text = answerText(q, answers, vars)
    if (q.into.startsWith('var.')) out.values[q.into.slice('var.'.length)] = text
    else if (text && (q.into === 'title' || q.into === 'pov' || q.into === 'label'))
      out[q.into] = text
  }
  return out
}

/**
 * A template with its answers (`answers`, the defaults for every question left): the template the
 * item is made from, and what the answers set. A choice whose `variant` names another template of
 * the same kind makes the item from that one, found in `library` (the book's own templates, then
 * the plugins' and Shiro's own: as a subtemplate resolves), else in Shiro's own; an entry
 * template's variant keeps its base's fields (`withBase`). A variant that resolves nowhere leaves
 * the template as it is: the parser refuses a template whose variant is nowhere to be found.
 *
 * A variant's own questions are not asked again: they take the template's answers (defaults
 * included), by question id, and their own defaults for the rest, so a variant that asks what its template asks reads the same
 * answers. Where both set the same thing, the template's own question wins. Only one level:
 * a variant's own variants are not followed.
 *
 * `vars` are the book's variables, for a choice's value that names the cast.
 */
export function answeredTemplate<T extends ItemTemplate>(
  t: T,
  answers: ItemAnswers = {},
  library: readonly ItemTemplate[] = [],
  vars: Partial<TemplateVariables> = {},
): AnsweredTemplate<T> {
  const full = answersWithDefaults(t, answers)
  const own = effects(t.ask ?? [], full, vars)
  const id = (t.ask ?? []).map((q) => pickedChoice(q, full)?.variantId).find(Boolean)
  const variant = id ? findVariant(t, id, library) : undefined
  if (!variant) return { template: t, answers: full, ...own }
  const theirs = effects(variant.ask ?? [], answersWithDefaults(variant, full), vars)
  return {
    template: variant,
    answers: full,
    ...theirs,
    ...own,
    values: { ...theirs.values, ...own.values },
  }
}

/** A variant of `t` by id: the first of its kind in `library`, then in Shiro's own. */
function findVariant<T extends ItemTemplate>(
  t: T,
  id: string,
  library: readonly ItemTemplate[],
): T | undefined {
  const all = [...library, ...builtinItemLibrary(t.language)]
  const found = all.find((x): x is T => x.kind === t.kind && x.id === id)
  if (!found || found.kind !== 'entry') return found
  return withBase(found, all) as T
}

/** The variant templates a template's choices name, by id, in order. */
export function variantIds(t: { ask?: readonly TemplateQuestion[] }): string[] {
  const out: string[] = []
  for (const q of t.ask ?? [])
    for (const c of q.choices) if (c.variantId && !out.includes(c.variantId)) out.push(c.variantId)
  return out
}

/** `vars` with the answers' values beside the book's: `{{<name>}}` reads its answer. */
export function withAnswers(
  vars: Partial<TemplateVariables>,
  a: Pick<AnsweredTemplate, 'values'>,
): Partial<TemplateVariables> {
  return { ...vars, values: { ...vars.values, ...a.values } }
}
