import {
  answeredTemplate,
  answersWithDefaults,
  entryFromTemplate,
  fillVariables,
  noteFromTemplate,
  promptsIn,
  renderTemplateBody,
  stripPrompts,
  withAnswers,
  type ItemAnswers,
  type ItemTemplate,
  type TemplateQuestion,
  type TemplateVariables,
} from '@shiro/core'

/**
 * The sheet a template that asks opens before its item is made (docs/templates/README.md,
 * “Questions when an item is made”): what it shows beside its questions, the template's preview as
 * the answers shape it. Pure: the items are made by the makers in core, from the same answers, so
 * the preview and the item agree.
 */

/** A scene the preview shows: its title, and its point of view and label when it has them. */
export interface PreviewScene {
  title: string
  pov?: string
  label?: string
}

/** What the sheet's preview shows. */
export interface QuestionPreview {
  /** The template the item is made from: a choice's variant, else the one picked. */
  name: string
  /** What the item is named, from a question `into: title`; empty for the item's usual name. */
  title: string
  /** A scene's, a chapter's scenes' default (`into: pov`); empty for none. */
  pov: string
  label: string
  /** A scene template's synopsis, as the prompt the scene's description shows. */
  synopsis: string
  /** The body's prompts, filled, in order. */
  prompts: string[]
  /** The body's text that is not a prompt (headings, fixed lines), filled. */
  text: string
  /** A chapter template's scenes. */
  scenes: PreviewScene[]
  /** An entry template's field prompts, filled, by field key. */
  fields: { key: string; prompt: string }[]
}

/** A cast slot (`cast.lead-1`) as the book names it, else the name as given. */
const named = (who: string | undefined, values: Record<string, string>) =>
  who ? (who.startsWith('cast.') ? (values[who] ?? '') : who) : ''

/**
 * What `t` makes with `answers` (the defaults for any not given): `library` is where a choice's
 * variant is found (the templates the book can use, its own first), `vars` the book's variables
 * (`bookVariables`), so a slot reads the lead's name.
 */
export function questionPreview(
  t: ItemTemplate,
  answers: ItemAnswers,
  library: readonly ItemTemplate[] = [],
  vars: Partial<TemplateVariables> = {},
): QuestionPreview {
  const a = answeredTemplate(t, answers, library, vars)
  const x = a.template
  const filled = withAnswers(vars, a)
  const values = filled.values ?? {}
  if (a.title) filled.values = { ...values, title: a.title }
  const out: QuestionPreview = {
    name: x.name,
    title: a.title ?? '',
    pov: '',
    label: '',
    synopsis: '',
    prompts: [],
    text: '',
    scenes: [],
    fields: [],
  }
  const body = (text: string) => {
    const r = renderTemplateBody(text, filled)
    out.prompts = promptsIn(r)
    out.text = stripPrompts(r).trim()
  }
  if (x.kind === 'scene') {
    out.pov = named(a.pov ?? x.meta?.pov, values)
    out.label = a.label ?? x.meta?.label ?? ''
    out.synopsis = x.meta?.synopsis ? fillVariables(x.meta.synopsis, filled).trim() : ''
    // The body's {{pov}} is the scene's own, as the scene is made (`sceneFromTemplate`).
    if (out.pov) filled.values = { ...filled.values, pov: out.pov }
    body(x.body)
  } else if (x.kind === 'chapter') {
    out.pov = named(a.pov, values)
    out.label = a.label ?? ''
    out.scenes = x.scenes.map((s) => ({
      title: fillVariables(s.title, filled).trim() || s.title,
      ...(named(s.pov ?? a.pov, values) ? { pov: named(s.pov ?? a.pov, values) } : {}),
      ...((s.label ?? a.label) ? { label: s.label ?? a.label } : {}),
    }))
    // The body's {{pov}} is its first scene's (`createChapterFromTemplate`).
    const first = out.scenes[0]?.pov
    if (first) filled.values = { ...filled.values, pov: first }
    body(x.body)
  } else if (x.kind === 'entry') {
    // The entry's own maker, so the preview shows exactly the prompts it will leave.
    const made = entryFromTemplate(t as typeof x, vars, { answers, library })
    const prompts = (made.data.prompts ?? {}) as Record<string, string>
    out.fields = Object.entries(prompts)
      .filter(([k]) => k !== 'notes')
      .map(([key, prompt]) => ({ key, prompt }))
    out.prompts = promptsIn(renderTemplateBody(x.body, filled))
    out.text = made.body.trim()
  } else {
    const made = noteFromTemplate(t as typeof x, vars, { answers, library })
    out.prompts = promptsIn(made.body)
    out.text = stripPrompts(made.body).trim()
  }
  return out
}

/** The answers the sheet starts on: every question's default. */
export const startingAnswers = (t: ItemTemplate): ItemAnswers => answersWithDefaults(t)

/** How a question is answered on the sheet: cards for a choice, a line for a name, else a text. */
export function questionControl(q: TemplateQuestion): 'choices' | 'line' | 'text' {
  return q.type === 'choice' ? 'choices' : q.type === 'name' ? 'line' : 'text'
}
