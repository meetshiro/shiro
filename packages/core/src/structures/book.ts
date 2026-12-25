import { LANGUAGES, type Language } from '../language'
import type { LabelColor } from '../meta'
import { plotlinesFor, type PlotlineDef } from '../plot'
import type { VaultFs } from '../vault/fs'
import type { BinderNode, Vault } from '../vault/vault'
import { trashAside } from '../vault/trash'
import { BUILTIN_STRUCTURE_FILES } from './builtin-structures'
import {
  parseStructure,
  partAt,
  structureFileName,
  type BookBeat,
  type BookStructure,
  type SceneStructure,
  type Structure,
  type StructurePart,
} from './parse'

/**
 * A book's structures (docs/structures). `project.json` names the book structure and the default
 * scene structure; the book keeps its own copy of each file in `.shiro/structures/`, so it is
 * complete on its own. A scene records the book beat it carries in `structure_beat` (a list when
 * it carries several) and may override the scene structure with `scene_structure`. A scene
 * structure names the slots of the scene's own `beats` list, in order.
 */

/** Where a project keeps its structures: metadata, beside `project.json`. */
export const STRUCTURES_DIR = '.shiro/structures'

/**
 * Where a structure the writer can use comes from, highest precedence first on an id clash.
 * `skill`: one the writer learned with "Make a skill from this", kept as a skill's
 * `structure.md` in their library or the book's skills.
 */
export type StructureWhere = 'project' | 'skill' | 'plugin' | 'builtin'

export type AvailableStructure = Structure & {
  where: StructureWhere
  /** From a plugin: shown with the plugin's name. */
  plugin?: { id: string; name: string }
}

/** Picks one version of each id: the project's language when there is one, else English. */
function pick(
  files: Record<string, string>,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): Structure[] {
  const byId = new Map<string, Partial<Record<Language, string>>>()
  for (const [file, text] of Object.entries(files)) {
    const f = structureFileName(file)
    if (!f) continue
    const e = byId.get(f.id) ?? {}
    e[f.language] = text
    byId.set(f.id, e)
  }
  const out: Structure[] = []
  for (const [id, e] of [...byId].sort((a, b) => a[0].localeCompare(b[0]))) {
    const lang = e[language] ? language : e.en ? 'en' : LANGUAGES.find((l) => e[l])!
    const s = parseStructure(e[lang]!, id, lang).structure
    if (s) out.push(s)
  }
  return out
}

/** Shiro's own structures, from the Markdown files in packages/core/structures. */
export function builtinStructures(
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): AvailableStructure[] {
  return pick(BUILTIN_STRUCTURE_FILES, language).map((s) => ({ ...s, where: 'builtin' as const }))
}

/** A plugin's structures, from its `structures` files (name → text). */
export function pluginStructures(
  files: Record<string, string>,
  plugin: { id: string; name: string },
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): AvailableStructure[] {
  const flat = Object.fromEntries(
    Object.entries(files).map(([path, text]) => [path.split('/').pop()!, text]),
  )
  return pick(flat, language).map((s) => ({ ...s, where: 'plugin' as const, plugin }))
}

/** The structures a project keeps: its own copies, and any the writer made for it. */
export async function projectStructures(
  fs: VaultFs,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): Promise<AvailableStructure[]> {
  if (!(await fs.exists(STRUCTURES_DIR))) return []
  const files: Record<string, string> = {}
  for (const e of await fs.list(STRUCTURES_DIR))
    if (e.kind === 'file' && /\.md$/i.test(e.name))
      files[e.name] = await fs.read(`${STRUCTURES_DIR}/${e.name}`)
  return pick(files, language).map((s) => ({ ...s, where: 'project' as const }))
}

/**
 * A structure kept in a skill (a `structure.md` beside its SKILL.md): learned from a text with
 * "Make a skill from this". Named after the skill.
 */
export function skillStructure(
  name: string,
  text: string,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): AvailableStructure | null {
  const id = name.replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'structure'
  const s = parseStructure(text, id, language).structure
  return s ? { ...s, where: 'skill' } : null
}

/** Every structure once per kind and id: the project's, then plugins', then Shiro's own. */
export function mergeStructures(...lists: AvailableStructure[][]): AvailableStructure[] {
  const seen = new Set<string>()
  const out: AvailableStructure[] = []
  for (const s of lists.flat()) {
    const k = `${s.kind}:${s.id}`
    if (seen.has(k)) continue
    seen.add(k)
    out.push(s)
  }
  return out
}

// ---------------------------------------------------------------- reading a book's structures

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** The book structure the project names, from its own copy; null when it has none. */
export async function bookStructureOf(v: Vault): Promise<BookStructure | null> {
  const id = str(v.project.structure)
  if (!id) return null
  const s = (await projectStructures(v.fs, v.project.language)).find(
    (x) => x.kind === 'book' && x.id === id,
  )
  return (s as BookStructure | undefined) ?? null
}

/** The scene structure a scene uses: its own, else the book's default; null when neither. */
export function sceneStructureId(v: Vault, node?: Pick<BinderNode, 'meta'>): string | null {
  return str(node?.meta.scene_structure) || str(v.project.scene_structure) || null
}

/** The book beats a scene carries. */
export function structureBeatsOf(node: Pick<BinderNode, 'meta'>): string[] {
  const b = node.meta.structure_beat
  if (typeof b === 'string') return b.trim() ? [b.trim()] : []
  if (Array.isArray(b)) return b.map(str).filter(Boolean)
  return []
}

/**
 * What a scene's book beat asks for, from the book's structure: the prompt its empty description
 * shows (docs/templates, "The outline"). Empty when it carries no beat the structure describes.
 */
export function beatTextOf(node: Pick<BinderNode, 'meta'>, s: BookStructure | null): string {
  // An outline's card says what its scene is for (`brief`), before its beat's own text.
  if (typeof node.meta.brief === 'string' && node.meta.brief) return node.meta.brief
  if (!s) return ''
  for (const name of structureBeatsOf(node)) {
    const text = s.beats.find((b) => b.name === name)?.text
    if (text) return text
  }
  return ''
}

/** Front matter for a scene's book beats: one name, a list, or nothing. */
function beatValue(beats: string[]): string | string[] | undefined {
  return beats.length === 0 ? undefined : beats.length === 1 ? beats[0] : beats
}

// ---------------------------------------------------------------- changing them, with undo

/** What a structure change replaced, so one Undo puts it all back. */
export interface StructureUndo {
  project: Record<string, unknown>
  /** Each changed scene's `structure_beat` before the change (`undefined` when it had none). */
  tags: Record<string, unknown>
  /** Each structure file written, with what it held before (`null` when it did not exist). */
  files: Record<string, string | null>
  /** What the change wrote in each file, to tell later edits from its own on undo. */
  wrote?: Record<string, string>
}

const PROJECT_KEYS = ['structure', 'scene_structure', 'plotlines'] as const

function begin(v: Vault): StructureUndo {
  return {
    project: Object.fromEntries(PROJECT_KEYS.map((k) => [k, v.project[k]])),
    tags: {},
    files: {},
  }
}

async function writeCopy(v: Vault, s: Structure, undo: StructureUndo) {
  const path = `${STRUCTURES_DIR}/${s.id}.md`
  if (!(path in undo.files))
    undo.files[path] = (await v.fs.exists(path)) ? await v.fs.read(path) : null
  if (undo.files[path] === s.text) return
  await v.fs.mkdir(STRUCTURES_DIR)
  await v.fs.write(path, s.text)
  ;(undo.wrote ??= {})[path] = s.text
}

async function setTags(v: Vault, sceneId: string, beats: string[], undo: StructureUndo) {
  const n = v.node(sceneId)
  if (!n) return
  if (!(sceneId in undo.tags)) undo.tags[sceneId] = n.meta.structure_beat
  await v.updateMeta(sceneId, { structure_beat: beatValue(beats) })
}

/** Removes every scene's book beats. */
async function clearTags(v: Vault, undo: StructureUndo) {
  for (const s of v.scenes()) if (structureBeatsOf(s).length) await setTags(v, s.id, [], undo)
}

const PLOTLINE_COLORS: LabelColor[] = ['indigo', 'moss', 'ochre', 'plum', 'slate', 'vermilion']

/**
 * Gives the book a book structure, changes it, or (with `null`) removes it. Changing or removing
 * clears every scene's book beats: nothing is matched or migrated. The structure's plotlines are
 * added to the book's. Choosing the structure the book already has changes nothing.
 */
export async function setBookStructure(v: Vault, s: BookStructure | null): Promise<StructureUndo> {
  const undo = begin(v)
  if ((s?.id ?? '') === str(v.project.structure)) return undo
  await clearTags(v, undo)
  if (!s) {
    await v.saveProject({ structure: undefined })
    return undo
  }
  await writeCopy(v, s, undo)
  const plotlines: PlotlineDef[] = [...plotlinesFor(v.project)]
  for (const name of s.plotlines)
    if (!plotlines.some((p) => p.name === name))
      plotlines.push({ name, color: PLOTLINE_COLORS[plotlines.length % PLOTLINE_COLORS.length]! })
  await v.saveProject({
    structure: s.id,
    ...(plotlines.length > plotlinesFor(v.project).length ? { plotlines } : {}),
  })
  return undo
}

/** Sets (or, with `null`, removes) the scene structure every scene uses unless it has its own. */
export async function setDefaultSceneStructure(
  v: Vault,
  s: SceneStructure | null,
): Promise<StructureUndo> {
  const undo = begin(v)
  if (s) await writeCopy(v, s, undo)
  await v.saveProject({ scene_structure: s?.id })
  return undo
}

/** Saves the writer's edit of the book's copy of a structure. */
export async function saveStructureCopy(
  v: Vault,
  id: string,
  text: string,
): Promise<StructureUndo> {
  const undo = begin(v)
  const path = `${STRUCTURES_DIR}/${id}.md`
  undo.files[path] = (await v.fs.exists(path)) ? await v.fs.read(path) : null
  await v.fs.mkdir(STRUCTURES_DIR)
  await v.fs.write(path, text)
  return undo
}

/**
 * Says which scene carries a book beat. A beat belongs to one scene, so it leaves any other;
 * `null` removes it from every scene.
 */
export async function tagBeat(v: Vault, beat: string, sceneId: string | null) {
  const undo = begin(v)
  for (const s of v.scenes()) {
    const has = structureBeatsOf(s)
    const want = s.id === sceneId
    if (has.includes(beat) && !want)
      await setTags(
        v,
        s.id,
        has.filter((b) => b !== beat),
        undo,
      )
    else if (!has.includes(beat) && want) await setTags(v, s.id, [...has, beat], undo)
  }
  return undo
}

/** Replaces every scene's book beats with these matches (the check's Tag these scenes). */
export async function tagScenes(v: Vault, matches: { beat: string; scene: string }[]) {
  const undo = begin(v)
  const want = new Map<string, string[]>()
  for (const m of matches) {
    if (!v.node(m.scene)) continue
    // A beat belongs to one scene: the first match wins.
    if ([...want.values()].some((l) => l.includes(m.beat))) continue
    want.set(m.scene, [...(want.get(m.scene) ?? []), m.beat])
  }
  for (const s of v.scenes()) {
    const next = want.get(s.id) ?? []
    const has = structureBeatsOf(s)
    if (next.join('\n') !== has.join('\n')) await setTags(v, s.id, next, undo)
  }
  return undo
}

/** Puts back what a structure change replaced. */
export async function restoreStructure(v: Vault, undo: StructureUndo) {
  for (const [path, text] of Object.entries(undo.files)) {
    // Changed by the writer since: their version goes to the trash, never away.
    const now = (await v.fs.exists(path)) ? await v.fs.read(path) : null
    const ours = undo.wrote?.[path]
    const edited = now !== null && ours !== undefined && now !== ours
    if (text === null) {
      if (now === null) continue
      if (edited) await trashAside(v.fs, path, 'edited-since')
      else await v.fs.remove(path)
    } else {
      if (edited) await trashAside(v.fs, path, 'edited-since')
      await v.fs.write(path, text)
    }
  }
  for (const [id, value] of Object.entries(undo.tags))
    if (v.node(id)) await v.updateMeta(id, { structure_beat: value })
  await v.saveProject(undo.project)
}

// ---------------------------------------------------------------- scene slots

export interface SlotValue {
  /** The slot's name, or null for a beat past the scene structure's slots. */
  name: string | null
  /** The question an empty slot shows. */
  text: string
  value: string
}

/** A scene's own beats, as a list. */
export function sceneBeatList(node: Pick<BinderNode, 'meta'>): string[] {
  const b = node.meta.beats
  if (Array.isArray(b)) return b.map((x) => (typeof x === 'string' ? x : String(x ?? '')))
  if (typeof b === 'string')
    return b
      .split('\n')
      .map((l) => l.replace(/^[-*]\s*/, '').trim())
      .filter(Boolean)
  return []
}

/** A scene's beats in its scene structure's named slots; beats past the slots follow, unnamed. */
export function sceneSlots(node: Pick<BinderNode, 'meta'>, s: SceneStructure | null): SlotValue[] {
  const list = sceneBeatList(node)
  const slots: SlotValue[] = (s?.slots ?? []).map((slot, i) => ({
    name: slot.name,
    text: slot.text,
    value: list[i] ?? '',
  }))
  for (let i = slots.length; i < list.length; i++)
    slots.push({ name: null, text: '', value: list[i]! })
  return slots
}

/** Sets one slot of a scene's beats, keeping the others in their places. */
export async function setSlot(v: Vault, sceneId: string, index: number, value: string) {
  const n = v.node(sceneId)
  if (!n) throw new Error('No such scene')
  const list = sceneBeatList(n)
  while (list.length <= index) list.push('')
  list[index] = value
  while (list.length && !list[list.length - 1]!.trim()) list.pop()
  return v.updateMeta(sceneId, { beats: list.length ? list : undefined })
}

/** How many of a scene structure's slots a scene has filled. */
export function slotsFilled(node: Pick<BinderNode, 'meta'>, s: SceneStructure): number {
  const list = sceneBeatList(node)
  return s.slots.filter((_, i) => (list[i] ?? '').trim()).length
}

// ---------------------------------------------------------------- the book laid out by its structure

export interface BeatPlace {
  beat: BookBeat
  /** The scene that carries it. */
  scene: string | null
  /** Where that scene starts, as a share of the book; null for an empty beat. */
  lands: number | null
  /** Before which scene it sits, by index in manuscript order; the scene count when after them. */
  index: number
  /** An empty beat due after the written part. */
  future: boolean
}

export interface PartPlace {
  part: StructurePart
  /** The part's beats and scenes, in order. */
  items: ({ beat: string } | { scene: string })[]
  /** How much of the written book it holds, as a share. */
  share: number
  /** How much it should hold. */
  aim: number
}

export interface StructureLayout {
  /** What shares are measured against: the target length when there is one, else the words written. */
  base: number
  written: number
  target: number | null
  beats: BeatPlace[]
  parts: PartPlace[]
  /** On average, where beats land against their aims (0.72: early), from beats past 10%. */
  ratio: number | null
  /** The length the book heads for at that pace, rounded to the thousand; needs a target. */
  projected: number | null
}

/**
 * Lays a book out by a book structure: where each beat lands, where empty beats sit among the
 * scenes, and which part holds which scenes. `tags` stands in for the scenes' own book beats (the
 * check shows what the model found without saving it).
 */
export function structureLayout(
  v: Vault,
  s: BookStructure,
  tags?: Record<string, string[]>,
): StructureLayout {
  const scenes = v.scenes()
  const starts: number[] = []
  let written = 0
  for (const sc of scenes) {
    starts.push(written)
    written += sc.words
  }
  const t = v.project.goals?.target
  const target = typeof t === 'number' && t > 0 ? t : null
  const base = target ?? Math.max(1, written)

  const carrier = new Map<string, number>()
  scenes.forEach((sc, i) => {
    for (const b of tags ? (tags[sc.id] ?? []) : structureBeatsOf(sc))
      if (!carrier.has(b)) carrier.set(b, i)
  })

  // Empty beats sit where their aim falls by word count, kept between the tagged beats around them.
  const beats: BeatPlace[] = []
  const n = scenes.length
  const tagged = s.beats.map((b) => carrier.get(b.name))
  s.beats.forEach((b, k) => {
    const i = tagged[k]
    if (i !== undefined) {
      beats.push({
        beat: b,
        scene: scenes[i]!.id,
        lands: (starts[i]! / base) * 100,
        index: i,
        future: false,
      })
      return
    }
    const aimWords = (b.at / 100) * base
    let index = aimWords >= written ? n : starts.findIndex((st) => st >= aimWords)
    if (index < 0) index = n
    const before = beats.length ? beats[beats.length - 1]!.index : 0
    const nextTagged = tagged.slice(k + 1).find((x) => x !== undefined)
    index = Math.max(index, before)
    if (nextTagged !== undefined) index = Math.min(index, nextTagged)
    beats.push({
      beat: b,
      scene: null,
      lands: null,
      index,
      future: index >= n && aimWords >= written,
    })
  })

  // Walk the book in order; a beat opens its part, scenes go to the part that is open.
  const parts: PartPlace[] = s.parts.map((p, i) => ({
    part: p,
    items: [],
    share: 0,
    aim: p.to - (i > 0 ? s.parts[i - 1]!.to : 0),
  }))
  let open = 0
  const words = new Array<number>(parts.length).fill(0)
  const order = [...beats].sort((a, b) => a.index - b.index || a.beat.at - b.beat.at)
  let bi = 0
  for (let i = 0; i <= n; i++) {
    while (bi < order.length && order[bi]!.index === i) {
      const b = order[bi++]!
      open = Math.max(open, s.parts.indexOf(partAt(s, b.beat.at)))
      parts[open]!.items.push({ beat: b.beat.name })
    }
    if (i < n) {
      parts[open]!.items.push({ scene: scenes[i]!.id })
      words[open]! += scenes[i]!.words
    }
  }
  parts.forEach((p, i) => (p.share = written ? (words[i]! / written) * 100 : 0))

  const paced = beats.filter((b) => b.lands !== null && b.beat.at >= 10)
  const ratio =
    paced.length >= 2 ? paced.reduce((a, b) => a + b.lands! / b.beat.at, 0) / paced.length : null
  const projected = ratio !== null && target ? Math.round((target * ratio) / 1000) * 1000 : null
  return { base, written, target, beats, parts, ratio, projected }
}

/**
 * Adds an empty scene at an empty beat: after the scene before it, in the same chapter (or the
 * manuscript's last chapter when the book has no scene yet), carrying the beat. Its description
 * stays empty: until the writer writes one, it shows the beat's text (`beatTextOf`).
 */
export async function addSceneAtBeat(
  v: Vault,
  s: BookStructure,
  beatName: string,
  layout: StructureLayout = structureLayout(v, s),
): Promise<BinderNode> {
  const place = layout.beats.find((b) => b.beat.name === beatName)
  if (!place) throw new Error('No such beat')
  const scenes = v.scenes()
  const prev = scenes[place.index - 1]
  let parent: BinderNode | undefined
  let at: number | undefined
  if (prev) {
    parent = v.parentOf(prev.id)
    at = parent ? parent.children.indexOf(prev) + 1 : undefined
  } else {
    const first = scenes[0]
    parent = first
      ? v.parentOf(first.id)
      : (v.manuscript.children.filter((c) => c.kind === 'folder').pop() ?? v.manuscript)
    at = first && parent ? parent.children.indexOf(first) : undefined
  }
  const node = await v.createScene((parent ?? v.manuscript).id, beatName, at)
  return v.updateMeta(node.id, { structure_beat: beatName })
}
