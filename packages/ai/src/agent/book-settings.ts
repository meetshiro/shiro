import { langOf } from '@shiro/core'
import {
  AUDIENCES,
  BOOK_FORMATS,
  CHAPTER_NUMBERS,
  CHAPTER_WORDS,
  GENRES,
  SCENE_WORDS,
  SHAPES,
  World,
  activeProcess,
  audiencesFor,
  bookOf,
  builtinStructures,
  markStep,
  mergeStructures,
  processesFor,
  projectStructures,
  skillStructure,
  readPublish,
  saveBook,
  saveChapterNumbers,
  saveNames,
  setBookStructure,
  setDefaultSceneStructure,
  startProcess,
  stepState,
  stopProcess,
  structureBeatsOf,
  type Audience,
  type AvailableStructure,
  type BookFormat,
  type BookSettings,
  type BookStructure,
  type ChapterNumbers,
  type ChapterWord,
  type SceneStructure,
  type SceneWord,
  type Shape,
  type WorldRoot,
  ownChapterWord,
} from '@shiro/core'
import { z } from 'zod'
import { approved, fail, needConfirm, ok } from './toolkit'
import type { ToolCtx, ToolResult } from './tools'

/**
 * The book tool's writes (docs/book, docs/structures): what the book is, as Settings › Book and
 * Settings › Notebook save it, and its story structure, as Settings › Structure does. Both ask the
 * writer in Manual; removing or changing a structure that scenes carry beats of always asks.
 */

const AUTO = 'auto'
export const bookSetFields = {
  title: z
    .string()
    .optional()
    .describe("set: the book's title, as its cover and title page show it."),
  subtitle: z
    .string()
    .optional()
    .describe('set: the subtitle under the title (Publish › Details); empty for none.'),
  format: z
    .enum(BOOK_FORMATS as unknown as [BookFormat, ...BookFormat[]])
    .optional()
    .describe('set: how the text is laid out. Only prose has an editor so far.'),
  fiction: z.boolean().optional().describe('set: made up (true) or true (false). A genre sets it.'),
  genre: z
    .string()
    .optional()
    .describe(`set: a genre id (${GENRES.map((g) => g.id).join(', ')}), or none.`),
  shape: z
    .enum(SHAPES as unknown as [Shape, ...Shape[]])
    .optional()
    .describe('set: book (chapters follow on) or collection (they stand alone).'),
  audience: z
    .enum([...AUDIENCES, 'none'] as unknown as [string, ...string[]])
    .optional()
    .describe('set: who reads it, which sets the reading level; none for not set.'),
  notebook: z
    .string()
    .optional()
    .describe('set: what the Notebook is called; empty for the default (World or Research).'),
  chapter_word: z
    .string()
    .max(40)
    .optional()
    .describe(
      `set: what chapters are called: ${CHAPTER_WORDS.join(', ')}, any word of the writer's own in the book's language ("Lesson", "Day"; "Day {n}" or "第{n}課" puts the number inside), or auto to follow the book. Shiro names and numbers its chapters with it ("Lesson 3").`,
    ),
  scene_word: z
    .enum([...SCENE_WORDS, AUTO] as unknown as [string, ...string[]])
    .optional()
    .describe('set: what scenes are called; auto follows the book.'),
  chapter_numbers: z
    .enum(CHAPTER_NUMBERS as unknown as [ChapterNumbers, ...ChapterNumbers[]])
    .optional()
    .describe(
      'set: in a book with parts, chapters numbered through the book or from 1 in each part.',
    ),
  process: z
    .string()
    .optional()
    .describe('set: the process the book follows, by id or name (get lists them), or none.'),
  step: z.string().optional().describe("set: a step of the book's process, by id or name."),
  step_state: z
    .enum(['done', 'skipped', 'todo'])
    .optional()
    .describe('set, with step: tick it done or skipped, or todo to leave it to its own check.'),
  structure: z
    .string()
    .optional()
    .describe(
      'structure: the book structure to give the book, by id or name, or none to remove it. Leave out to list them.',
    ),
  scene_structure: z
    .string()
    .optional()
    .describe('structure: the scene structure every scene uses by default, or none.'),
}

type SetInput = { action: string } & {
  [K in keyof typeof bookSetFields]?: z.infer<(typeof bookSetFields)[K]>
}

const lower = (s: string) => s.trim().toLowerCase()
const isNone = (s: string) => ['', 'none', 'null'].includes(lower(s))

/** The processes the book can follow, and the steps of the one it follows, for `book get`. */
export function processesLine(ctx: ToolCtx): string {
  const v = ctx.book.vault
  const list = processesFor(v)
  return list.length ? `Processes: ${list.map((p) => `${p.name} [${p.id}]`).join(', ')}.` : ''
}

/** In Manual, the call waits for the writer; null: go ahead. */
function askInManual(ctx: ToolCtx, i: SetInput, question: string): ToolResult | null {
  return ctx.mode === 'manual' && !approved(ctx, 'book', i)
    ? needConfirm(ctx, 'book', i, question)
    : null
}

/** book set: each setting as the app's own pages save it. */
export async function bookSet(i: SetInput, ctx: ToolCtx): Promise<ToolResult> {
  const b = ctx.book
  const v = b.vault
  const now = bookOf(v.project, v.series)
  const next: Partial<BookSettings> = {}
  const said: string[] = []
  const title = i.title?.replace(/\s+/g, ' ').trim()
  if (i.title !== undefined) {
    if (!title) return fail('Give the new title.')
    said.push(`title “${title}”`)
  }
  const subtitle = i.subtitle?.replace(/\s+/g, ' ').trim()
  if (i.subtitle !== undefined) said.push(subtitle ? `subtitle “${subtitle}”` : 'no subtitle')
  if (i.format !== undefined) {
    if (i.format !== 'prose') return fail('Only prose has an editor so far.')
    next.format = i.format
    said.push(`format ${i.format}`)
  }
  if (i.genre !== undefined) {
    if (isNone(i.genre)) next.genre = null
    else {
      const g = GENRES.find((x) => x.id === lower(i.genre!))
      if (!g) return fail(`No genre "${i.genre}". Genres: ${GENRES.map((x) => x.id).join(', ')}.`)
      next.genre = g.id
    }
    if (!next.genre && !v.project.genre && typeof v.series?.genre === 'string' && v.series.genre)
      return fail('The series sets the genre; it is changed for the whole series.')
    said.push(`genre ${next.genre ?? 'none'}`)
  }
  if (i.fiction !== undefined) {
    const genre = next.genre !== undefined ? next.genre : now.genre
    if (genre)
      return fail(
        `The genre ${genre} sets whether the book is fiction. Set the genre to none first.`,
      )
    next.fiction = i.fiction
    said.push(i.fiction ? 'fiction' : 'non-fiction')
  }
  if (i.shape !== undefined) {
    next.shape = i.shape
    said.push(`shape ${i.shape}`)
  }
  if (i.audience !== undefined) {
    if (i.audience === 'none') next.audience = null
    else {
      const fiction = bookOf({ ...v.project, ...next }, v.series).fiction
      if (!audiencesFor(fiction).includes(i.audience as Audience))
        return fail(`${i.audience} readers are for non-fiction books only.`)
      next.audience = i.audience as Audience
    }
    said.push(`readers ${i.audience}`)
  }
  if (i.notebook !== undefined) {
    const n = i.notebook.trim()
    next.notebook = n && !['world', 'research'].includes(lower(n)) ? n : null
    said.push(`Notebook name ${next.notebook ?? 'default'}`)
  }
  const names: { chapter?: ChapterWord | string | null; scene?: SceneWord | null } = {}
  if (i.chapter_word !== undefined) {
    const w = i.chapter_word.trim()
    const builtIn = (CHAPTER_WORDS as readonly string[]).includes(lower(w))
    if (lower(w) !== AUTO && !builtIn && !ownChapterWord(w))
      return fail('Give chapter_word as a word of at most 40 characters, with {n} once at most.')
    names.chapter =
      lower(w) === AUTO ? null : builtIn ? (lower(w) as ChapterWord) : ownChapterWord(w)
    said.push(`chapters called ${w}`)
  }
  if (i.scene_word !== undefined) {
    names.scene = i.scene_word === AUTO ? null : (i.scene_word as SceneWord)
    said.push(`scenes called ${i.scene_word}`)
  }
  if (i.chapter_numbers !== undefined) said.push(`chapters numbered by ${i.chapter_numbers}`)
  const processes = processesFor(v)
  let process: (typeof processes)[number] | null | undefined
  if (i.process !== undefined) {
    if (isNone(i.process)) process = null
    else {
      process = processes.find(
        (p) => p.id === lower(i.process!) || lower(p.name) === lower(i.process!),
      )
      if (!process)
        return fail(
          `No process "${i.process}". Processes: ${processes.map((p) => `${p.name} [${p.id}]`).join(', ')}.`,
        )
    }
    said.push(`process ${process?.name ?? 'none'}`)
  }
  let step: string | null = null
  if (i.step !== undefined || i.step_state !== undefined) {
    const a = process ? { def: process } : process === null ? null : activeProcess(v)
    if (!a) return fail('The book follows no process. Set one with process first.')
    if (!i.step || !i.step_state) return fail('Give the step and its state: done, skipped or todo.')
    const s = a.def.steps.find((x) => x.id === lower(i.step!) || lower(x.name) === lower(i.step!))
    if (!s)
      return fail(
        `${a.def.name} has no step "${i.step}". Its steps: ${a.def.steps.map((x) => x.name).join(', ')}.`,
      )
    step = s.id
    said.push(`${s.name} ${i.step_state}`)
  }
  if (!said.length) return fail('Give a setting to change. get shows them.')
  const what = said.join(', ')
  const wait = askInManual(ctx, i, `Change the book's settings: ${what}?`)
  if (wait) return wait
  if (i.subtitle !== undefined) {
    const publish = { ...readPublish(v.project) }
    if (subtitle) publish.subtitle = subtitle
    else delete publish.subtitle
    await v.saveProject({ publish })
  }
  if (title && title !== v.project.title) await v.saveProject({ title })
  // The project list, the app's header and the Publish page follow the project file.
  if (title || i.subtitle !== undefined) await ctx.renamed?.(v.project.title)
  if (Object.keys(next).length) {
    const { moved } = await saveBook(v, next)
    // Fiction and non-fiction keep their Notebook in a folder of their own name: the World moves.
    if (moved && b.world) {
      b.world = await World.open(v.fs, moved as WorldRoot)
      b.hooks?.worldChanged?.()
    }
  }
  if (Object.keys(names).length) await saveNames(v, names)
  if (i.chapter_numbers !== undefined) await saveChapterNumbers(v, i.chapter_numbers)
  if (process === null) await stopProcess(v)
  else if (process && activeProcess(v)?.def.id !== process.id) await startProcess(v, process)
  if (step)
    await markStep(v, step, i.step_state === 'todo' ? null : (i.step_state as 'done' | 'skipped'))
  const line = `Changed the book's settings: ${what}.`
  return ok(line, line)
}

/** The process's steps and where each is, for `book get`. */
export function stepsLine(ctx: ToolCtx): string {
  const v = ctx.book.vault
  const a = activeProcess(v)
  if (!a) return ''
  return `Steps: ${a.def.steps.map((s) => `${s.name} [${s.id}] ${stepState(v, a.state, s)}`).join('; ')}.`
}

// ---------------------------------------------------------------- structures

async function available(ctx: ToolCtx): Promise<AvailableStructure[]> {
  const v = ctx.book.vault
  const lang = langOf(v.project.language)
  // A structure the writer learned from a text (Make a skill from this) is a skill's structure.md.
  const fromSkills = ctx.skills
    .filter((k) => k.where === 'project' || k.where === 'account')
    .flatMap((k) => {
      const text = k.files?.['structure.md']
      const s = text ? skillStructure(k.name, text, lang) : null
      return s ? [s] : []
    })
  return mergeStructures(await projectStructures(v.fs, lang), fromSkills, builtinStructures(lang))
}

function structureNamed(list: AvailableStructure[], kind: 'book' | 'scene', ref: string) {
  const r = lower(ref)
  return list.find((s) => s.kind === kind && (s.id === r || lower(s.name) === r))
}

/** book structure: lists the structures, or sets or removes the book's (and the scene default). */
export async function bookStructure(i: SetInput, ctx: ToolCtx): Promise<ToolResult> {
  const b = ctx.book
  const v = b.vault
  const list = await available(ctx)
  const current = typeof v.project.structure === 'string' ? v.project.structure : ''
  const currentScene =
    typeof v.project.scene_structure === 'string' ? v.project.scene_structure : ''
  if (i.structure === undefined && i.scene_structure === undefined) {
    const line = (s: AvailableStructure) => {
      const on = s.id === (s.kind === 'book' ? current : currentScene) ? ', the book’s' : ''
      const size =
        s.kind === 'book'
          ? `${(s as BookStructure).beats.length} beats`
          : `${(s as SceneStructure).slots.length} slots`
      return `- ${s.name} [${s.id}] (${size}${s.by ? `, by ${s.by}` : ''}${on})`
    }
    const books = list.filter((s) => s.kind === 'book')
    const scenes = list.filter((s) => s.kind === 'scene')
    return ok(
      `Book structures:\n${books.map(line).join('\n') || 'none'}\n\nScene structures:\n${scenes.map(line).join('\n') || 'none'}`,
      'Listed the story structures',
    )
  }
  let to: BookStructure | null | undefined
  if (i.structure !== undefined) {
    to = isNone(i.structure) ? null : (structureNamed(list, 'book', i.structure) as BookStructure)
    if (to === undefined)
      return fail(`No book structure "${i.structure}". Leave out structure to list them.`)
  }
  let sceneTo: SceneStructure | null | undefined
  if (i.scene_structure !== undefined) {
    sceneTo = isNone(i.scene_structure)
      ? null
      : (structureNamed(list, 'scene', i.scene_structure) as SceneStructure)
    if (sceneTo === undefined)
      return fail(`No scene structure "${i.scene_structure}". Leave out structure to list them.`)
  }
  const changesBook = to !== undefined && (to?.id ?? '') !== current
  const changesScene = sceneTo !== undefined && (sceneTo?.id ?? '') !== currentScene
  if (!changesBook && !changesScene) return ok('Nothing to change.', 'Nothing to change')
  const tagged =
    changesBook && current ? v.scenes().filter((s) => structureBeatsOf(s).length).length : 0
  const asked = [
    changesBook
      ? to
        ? `give the book the structure ${to.name}`
        : 'remove the book’s structure'
      : '',
    changesScene
      ? sceneTo
        ? `make ${sceneTo.name} the scene structure`
        : 'remove the default scene structure'
      : '',
  ]
    .filter(Boolean)
    .join(' and ')
  const lost = (n: number, now: boolean) =>
    n
      ? ` ${n} ${n === 1 ? `scene ${now ? 'loses its' : 'lost its'} beat` : `scenes ${now ? 'lose their' : 'lost their'} beats`}.`
      : ''
  const question = `${asked.charAt(0).toUpperCase()}${asked.slice(1)}?${lost(tagged, true)}`
  // Clearing the beats scenes carry is the writer's to agree to, in Auto too.
  if (tagged && !approved(ctx, 'book', i)) return needConfirm(ctx, 'book', i, question)
  const wait = askInManual(ctx, i, question)
  if (wait) return wait
  const done: string[] = []
  if (changesBook) {
    await setBookStructure(v, to ?? null)
    if (b.structures) b.structures = { ...b.structures, book: to ?? null }
    done.push(to ? `Gave the book the structure ${to.name}` : 'Removed the book’s structure')
  }
  if (changesScene) {
    await setDefaultSceneStructure(v, sceneTo ?? null)
    done.push(
      sceneTo ? `Made ${sceneTo.name} the scene structure` : 'Removed the default scene structure',
    )
  }
  const line = done.join('. ')
  return ok(`${line}.${lost(tagged, false)}`, line)
}
