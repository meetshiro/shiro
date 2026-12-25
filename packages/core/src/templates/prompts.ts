/**
 * Prompts (docs/templates): the questions a template leaves in a new scene, entry or note. In a
 * file a prompt is a paragraph of its own written as a private note with a question mark,
 * `%%? Who is writing, and to whom?%%`, so everything that already skips `%%private notes%%`
 * (word counts, Compile, exports, read-aloud, spelling) skips prompts too. The editor shows them as
 * faint italic questions that go once the writer types in their place.
 *
 * In a template file a prompt is a blockquote: `> Who is writing, and to whom?`.
 */

/**
 * The kinds of template a variable can be filled in: a chapter template's body is filled when its
 * chapter is made (docs/templates/README.md, “Chapter templates”), its scenes' text as each
 * scene's.
 */
export type VariableKind = 'scene' | 'chapter' | 'note' | 'entry'

/** One variable a template can use (docs/templates/README.md, “Variables”). */
export interface TemplateVariableDef {
  /** As written: `{{book.title}}`; `cast` stands for every `{{cast.<slot>}}`. */
  name: string
  in: readonly VariableKind[]
  /** It takes a format after a colon: `{{date:D MMMM YYYY}}`. */
  format?: true
  /** It is followed by a cast slot: `{{cast.lead-1}}`. */
  slot?: true
}

const EVERY: readonly VariableKind[] = ['scene', 'chapter', 'note', 'entry']

/**
 * The variables a template can use, and the kinds of template that fill them: a scene's point of
 * view and synopsis are known only while a scene is made, so a note or an entry that names them
 * would always come out empty. The parser refuses any other (docs/templates/README.md,
 * “Variables”), in the app as in `shiro plugin check`.
 */
export const TEMPLATE_VARIABLES: readonly TemplateVariableDef[] = [
  { name: 'pov', in: ['scene', 'chapter'] },
  { name: 'synopsis', in: ['scene'] },
  { name: 'title', in: EVERY },
  { name: 'chapter', in: ['scene', 'chapter'] },
  { name: 'book.title', in: EVERY },
  { name: 'author', in: EVERY },
  { name: 'date', in: EVERY, format: true },
  { name: 'cast', in: EVERY, slot: true },
]

/**
 * A `{{variable}}` in a template's text: its name (letters, digits, `_` and `-`, with `.` between
 * parts, so `{{cast.lead-1}}`), then what follows a colon (`{{date:D MMMM YYYY}}`). The parser,
 * the renderer and the cards' names all read this one pattern.
 */
export const TEMPLATE_VARIABLE =
  /\{\{\s*([A-Za-z_][\w-]*(?:\.[\w-]+)*)\s*(?::\s*([^{}]*?))?\s*\}\}/g

/** A cast slot as `SLOT_ID` takes it, after `cast.`. */
const CAST_SLOT = /^cast\.[a-z0-9]+(?:-[a-z0-9]+)*$/

/** The variable a name in `{{…}}` stands for, or undefined for one Shiro does not know. */
export function templateVariable(name: string): TemplateVariableDef | undefined {
  if (name.startsWith('cast.'))
    return CAST_SLOT.test(name) ? TEMPLATE_VARIABLES.find((v) => v.slot) : undefined
  return TEMPLATE_VARIABLES.find((v) => v.name === name && !v.slot)
}

/**
 * What a template's variables read when an item is made: their values by name (`pov`,
 * `book.title`, `cast.lead-1`), and the day and language `{{date}}` is written in. They are read
 * once, then: a lead renamed later does not rename what was made.
 */
export interface TemplateVariables {
  values: Record<string, string>
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  today: Date
}

/** `{{date}}` with no format: "13 November 2026", "13 novembre 2026". */
export const DATE_FORMAT = 'D MMMM YYYY'

const DATE_TOKEN = /YYYY|YY|MMMM|MMM|MM|M|dddd|ddd|DD|D/g

/**
 * A day as a template writes it, in the book's language: `D` and `DD` the day of the month, `M`
 * to `MMMM` the month (its number, padded, then its short and long name), `YY` and `YYYY` the
 * year, `ddd` and `dddd` the weekday. Anything else is written as it is. French writes the first
 * of the month "1er", as it is said.
 */
export function formatTemplateDate(
  date: Date,
  format: string = DATE_FORMAT,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
): string {
  const name = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(language, o).format(date)
  const pad = (n: number) => String(n).padStart(2, '0')
  return format.replace(DATE_TOKEN, (t) => {
    switch (t) {
      case 'YYYY':
        return String(date.getFullYear())
      case 'YY':
        return pad(date.getFullYear() % 100)
      case 'MMMM':
        return name({ month: 'long' })
      case 'MMM':
        return name({ month: 'short' })
      case 'MM':
        return pad(date.getMonth() + 1)
      case 'M':
        return String(date.getMonth() + 1)
      case 'dddd':
        return name({ weekday: 'long' })
      case 'ddd':
        return name({ weekday: 'short' })
      case 'DD':
        return pad(date.getDate())
      default:
        return language === 'fr' && date.getDate() === 1 ? '1er' : String(date.getDate())
    }
  })
}

/** Where a variable came out empty, until the spaces around it are tidied. */
const EMPTY = '\uE000'

/**
 * A template's text with its variables filled: each from the values given, `{{date}}` from the
 * day. A variable with no value in this book (no such cast slot, no point of view) is left empty,
 * so the sentence still reads; the parser has already refused any Shiro does not know.
 */
export function fillVariables(text: string, vars: Partial<TemplateVariables> = {}): string {
  if (!text.includes('{{')) return text
  return (
    text
      .replace(TEMPLATE_VARIABLE, (_m, name: string, format?: string) =>
        name === 'date'
          ? formatTemplateDate(vars.today ?? new Date(), format || DATE_FORMAT, vars.language)
          : vars.values?.[name] || EMPTY,
      )
      // An empty one takes a space with it, so "why is {{pov}} there" reads "why is there".
      .replace(/[ \t]\uE000(?=[ \t])/g, '')
      .replace(/^\uE000[ \t]/gm, '')
      .replaceAll(EMPTY, '')
  )
}

/** One prompt paragraph in a scene's Markdown. */
export const PROMPT_LINE = /^%%\?[ \t]*([\s\S]*?)[ \t]*%%$/

/** The Markdown for a prompt paragraph. */
export function promptMarkdown(text: string): string {
  return `%%? ${text.replace(/\s+/g, ' ').replace(/%%/g, '%').trim()}%%`
}

/** The question of a prompt paragraph, or null when the paragraph is not one. */
export function promptOf(paragraph: string): string | null {
  const m = PROMPT_LINE.exec(paragraph.trim())
  return m ? m[1]!.trim() : null
}

/** Paragraphs of a Markdown body, with the blank lines between them. */
function paragraphs(body: string): string[] {
  return body.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/)
}

/** A body without its prompts, for the AI and anything else that reads the writer's text. */
export function stripPrompts(body: string): string {
  if (!body.includes('%%?')) return body
  return paragraphs(body)
    .filter((p) => promptOf(p) === null)
    .join('\n\n')
}

/** One heading of a template's frame: its level (`##` is 2) and its words. */
export interface FrameHeading {
  level: number
  text: string
}

const ATX = /^(#{1,6})[ \t]+(.+?)[ \t#]*$/

/**
 * The headings of a body that holds nothing else, with their levels: the frame a template leaves in
 * a new scene (`## Steps`, `## When it goes wrong`), with its prompts or without. Null once any
 * text is written, and for an empty body. A scene with only these is still to write.
 */
export function templateFrame(body: string): FrameHeading[] | null {
  const rest = paragraphs(stripPrompts(body))
    .flatMap((p) => p.split('\n'))
    .map((l) => l.trim())
    .filter(Boolean)
  if (!rest.length) return null
  const out: FrameHeading[] = []
  for (const l of rest) {
    const m = ATX.exec(l)
    if (!m) return null
    out.push({ level: m[1]!.length, text: m[2]! })
  }
  return out
}

/** The words of a template's frame: `templateFrame` without the levels. */
export function templateHeadings(body: string): string[] | null {
  return templateFrame(body)?.map((h) => h.text) ?? null
}

/** A heading's words as two writings of it compare: no marks, case, numbering or end stop. */
function foldHeading(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/[*_`#]/g, '')
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/^\s*\d+[.)]\s+/, '')
    .replace(/\s+/g, ' ')
    .replace(/[\s:.!?\u2026]+$/, '')
    .trim()
    .toLocaleLowerCase()
}

/** A line written as a heading in bold: `**Steps**`, `__Steps:__`. */
const BOLD_LINE = /^(\*\*|__)(.+?)\1[ \t]*[:.]?$/
/** A heading run into its paragraph: `**Steps:** Sit down.` */
const RUN_IN = /^(\*\*|__)(.+?)\1[ \t]*[:.]?[ \t]+(\S.*)$/

/**
 * A draft laid under a template's headings (the frame of `templateFrame`): each heading as the
 * template writes it, once, whatever the model made of it (`**Steps:**`, `### steps`, a run-in
 * bold, a heading written twice); prose before the first heading goes under it. The one shape of a
 * draft under a frame, for the page while it streams and for what lands, so the two never differ.
 *
 * `after`: what the scene already holds before this text (a draft resumed): its headings are not
 * written again. `open`: the text is still coming, so a last line that may yet become a heading is
 * held back, and no missing heading is added; once it is whole, the headings the model left out are
 * added back, empty, where they belong, so the writer's frame is never lost.
 */
export function layUnder(
  frame: FrameHeading[],
  text: string,
  o: { after?: string; open?: boolean } = {},
): string {
  const keys = frame.map((f) => foldHeading(f.text))
  const used = new Set<number>()
  for (const l of (o.after ?? '').split('\n')) {
    const m = ATX.exec(l.trim())
    const j = m ? keys.indexOf(foldHeading(m[2]!)) : -1
    if (j >= 0) used.add(j)
  }
  const line = (j: number) => `${'#'.repeat(frame[j]!.level)} ${frame[j]!.text}`
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const out: { text: string; at?: number }[] = []
  let prose = !!(o.after ?? '').trim()
  const put = (j: number) => {
    used.add(j)
    if (out.length && out.at(-1)!.text) out.push({ text: '' })
    out.push({ text: line(j), at: j })
    out.push({ text: '' })
  }
  for (const [i, raw] of lines.entries()) {
    const l = raw.trim()
    // The line still being written may yet be a heading: `#`, `## Ste`, `**Ste`.
    if (o.open && i === lines.length - 1 && l) {
      const k = foldHeading(l)
      if (
        /^#{1,6}([ \t]|$)/.test(l) ||
        (/^(\*{1,2}|_{1,2})/.test(l) && keys.some((x) => x.startsWith(k)))
      )
        break
    }
    const atx = ATX.exec(l)
    const bold = atx ? null : BOLD_LINE.exec(l)
    const run = atx || bold ? null : RUN_IN.exec(l)
    const name = atx?.[2] ?? bold?.[2] ?? run?.[2]
    const j = name ? keys.indexOf(foldHeading(name)) : -1
    if (j >= 0) {
      if (!used.has(j)) put(j)
      prose = true
      if (run) out.push({ text: run[3]! })
      continue
    }
    if (l && !prose && !atx) {
      if (!used.has(0)) put(0)
      prose = true
    }
    if (l) prose = true
    if (!l && out.length && !out.at(-1)!.text) continue
    out.push({ text: raw })
  }
  if (!o.open)
    for (let j = 0; j < frame.length; j++) {
      if (used.has(j)) continue
      const at = out.findIndex((x) => x.at !== undefined && x.at > j)
      const add = [{ text: line(j), at: j }, { text: '' }]
      if (at < 0) {
        if (out.length && out.at(-1)!.text) out.push({ text: '' })
        out.push(...add)
      } else out.splice(at, 0, ...add)
      used.add(j)
    }
  return out
    .map((x) => x.text)
    .join('\n')
    .replace(/^\n+|\s+$/g, '')
}

/**
 * A body with no words of the writer's: empty, or only a template's prompts and empty headings.
 * The one test of "this scene holds no prose", for every part of Shiro that drafts or reads scenes.
 */
export const unwritten = (body: string): boolean =>
  !stripPrompts(body).trim() || !!templateHeadings(body)

/** The prompts left in a body, in order. */
export function promptsIn(body: string): string[] {
  if (!body.includes('%%?')) return []
  return paragraphs(body).flatMap((p) => promptOf(p) ?? [])
}

/**
 * A template's body as it goes into a new scene or note: each blockquote paragraph becomes a
 * prompt, its variables are filled in (`fillVariables`), and other text stays as it is.
 */
export function renderTemplateBody(body: string, vars: Partial<TemplateVariables> = {}): string {
  const filled = fillVariables(body, vars)
  const out: string[] = []
  for (const p of paragraphs(filled)) {
    const lines = p.split('\n')
    if (lines.every((l) => /^\s*>/.test(l) || !l.trim())) {
      // A blockquote: one prompt per paragraph inside it (`>` alone separates them).
      const inner = lines.map((l) => l.replace(/^\s*>\s?/, '')).join('\n')
      for (const q of inner.split(/\n[ \t]*\n/)) if (q.trim()) out.push(promptMarkdown(q))
    } else if (p.trim()) out.push(p.trim())
  }
  return out.length ? `${out.join('\n\n')}\n` : ''
}

/**
 * A scene's text as a template (Save as template): headings stay, each paragraph becomes a prompt
 * holding its text, and prompts stay prompts. Footnote definitions and private notes are left out.
 */
export function bodyToTemplate(body: string): string {
  const out: string[] = []
  for (const raw of paragraphs(body)) {
    const p = raw.trim()
    if (!p || /^\[\^[^\]]+\]:/.test(p)) continue
    const q = promptOf(p)
    if (q !== null) out.push(`> ${q}`)
    else if (/^#{1,6}\s/.test(p) || p === '***' || p === '---') out.push(p)
    else {
      const text = p
        .replace(/%%[\s\S]*?%%/g, '')
        .replace(/\[\^[^\]]+\]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
      if (text) out.push(`> ${text}`)
    }
  }
  return out.length ? `${out.join('\n\n')}\n` : ''
}

/**
 * A line a template's body may hold besides its prompts: a heading, a scene break, a Fountain
 * synopsis (`= What the scene must do`), a private note, or a variable alone.
 */
const NOT_TEXT = /^\s*(?:>.*|#{1,6}\s.*|%%.*%%|\*\*\*|---|\{\{[^}]+\}\})?\s*$/
/**
 * A Fountain synopsis line: a script's, plain text in prose (docs/templates/README.md, “No text”).
 */
const SYNOPSIS_LINE = /^\s*=\s.*$/

/**
 * The writer's text in a body: each paragraph with a line that is neither a prompt (a blockquote in
 * a template's Markdown, `%%? %%` in a scene's) nor a heading, a scene break, a Fountain synopsis
 * or a private note. A book template holds none (docs/templates/README.md, “No text”): its scenes
 * are prompts and headings.
 */
export function textParagraphs(body: string, o: { script?: boolean } = { script: true }): string[] {
  const allowed = (l: string) => NOT_TEXT.test(l) || (!!o.script && SYNOPSIS_LINE.test(l))
  return paragraphs(body)
    .map((p) => p.trim())
    .filter((p) => p && promptOf(p) === null && !p.split('\n').every(allowed))
}

/**
 * A template's body with each paragraph of text made a prompt holding it (`textParagraphs`), so a
 * book template saved with it holds no text and loses none of it; the rest as it is.
 */
export function promptedBody(body: string, o: { script?: boolean } = { script: true }): string {
  const text = new Set(textParagraphs(body, o))
  if (!text.size) return body
  return paragraphs(body)
    .map((p) =>
      text.has(p.trim())
        ? p
            .trim()
            .split('\n')
            .map((l) => `> ${l.replace(/^\s*>\s?/, '')}`.trimEnd())
            .join('\n')
        : p,
    )
    .join('\n\n')
}

// ---------------------------------------------------------------- the scene's plan

/**
 * A tip of a scene's plan (docs/templates, “The scene's plan”): advice or a question a template or
 * a beat card leaves for the scene, kept in its front matter (`tips`), never in its text. The
 * writer ticks it off (`done`), answers a question (`answer`) or deletes it.
 */
export interface SceneTip {
  text: string
  done?: boolean
  answer?: string
}

/** The tips a scene's front matter holds, in order. */
export function tipsOf(meta: Record<string, unknown>): SceneTip[] {
  const raw = meta.tips
  if (!Array.isArray(raw)) return []
  return raw.flatMap((x): SceneTip[] => {
    if (typeof x === 'string') return x.trim() ? [{ text: x.trim() }] : []
    if (!x || typeof x !== 'object') return []
    const o = x as Record<string, unknown>
    const text = typeof o.text === 'string' ? o.text.trim() : ''
    if (!text) return []
    return [
      {
        text,
        ...(o.done === true ? { done: true } : {}),
        ...(typeof o.answer === 'string' && o.answer.trim() ? { answer: o.answer } : {}),
      },
    ]
  })
}

/** The tips as front matter; none, and the key goes. */
export function tipsMeta(tips: SceneTip[]): SceneTip[] | undefined {
  return tips.length ? tips.map((t) => ({ ...t })) : undefined
}

/**
 * A tip's kind and what it says, split at its colon (“Trap: a meeting that could happen to
 * anyone.”): the kind is a short phrase before it, never a sentence. A tip without one is all text.
 */
export function tipParts(text: string): { kind: string; rest: string } {
  const m = /^([^:.?!,]{1,24}?)\s?[:：]\s+(.+)$/s.exec(text)
  return m ? { kind: m[1]!.trim(), rest: m[2]! } : { kind: '', rest: text }
}

/** A tip that asks for an answer: a question (“Where are they, and why?”). */
export const isQuestion = (t: Pick<SceneTip, 'text'>): boolean => /[?？]\s*$/.test(t.text)

/** The tips still open: not ticked off. */
export const openTips = (meta: Record<string, unknown>): SceneTip[] =>
  tipsOf(meta).filter((t) => !t.done)

/**
 * A scene as a template makes it (docs/templates, “The scene's plan”): the prompts its body would
 * hold become the plan's tips, after any it has, and its text keeps only the writer's words; the
 * template's line for the scene (`brief`) is written in as its aim, the description, unless it has
 * one. The brief stays as made, so Save project as template tells the template's aim from the
 * writer's.
 */
export function plannedScene(
  body: string,
  meta: Record<string, unknown>,
): { body: string; meta: Record<string, unknown> } {
  const out: Record<string, unknown> = { ...meta }
  const lifted = promptsIn(body).map((text): SceneTip => ({ text }))
  if (lifted.length) out.tips = [...tipsOf(meta), ...lifted]
  const brief = typeof out.brief === 'string' ? out.brief.trim() : ''
  if (brief && !(typeof out.synopsis === 'string' && out.synopsis.trim())) out.synopsis = brief
  const text = stripPrompts(body).trim()
  return { body: lifted.length ? (text ? `${text}\n` : '') : body, meta: out }
}

/**
 * The open tips as the AI reads them, one a line: what the template advises, and a question with
 * the writer's answer after it. Tips ticked off are heeded, and left out.
 */
export function tipsText(meta: Record<string, unknown>): string {
  return openTips(meta)
    .map((x) => `- ${x.text}${x.answer?.trim() ? ` ${x.answer.trim()}` : ''}`)
    .join('\n')
}
