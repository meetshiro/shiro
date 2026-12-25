import { z } from 'zod'
import { isHidden, type Book } from './book'
import {
  isLoose,
  OUTLINE_MAX_CHAPTERS,
  OUTLINE_MAX_SCENES,
  outlineKnown,
  outlineText,
  readOutline,
  type OutlineIdea,
  type OutlineScene,
} from './ideas'
import { writtenIn } from './spelling'
import { fail, ok, tool } from './toolkit'

/**
 * The outline Shiro proposes on the Board (docs/board, "Outline"): chapters and scenes shown as
 * dashed cards that the writer keeps or lets go. Nothing is written into the book by the tool; the
 * app holds the outline until the writer keeps it, and the chat changes it by sending it again.
 */
export interface OutlineHost {
  /** The outline waiting on the Board, not kept yet; null when there is none. */
  current(): OutlineIdea | null
  /** Shows this outline on the Board, in place of the one waiting. */
  show(o: OutlineIdea): void
  /**
   * Whether the outline changed since this conversation last had it (the writer edited it, or
   * another change landed): a whole outline sent now is built on an old one, and is refused.
   */
  moved?(): boolean
  /** This conversation has just been given the outline as it now stands. */
  seen?(): void
}

/** What the chat is told about the outline waiting on the Board, or null when there is none. */
export function waitingOutline(host: OutlineHost | undefined): string | null {
  const o = host?.current()
  if (!o?.chapters.length) return null
  host?.seen?.()
  const text = `An outline you proposed waits on the Board as dashed cards, not kept by the writer yet. To change part of it (rename, edit a scene, add, remove, move, merge), call outline_change; send the whole outline again with the outline tool only for a large change:\n${outlineText(o)}`
  if (!o.fields?.length) return text
  // Shiro's own ratings go in with the outline unless the writer asks to drop them.
  const own = o.fields.map((f) => `- ${f.key} (${f.name})${f.help ? `: ${f.help}` : ''}`)
  return `${text}\nRatings you proposed for this book, 1 to 10, on its cards and kept with the outline:\n${own.join('\n')}\nKeep their values on every scene when you change the outline. To drop one the writer does not want, use outline_change with drop_rating.`
}

const count = (o: OutlineIdea) => o.chapters.reduce((n, c) => n + c.scenes.length, 0)

const outline = tool({
  name: 'outline',
  description:
    'Proposes an outline of the book on the Board: parts if the book has them, chapters with their scenes (sections outside fiction), each with a synopsis, shown as dashed cards the writer keeps or lets go. Nothing is written into the book until they keep it. Use it when the writer asks for an outline or a plan of chapters, or for a large change to the outline waiting on the Board: send the whole outline, changed where they asked and the same elsewhere. For a small change (rename, edit a scene, add, remove, move or merge) use outline_change instead. To put chapters, parts or scenes in the book itself, as when the writer asks to add them to the Board, use structure instead. Before a first outline of a book with no chapters, if the writer has not said whether it is in parts, ask them once with ask: parts with chapters, or chapters only. Outline in the book\'s language: by default between 8 and 24 chapters, each with a short title of its own (no number and no "Chapter 3:" before it: Shiro numbers the chapters) and one to four scenes; give each a short title and a synopsis of one or two sentences (in fiction who, what they want, what changes; outside fiction what it explains and what the reader comes away with). A short piece with no chapters (a short story, an essay) gets one chapter with an empty title: its scenes go in the book outside any chapter; a title makes it a chapter again. For a book in parts, give each chapter its part\'s name in part, the same for every chapter of that part, and never put the part in the chapter\'s title (title "A tractor for the mind", part "Part I: Demystifying the machine"). Give each scene what the book uses, as a scene made by hand has it: a label from its labels where one fits, the point of view character, the cast in it, where it happens, its plotline when the book has several, and the book’s own properties (ratings such as tension) by key. Build it on what the writer said and keep their names; invent only what a first outline needs. Chapters the book already has stay as they are: the outline comes after them. Say in your reply, in a sentence or two, what you proposed.',
  schema: z.object({
    chapters: z
      .array(
        z.object({
          title: z
            .string()
            .describe(
              'The chapter’s own title, without its part or its number. Empty for the first only: its scenes go in the book without a chapter.',
            ),
          part: z
            .string()
            .optional()
            .describe(
              'The part the chapter is in, the same for each chapter of it; none outside parts.',
            ),
          scenes: z
            .array(
              z.object({
                title: z.string(),
                synopsis: z.string(),
                beat: z
                  .string()
                  .optional()
                  .describe(
                    "The book structure's beat this scene carries, by its name; each beat once. Keep the beats of the outline waiting.",
                  ),
                card: z
                  .string()
                  .optional()
                  .describe('The beat card this scene is, as the outline waiting gives it.'),
                template: z
                  .string()
                  .optional()
                  .describe('The section template, as the outline waiting gives it.'),
                pov: z
                  .string()
                  .optional()
                  .describe(
                    "Whose point of view it is told from, from the book's cast; as the outline waiting gives them. Keep the turns of point of view.",
                  ),
                label: z
                  .string()
                  .optional()
                  .describe("Its label, one of the book's labels, when one fits."),
                cast: z
                  .array(z.string())
                  .optional()
                  .describe('The other characters of the book’s cast in it, by name.'),
                place: z.string().optional().describe('Where it happens, in a few words.'),
                plotline: z
                  .string()
                  .optional()
                  .describe("The plotline it moves forward most, one of the book's."),
                props: z
                  .array(z.object({ key: z.string(), value: z.string() }))
                  .optional()
                  .describe(
                    "The book's own properties for it, by key (fields tool): a rating 1 to 10, a list's choice, true for a checkbox.",
                  ),
              }),
            )
            .max(OUTLINE_MAX_SCENES),
        }),
      )
      .min(1)
      .max(OUTLINE_MAX_CHAPTERS),
  }),
  async run(i, ctx) {
    if (!ctx.outline)
      return fail(
        'The outline can only be shown on the Board, in the app. Write it in your reply instead.',
        'Outline: not in the app',
      )
    // Built on an outline that has moved on since (the writer's edit, another change): sending it
    // would undo that. The model is given the outline as it is now, to build on.
    if (ctx.outline.moved?.()) {
      const now = ctx.outline.current()
      ctx.outline.seen?.()
      return fail(
        `Not changed: the outline changed since you read it, and this whole outline would undo that. It is now:\n${now ? outlineText(now) : '(no outline)'}\nMake your change on it with outline_change, or send the whole outline again built on this one.`,
        'Outline: changed meanwhile, not sent',
      )
    }
    // Properties come as key and value pairs: a tool's schema has no map.
    const sent = {
      chapters: i.chapters.map((c) => ({
        ...c,
        scenes: c.scenes.map(({ props, ...s }) => ({ ...s, ...propsOf(props) })),
      })),
    }
    const o = readOutline(sent, 1, toolKnown(ctx.book, ctx.outline.current()), true)
    if (!o)
      return fail(
        'Each chapter needs a title (the first one may have none); each scene a title or a synopsis.',
      )
    // Shiro's own properties stay with the outline while it still gives them values: an outline
    // sent without one's values drops it, as the writer asked.
    const fields = (ctx.outline.current()?.fields ?? []).filter((f) =>
      o.chapters.some((c) => c.scenes.some((s) => s.props?.[f.key] !== undefined)),
    )
    ctx.outline.show(fields.length ? { ...o, fields } : o)
    const scenes = count(o)
    const chapters = o.chapters.filter((c) => !isLoose(c)).length
    const size = chapters
      ? `${chapters} chapter${chapters === 1 ? '' : 's'}, ${scenes} scene${scenes === 1 ? '' : 's'}`
      : `${scenes} scene${scenes === 1 ? '' : 's'} without a chapter`
    return ok(
      `The outline is on the Board as dashed cards: ${size}, in ${hint(ctx.book)}. Nothing is in the book until the writer keeps it. Tell them in a sentence or two what you proposed; they can ask you for changes here.`,
      `Outlined ${size} on the Board`,
    )
  },
})

/** Properties as the tool's schema has them (key and value pairs), as the outline holds them. */
const propsOf = (props?: { key: string; value: string }[]) =>
  props ? { props: Object.fromEntries(props.map((p) => [p.key, p.value])) } : {}

type Chapter = OutlineIdea['chapters'][number]
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * One small change to the outline waiting, by title: a comment that renames a chapter no longer
 * sends every scene back, and what it does not touch cannot drift.
 */
const change = z.object({
  action: z.enum([
    'rename_chapter',
    'edit_scene',
    'add_scene',
    'add_chapter',
    'remove_scene',
    'remove_chapter',
    'move_scene',
    'move_chapter',
    'merge_chapters',
    'drop_rating',
  ]),
  chapter: z
    .string()
    .optional()
    .describe(
      'The chapter, by its title as the outline waiting gives it ("" for the scenes outside chapters). rename_chapter, remove_chapter, move_chapter, merge_chapters (the one kept): the chapter changed. add_scene: the chapter it goes in. edit_scene, remove_scene, move_scene: the scene’s chapter, needed only when two scenes share its title.',
    ),
  number: z
    .number()
    .int()
    .optional()
    .describe('Only when two chapters share a title: the number of the one meant, as listed.'),
  scene: z
    .string()
    .optional()
    .describe('edit_scene, remove_scene, move_scene: the scene, by its title.'),
  to: z
    .string()
    .optional()
    .describe(
      'move_scene: the chapter it goes to, by title. merge_chapters: the chapter merged into `chapter`, its scenes after that one’s; it goes.',
    ),
  after: z
    .string()
    .optional()
    .describe(
      'add_scene, move_scene: the scene it goes after, by title, in its new chapter. add_chapter, move_chapter: the chapter it goes after, by title. Without it (and without first), at the end.',
    ),
  first: z.boolean().optional().describe('At the start of its chapter, or of the outline.'),
  title: z
    .string()
    .optional()
    .describe(
      'rename_chapter, add_chapter: the chapter’s new title (no number). add_scene, edit_scene: the scene’s title. merge_chapters: the merged chapter’s title, when it changes.',
    ),
  synopsis: z.string().optional().describe('add_scene, edit_scene: the scene’s synopsis.'),
  part: z
    .string()
    .optional()
    .describe('add_chapter, rename_chapter: the part the chapter is in, in a book in parts.'),
  rating: z
    .string()
    .optional()
    .describe('drop_rating: a rating you proposed, by its key or name; it leaves every scene.'),
  beat: z.string().optional(),
  pov: z.string().optional(),
  label: z.string().optional(),
  cast: z.array(z.string()).optional(),
  place: z.string().optional(),
  plotline: z.string().optional(),
  props: z
    .array(z.object({ key: z.string(), value: z.string() }))
    .optional()
    .describe("The book's own properties for the scene, by key, as for the outline tool."),
})
type Change = z.infer<typeof change>

/** A change that cannot be made: said to the model as it is, nothing of the call applied. */
class Miss extends Error {}

/** Applies small changes in order to the outline as it now stands. */
function applyChanges(o: OutlineIdea, list: Change[], clean: (s: OutlineScene) => OutlineScene) {
  const chapters: Chapter[] = o.chapters.map((c) => ({ ...c, scenes: [...c.scenes] }))
  let fields = o.fields ?? []
  const names = () =>
    chapters.map((c, i) => (isLoose(c) ? '(no chapter)' : `${i + 1}. ${c.title}`)).join('; ')
  const chapterAt = (ref: string | undefined, number?: number, what = 'chapter'): number => {
    if (ref === undefined) throw new Miss(`Give the ${what}, by its title.`)
    const all = chapters.flatMap((c, i) => (same(c.title, ref) ? [i] : []))
    if (all.length > 1 && number !== undefined && all.includes(number - 1)) return number - 1
    if (all.length > 1)
      throw new Miss(`Several chapters are called "${ref}": give the number of the one meant.`)
    if (!all.length)
      throw new Miss(`No chapter "${ref}" in the outline waiting. Its chapters: ${names()}.`)
    return all[0]!
  }
  const sceneAt = (ref: string | undefined, chapter?: string, number?: number) => {
    if (ref === undefined) throw new Miss('Give the scene, by its title.')
    const within = chapter !== undefined ? [chapterAt(chapter, number)] : chapters.map((_, i) => i)
    const all = within.flatMap((ci) =>
      chapters[ci]!.scenes.flatMap((s, si) => (same(s.title, ref) ? [{ ci, si }] : [])),
    )
    if (all.length > 1)
      throw new Miss(`Several scenes are called "${ref}": give the chapter of the one meant.`)
    if (!all.length)
      throw new Miss(
        `No scene "${ref}"${chapter !== undefined ? ` in chapter "${chapter}"` : ''} in the outline waiting.`,
      )
    return all[0]!
  }
  /** Where a scene goes in chapter `ci`: after `after`, first, or at the end. */
  const slot = (ci: number, c: Change) => {
    const scenes = chapters[ci]!.scenes
    if (c.first) return 0
    if (c.after === undefined) return scenes.length
    const i = scenes.findIndex((s) => same(s.title, c.after!))
    if (i < 0)
      throw new Miss(`No scene "${c.after}" in chapter "${chapters[ci]!.title}" to go after.`)
    return i + 1
  }
  /** Where a chapter goes: after `after`, first (after scenes outside chapters), or at the end. */
  const chapterSlot = (c: Change) => {
    const start = isLoose(chapters[0]) ? 1 : 0
    if (c.first) return start
    if (c.after === undefined) return chapters.length
    return Math.max(start, chapterAt(c.after, undefined, 'chapter to go after') + 1)
  }
  const room = (ci: number, n = 1) => {
    if (chapters[ci]!.scenes.length + n > OUTLINE_MAX_SCENES)
      throw new Miss(`A chapter holds at most ${OUTLINE_MAX_SCENES} scenes.`)
  }
  const fieldsOf = (c: Change): Partial<OutlineScene> => ({
    ...(c.title !== undefined ? { title: c.title } : {}),
    ...(c.synopsis !== undefined ? { synopsis: c.synopsis } : {}),
    ...(c.beat !== undefined ? { beat: c.beat } : {}),
    ...(c.pov !== undefined ? { pov: c.pov } : {}),
    ...(c.label !== undefined ? { label: c.label } : {}),
    ...(c.cast !== undefined ? { cast: c.cast } : {}),
    ...(c.place !== undefined ? { place: c.place } : {}),
    ...(c.plotline !== undefined ? { plotline: c.plotline } : {}),
  })
  const done: string[] = []
  for (const c of list) {
    if (c.action === 'rename_chapter') {
      const ci = chapterAt(c.chapter, c.number)
      const title = (c.title ?? '').trim()
      if (!title && ci > 0) throw new Miss('Only the first chapter may have no title.')
      chapters[ci] = {
        ...chapters[ci]!,
        title,
        ...(c.part !== undefined ? { part: c.part.trim() } : {}),
      }
      if (!chapters[ci]!.part) delete chapters[ci]!.part
      done.push(`renamed chapter ${ci + 1}`)
    } else if (c.action === 'edit_scene') {
      const { ci, si } = sceneAt(c.scene, c.chapter, c.number)
      const was = chapters[ci]!.scenes[si]!
      const props = c.props ? { ...was.props, ...propsOf(c.props).props } : was.props
      chapters[ci]!.scenes[si] = clean({ ...was, ...fieldsOf(c), ...(props ? { props } : {}) })
      done.push(`changed “${was.title}”`)
    } else if (c.action === 'add_scene') {
      const ci = chapterAt(c.chapter, c.number)
      room(ci)
      const s = clean({ title: '', synopsis: '', ...fieldsOf(c), ...propsOf(c.props) })
      if (!s.title && !s.synopsis) throw new Miss('A new scene needs a title or a synopsis.')
      chapters[ci]!.scenes.splice(slot(ci, c), 0, s)
      done.push(`added “${s.title}”`)
    } else if (c.action === 'add_chapter') {
      const title = (c.title ?? '').trim()
      if (!title) throw new Miss('A new chapter needs a title.')
      if (chapters.length >= OUTLINE_MAX_CHAPTERS)
        throw new Miss(`An outline holds at most ${OUTLINE_MAX_CHAPTERS} chapters.`)
      const part = c.part?.trim()
      chapters.splice(chapterSlot(c), 0, { title, ...(part ? { part } : {}), scenes: [] })
      done.push(`added chapter “${title}”`)
    } else if (c.action === 'remove_scene') {
      const { ci, si } = sceneAt(c.scene, c.chapter, c.number)
      const [gone] = chapters[ci]!.scenes.splice(si, 1)
      done.push(`removed “${gone!.title}”`)
    } else if (c.action === 'remove_chapter') {
      const ci = chapterAt(c.chapter, c.number)
      if (chapters.length === 1) throw new Miss('The outline keeps at least one chapter.')
      chapters.splice(ci, 1)
      done.push(`removed chapter ${ci + 1}`)
    } else if (c.action === 'move_scene') {
      const { ci, si } = sceneAt(c.scene, c.chapter, c.number)
      const to = chapterAt(c.to, undefined, 'chapter it goes to')
      if (to !== ci) room(to)
      const [s] = chapters[ci]!.scenes.splice(si, 1)
      chapters[to]!.scenes.splice(slot(to, c), 0, s!)
      done.push(`moved “${s!.title}”`)
    } else if (c.action === 'move_chapter') {
      const ci = chapterAt(c.chapter, c.number)
      if (isLoose(chapters[ci])) throw new Miss('The scenes outside chapters stay first.')
      const [was] = chapters.splice(ci, 1)
      const at = chapterSlot(c)
      // In a book in parts it joins the part of the chapter it lands after (the next one's, at
      // the start), as a move on the sheet does: kept by its part's name, it would go back.
      const by = chapters[at - 1] ?? chapters[at]
      const moved: Chapter = { ...was! }
      if (chapters.some((x) => x.part)) {
        if (by?.part) moved.part = by.part
        else delete moved.part
      }
      chapters.splice(at, 0, moved)
      done.push(`moved chapter “${moved.title}”`)
    } else if (c.action === 'drop_rating') {
      const ref = c.rating ?? ''
      const f = fields.find((x) => same(x.key, ref) || same(x.name, ref))
      if (!f)
        throw new Miss(
          `No rating "${ref}" proposed. Yours: ${fields.map((x) => x.name).join(', ') || 'none'}.`,
        )
      fields = fields.filter((x) => x !== f)
      for (const ch of chapters)
        ch.scenes = ch.scenes.map((s) => {
          if (s.props?.[f.key] === undefined) return s
          const { props, ...rest } = s
          const left = Object.fromEntries(Object.entries(props).filter(([k]) => k !== f.key))
          return Object.keys(left).length ? { ...rest, props: left } : rest
        })
      done.push(`dropped the rating “${f.name}”`)
    } else {
      const ci = chapterAt(c.chapter, c.number)
      const from = chapterAt(c.to, undefined, 'chapter merged in')
      if (from === ci) throw new Miss('Merge two different chapters.')
      room(ci, chapters[from]!.scenes.length)
      const into = chapters[ci]!
      const merged = chapters[from]!.title
      const title = c.title?.trim()
      chapters[ci] = {
        ...into,
        ...(title ? { title } : {}),
        scenes: [...into.scenes, ...chapters[from]!.scenes],
      }
      chapters.splice(from, 1)
      done.push(`merged “${merged}” into “${into.title}”`)
    }
  }
  return { chapters, fields, done }
}

const outlineChange = tool({
  name: 'outline_change',
  description:
    'Small changes to the outline waiting on the Board, made on it as it stands now, the writer’s own edits included: rename a chapter, edit a scene (its title, synopsis or details), add a scene or a chapter, remove one, move a scene to another place or chapter, move a chapter, merge two chapters, drop a rating you proposed. Name chapters and scenes by their titles. The changes are made in order, all or none: when one cannot be found, nothing changes and you are told why. Use it for any change smaller than a new outline; use the outline tool only to send a whole new outline. Say in your reply, in a sentence, what you changed.',
  schema: z.object({ changes: z.array(change).min(1).max(40) }),
  async run(i, ctx) {
    if (!ctx.outline)
      return fail(
        'The outline can only be changed on the Board, in the app. Say the change in your reply instead.',
        'Outline: not in the app',
      )
    const now = ctx.outline.current()
    if (!now?.chapters.length)
      return fail('No outline waits on the Board. Propose one with the outline tool.')
    const known = toolKnown(ctx.book, now)
    // A scene's details as the outline tool reads them: the book's names, beats and properties.
    const clean = (s: OutlineScene): OutlineScene => {
      const read = readOutline({ chapters: [{ title: 'x', scenes: [s] }] }, 1, known, true)
      return read?.chapters[0]?.scenes[0] ?? s
    }
    let made: ReturnType<typeof applyChanges>
    try {
      made = applyChanges(now, i.changes, clean)
    } catch (e) {
      if (e instanceof Miss)
        return fail(`Nothing changed: ${e.message}`, 'Outline: a change not found')
      throw e
    }
    ctx.outline.show({
      chapters: made.chapters,
      ...(made.fields.length ? { fields: made.fields } : {}),
    })
    return ok(
      `Changed the outline on the Board: ${made.done.join(', ')}. Nothing is in the book until the writer keeps it.`,
      `Changed the outline: ${made.done.join(', ')}`,
    )
  },
})

/**
 * What the tool may name: the book structure's beats, and the cards, templates and points of view
 * the outline waiting already carries, so a change keeps them.
 */
function toolKnown(b: Book, waiting: OutlineIdea | null) {
  const scenes = waiting?.chapters.flatMap((c) => c.scenes) ?? []
  const cards = [...new Set(scenes.flatMap((s) => (s.card ? [s.card] : [])))]
  const templates = [...new Set(scenes.flatMap((s) => (s.template ? [s.template] : [])))]
  const povs = [...new Set(scenes.flatMap((s) => (s.pov ? [s.pov] : [])))]
  const known = outlineKnown(b)
  // Shiro's own properties on the outline waiting, not kept yet: a change keeps their values.
  const fields = [...(known.fields ?? []), ...(waiting?.fields ?? [])]
  return {
    ...known,
    ...(fields.length ? { fields } : {}),
    ...(cards.length ? { cards } : {}),
    ...(templates.length ? { templates } : {}),
    ...(povs.length > 1 ? { povs } : {}),
  }
}

/** The book's language, and how many scenes it already has, for the tool's answer. */
function hint(b: Book): string {
  const scenes = b.vault.scenes().filter((s) => !isHidden(b, s.id)).length
  return `${writtenIn(b.vault.project)}, after the ${scenes} scene${scenes === 1 ? '' : 's'} the book has`
}

export const OUTLINE_TOOLS = [outline, outlineChange] as const
/** The outline tools' names: offered only where an outline waits to be shown (`OutlineHost`). */
export const OUTLINE_TOOL_NAMES: readonly string[] = OUTLINE_TOOLS.map((t) => t.name)
/**
 * A comment on With AI's outline: the outline tools and the reading tools, nothing that changes
 * the book behind the sheet.
 */
export const OUTLINE_COMMENT_TOOLS: readonly string[] = [
  ...OUTLINE_TOOL_NAMES,
  'read',
  'search',
  'count',
]
