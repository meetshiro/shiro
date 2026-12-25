import { langOf } from './language'
import {
  bookData,
  genreDef,
  startingPasses,
  bookOf,
  extensionDef,
  extensionsOn,
  bookNames,
  ownChapterWord,
  notebookRoot,
  seriesExtensions,
  type BookSettings,
  type ExtensionId,
  type SceneWord,
} from './book'
import type { ChapterWord, SceneNaming } from './vault/names'
import type { BuiltinDetail } from './details'
import { passFromTemplate } from './passes'
import { READING_KEYS } from './prose/settings'
import { builtinStructures, setBookStructure, setDefaultSceneStructure } from './structures/book'
import { SETTING_UP_FILE } from './setting-up'
import type { VaultFs } from './vault/fs'
import type { ChapterNumbers, Vault } from './vault/vault'
import type { EntryKind } from './world/kinds'

/**
 * Changing a book's settings (Settings › Book and Settings › Notebook). The Notebook's folder on
 * disk follows fiction (World or Research), so a book that turns non-fiction moves it. Turning an
 * extension off hides its kinds, details and views; it asks first, and can also clear the values
 * scenes hold for its details. Entries are the writer's files and are never deleted.
 */

/** The front matter keys a scene detail is kept under. */
export const DETAIL_KEYS: Partial<Record<BuiltinDetail, string[]>> = {
  pov: ['pov'],
  cast: ['cast'],
  mentioned: ['mentioned'],
  location: ['location'],
  storyTime: ['story_time', 'story_date'],
  frame: ['frame'],
}

/**
 * Saves the book's settings. Returns the Notebook folder's new name when it moved, else null; the
 * caller opens the Notebook again from there.
 */
export async function saveBook(
  v: Vault,
  next: Partial<BookSettings>,
): Promise<{ moved: string | null }> {
  const before = notebookRoot(v.project, v.series)
  const wordBefore = bookNames(v.project, v.series).chapter
  const b = { ...bookOf(v.project, v.series), ...next }
  // A genre sets fiction; with none, the book keeps what it was set to.
  const saved = bookOf(bookData(b), null)
  // New readers bring their reading level: the grades set by hand in the prose settings go.
  const prose = (v.project as { prose?: Record<string, unknown> }).prose
  const readersChanged = 'audience' in next && (v.project.audience ?? null) !== saved.audience
  let nextProse: Record<string, unknown> | undefined = prose
  if (readersChanged && prose) {
    nextProse = Object.fromEntries(
      Object.entries(prose).filter(([k]) => !(READING_KEYS as readonly string[]).includes(k)),
    )
    if (!Object.keys(nextProse).length) nextProse = undefined
  }
  // Unset ones leave project.json (undefined drops out of the JSON).
  await v.saveProject({
    ...bookData(saved),
    audience: saved.audience ?? undefined,
    notebook: saved.notebook ?? undefined,
    ...(readersChanged ? { prose: nextProse } : {}),
  })
  // Chapters that turn independent become stories, essays or poems: Shiro's names follow.
  if (bookNames(v.project, v.series).chapter !== wordBefore) await v.renameChapters()
  const after = notebookRoot(v.project, v.series)
  if (after === before) return { moved: null }
  if ((await v.fs.exists(before)) && !(await v.fs.exists(after))) {
    await v.fs.rename(before, after)
    await rebaseNotebook(v.fs, before, after)
    return { moved: after }
  }
  if (!(await v.fs.exists(after))) await v.fs.mkdir(after)
  return { moved: after }
}

/** A path that was in the Notebook folder `from`, in `to` now; any other path as it was. */
export function movedPath(path: string, from: string, to: string): string {
  return path.startsWith(`${from}/`) ? `${to}${path.slice(from.length)}` : path
}

async function filesUnder(fs: VaultFs, dir: string): Promise<string[]> {
  const out: string[] = []
  for (const e of await fs.list(dir)) {
    const p = `${dir}/${e.name}`
    if (e.kind === 'dir') out.push(...(await filesUnder(fs, p)))
    else out.push(p)
  }
  return out
}

/** Each `from/<file>` in the text that names one of `files` (longest first), as `to/<file>`. */
function rebaseText(text: string, from: string, to: string, files: string[]): string {
  const head = `${from}/`
  let out = ''
  let i = 0
  for (;;) {
    const at = text.indexOf(head, i)
    if (at < 0) return out + text.slice(i)
    const rest = at + head.length
    // Inside a longer path ("Notes/World/…"), it is not the Notebook's.
    const own = at === 0 || !/[\w./-]/.test(text[at - 1]!)
    const hit = own ? files.find((f) => text.startsWith(f, rest)) : undefined
    if (hit) {
      out += `${text.slice(i, at)}${to}/${hit}`
      i = rest + hit.length
    } else {
      out += text.slice(i, rest)
      i = rest
    }
  }
}

/**
 * After the Notebook's folder moved from `from` to `to` (World and Research): what its files say
 * of the files in it (an entry's pictures, a board's items, a whiteboard's images) follows the
 * folder, and so does what With AI's steps wait with. Only paths of files that moved change, as
 * written or URL-encoded.
 */
export async function rebaseNotebook(fs: VaultFs, from: string, to: string): Promise<void> {
  const all = await filesUnder(fs, to)
  const files = [
    ...new Set(
      all.flatMap((p) => {
        const rel = p.slice(to.length + 1)
        return [rel, encodeURI(rel)]
      }),
    ),
  ].sort((a, b) => b.length - a.length)
  for (const path of [...all.filter((p) => /\.(md|json|canvas)$/i.test(p)), SETTING_UP_FILE]) {
    if (!(await fs.exists(path))) continue
    const text = await fs.read(path)
    const next = rebaseText(text, from, to, files)
    if (next !== text) await fs.write(path, next)
  }
}

/**
 * Sets what the book calls its chapters and scenes; null goes back to what the book's settings
 * give. The chapters Shiro named take the new word ("Chapter 2" becomes "Story 2").
 */
export async function saveNames(
  v: Vault,
  next: {
    /** A built-in word, the writer's own ("Lesson"), or null to follow the book. */
    chapter?: ChapterWord | string | null
    scene?: SceneWord | null
    newScenes?: SceneNaming | null
  },
): Promise<void> {
  const before = bookNames(v.project, v.series)
  const named = v.autoChapters()
  const own = { ...(v.project.names ?? {}) }
  for (const k of ['chapter', 'scene', 'newScenes'] as const) {
    if (!(k in next)) continue
    const w =
      k === 'chapter' && next.chapter ? (ownChapterWord(next.chapter) ?? next.chapter) : next[k]
    if (w) (own as Record<string, string>)[k] = w
    else delete own[k]
  }
  await v.saveProject({ names: Object.keys(own).length ? own : undefined })
  const after = bookNames(v.project, v.series)
  if (after.chapter !== before.chapter || after.ownWord !== before.ownWord)
    await v.renameChapters(named)
  // "Scene 3" Shiro named becomes "Section 3"; how new scenes are named changes no scene there is.
  if (after.scene !== before.scene) await v.renameAllScenes()
}

/**
 * How the book numbers its chapters when it has parts: on through the book, or from 1 in each part.
 * The chapters Shiro named take their new numbers.
 */
export async function saveChapterNumbers(v: Vault, numbers: ChapterNumbers): Promise<void> {
  if ((v.project.chapterNumbers ?? 'book') === numbers) return
  await v.saveProject({ chapterNumbers: numbers === 'book' ? undefined : numbers })
  await v.renameChapters()
}

/** What turning an extension off would hide: scenes with a value for its details, its entries. */
export function extensionUse(
  v: Vault,
  id: ExtensionId,
  entries: readonly { kind: EntryKind }[] = [],
): { scenes: number; entries: number } {
  const def = extensionDef(id)
  const keys = def.details.flatMap((d) => DETAIL_KEYS[d] ?? [])
  const scenes = keys.length
    ? v.documents().filter((n) => keys.some((k) => n.meta[k] !== undefined && n.meta[k] !== ''))
        .length
    : 0
  return { scenes, entries: entries.filter((e) => def.kinds.includes(e.kind)).length }
}

/**
 * Turns one of the book's extensions on or off. One the series turned on stays on. Off with
 * `clean`, the values scenes hold for its details go too. Returns how many scenes changed.
 */
export async function setExtension(
  v: Vault,
  id: ExtensionId,
  on: boolean,
  opts: { clean?: boolean } = {},
): Promise<number> {
  if (!on && seriesExtensions(v.series).includes(id))
    throw new Error(`The series turns ${id} on for every book`)
  const own = extensionsOn(v.project)
  const next = on ? [...new Set([...own, id])] : own.filter((x) => x !== id)
  // Kept in the book's order, the one extensionsOn reads.
  await v.saveProject({ extensions: extensionsOn({ extensions: next }) })
  if (on || !opts.clean) return 0
  const keys = extensionDef(id).details.flatMap((d) => DETAIL_KEYS[d] ?? [])
  let changed = 0
  for (const n of v.documents()) {
    const patch: Record<string, undefined> = {}
    for (const k of keys) if (n.meta[k] !== undefined) patch[k] = undefined
    if (!Object.keys(patch).length) continue
    await v.updateMeta(n.id, patch)
    changed++
  }
  return changed
}

/**
 * What a new book starts with from its settings (docs/book, "Making a book"): the passes for its
 * kind of book and genre, set up and waiting (none started), and the genre's book and scene
 * structures and target length. Written once, when the book is made.
 */
export async function startBook(v: Vault, o: { lacking?: boolean } = {}): Promise<void> {
  const b = bookOf(v.project, v.series)
  const lang = langOf(v.project.language)
  // `lacking`: a book that was there before (With AI from an idea) keeps what it has, its passes,
  // structures and length, and is given only what it has none of.
  const has = (x: unknown) => !!o.lacking && (Array.isArray(x) ? x.length > 0 : !!x)
  if (!has(v.project.passes))
    await v.saveProject({ passes: startingPasses(b).map((t) => passFromTemplate(t, lang)) })
  const g = genreDef(b.genre)
  if (!g) return
  const all = builtinStructures(lang)
  const book = all.find((s) => s.kind === 'book' && s.id === g.structure)
  const scene = all.find((s) => s.kind === 'scene' && s.id === g.sceneStructure)
  if (book && book.kind === 'book' && !has(v.project.structure)) await setBookStructure(v, book)
  if (scene && scene.kind === 'scene' && !has(v.project.scene_structure))
    await setDefaultSceneStructure(v, scene)
  if (g.target && !has(v.project.goals?.target))
    await v.saveProject({ goals: { ...v.project.goals, target: g.target } })
}
