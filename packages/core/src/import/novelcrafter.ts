// Novelcrafter exports: the manuscript as Markdown (# Act, ## Chapter, ### Scene) and the codex
// as one Markdown file per entry, with front matter for the type and aliases.
import { unzipSync } from 'fflate'
import { parseFile } from '../vault/frontmatter'
import { splitName } from '../vault/names'
import type { EntryKind } from '../world/kinds'
import {
  guessLanguage,
  plainTitle,
  type ImportEntry,
  type ImportNode,
  type ImportPlan,
  type ImportSource,
} from './plan'

const MD = /\.(md|markdown)$/i
const CODEX = /(^|\/)codex\//i
/**
 * A codex export as its readers describe real ones (docs/templates/README.md,
 * “Templates from other apps”): a folder per entry under its type, `<type>/<slug>-<id>/entry.md`,
 * its custom details under `fields:`.
 */
export const CODEX_ENTRY =
  /(^|\/)(characters|locations|objects|items|lore|subplots|other)\/[^/]+\/entry\.(md|markdown)$/i
/** A file of a codex: under a `codex/` folder, or an entry's own in the real layout. */
export const isCodexFile = (f: string) => (CODEX.test(f) && MD.test(f)) || CODEX_ENTRY.test(f)

/** A Novelcrafter export holds a codex folder next to the manuscript. */
export function isNovelcrafter(source: ImportSource): boolean {
  return source.files.some(isCodexFile)
}

/** A .zip file read as a folder. */
export function sourceFromZip(name: string, data: Uint8Array): ImportSource {
  const zip = unzipSync(data)
  const files = Object.keys(zip).filter((f) => !f.endsWith('/') && !f.startsWith('__MACOSX/'))
  return {
    name: name.replace(/\.zip$/i, ''),
    files,
    read: async (p) => zip[p] ?? new Uint8Array(),
  }
}

const KINDS: [RegExp, EntryKind][] = [
  [/^characters?$/i, 'character'],
  [/^(locations?|places?|settings?)$/i, 'place'],
  [/^(objects?|items?)$/i, 'item'],
  [/^(organi[sz]ations?|factions?|groups?)$/i, 'group'],
  [/^(events?|subplots?)$/i, 'event'],
  [/^(lore|other|world ?building)$/i, 'lore'],
]
export const codexKind = (s: string): EntryKind | undefined =>
  KINDS.find(([re]) => re.test(s.trim()))?.[1]

const strings = (v: unknown): string[] =>
  Array.isArray(v)
    ? v.map(String).filter(Boolean)
    : typeof v === 'string'
      ? v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : []

/** Splits Markdown on headings: the deepest level used makes scenes, the others make folders. */
export function splitHeadings(text: string): ImportNode[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const levels = [
    ...new Set(lines.map((l) => /^(#{1,6})\s+\S/.exec(l)?.[1]!.length).filter(Boolean)),
  ].sort() as number[]
  const breakLine = (l: string) => /^\s*(\*\s*\*\s*\*|-{3,}|#|⁂)\s*$/.test(l)
  // With one heading level, headings are chapters and scene break lines split the scenes.
  const sceneLevel = levels.length > 1 ? levels[levels.length - 1]! : 0
  const root: ImportNode[] = []
  const stack: { level: number; node: ImportNode }[] = []
  let scene: ImportNode | null = null
  let body: string[] = []
  const flush = () => {
    const text = body
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
    body = []
    if (scene) {
      scene.body = text
      scene = null
      return
    }
    if (!text) return
    const target = stack.length ? stack[stack.length - 1]!.node.children : root
    target.push({
      title: `${target.length + 1}`,
      kind: 'scene',
      body: text,
      meta: {},
      children: [],
    })
  }
  for (const line of lines) {
    const h = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line)
    if (h) {
      flush()
      const level = h[1]!.length
      while (stack.length && stack[stack.length - 1]!.level >= level) stack.pop()
      const target = stack.length ? stack[stack.length - 1]!.node.children : root
      const node: ImportNode = {
        title: h[2]!,
        kind: level === sceneLevel ? 'scene' : 'folder',
        meta: {},
        children: [],
      }
      target.push(node)
      if (node.kind === 'scene') scene = node
      else stack.push({ level, node })
    } else if (!sceneLevel && breakLine(line)) flush()
    else body.push(line)
  }
  flush()
  return root
}

/** A codex entry as the export has it: its kind, the type it was given, name, front matter, text. */
export interface CodexEntry {
  kind: EntryKind
  /** The type the export gives it, or the folder it is in; '' when neither says. */
  type: string
  name: string
  data: Record<string, unknown>
  body: string
}

const MD_FILES = (source: ImportSource) =>
  source.files
    .filter((f) => MD.test(f) && !f.split('/').some((p) => p.startsWith('.')))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))

/** A codex file as an entry: its kind from its `type`, else its folders, else Lore. */
function codexEntry(f: string, raw: Record<string, unknown>, body: string): CodexEntry {
  // The real layout keeps the custom details under `fields:`: they are the entry's own.
  const { fields, ...rest } = raw
  const data =
    fields && typeof fields === 'object' && !Array.isArray(fields)
      ? { ...rest, ...(fields as Record<string, unknown>) }
      : raw
  const at = CODEX.test(f) ? f.search(CODEX) : f.search(CODEX_ENTRY)
  // Under `codex/`, its folders after it; in the real layout, its type's folder.
  const parts = CODEX.test(f)
    ? f.slice(at).split('/').slice(1, -1)
    : f.slice(at).replace(/^\//, '').split('/').slice(0, 1)
  const type = (typeof data.type === 'string' && data.type.trim()) || parts.at(-1) || ''
  const kind =
    (typeof data.type === 'string' ? codexKind(data.type) : undefined) ??
    parts.map(codexKind).find(Boolean) ??
    'lore'
  const name =
    (typeof data.name === 'string' && data.name) ||
    (typeof data.title === 'string' && data.title) ||
    splitName(
      (CODEX.test(f) ? f.split('/').pop()! : (f.split('/').at(-2) ?? '').replace(/-[^-]+$/, '')) ||
        f,
    ).title
  return { kind, type, name, data, body: body.trim() }
}

/** The codex of a Novelcrafter export, each entry with all its front matter. */
export async function readCodex(source: ImportSource): Promise<CodexEntry[]> {
  const dec = new TextDecoder()
  const out: CodexEntry[] = []
  for (const f of MD_FILES(source).filter(isCodexFile)) {
    const parsed = parseFile(dec.decode(await source.read(f)))
    out.push(codexEntry(f, parsed.data as Record<string, unknown>, parsed.body))
  }
  return out
}

export async function planNovelcrafter(source: ImportSource): Promise<ImportPlan> {
  const dec = new TextDecoder()
  const files = MD_FILES(source)
  const entries: ImportEntry[] = []
  const manuscript: ImportNode[] = []
  let text = ''
  let title = ''
  for (const f of files) {
    const parsed = parseFile(dec.decode(await source.read(f)))
    const data = parsed.data as Record<string, unknown>
    if (isCodexFile(f)) {
      const { kind, name, body } = codexEntry(f, data, parsed.body)
      const out: Record<string, unknown> = {}
      const aliases = strings(data.aliases)
      if (aliases.length) out.aliases = aliases
      const tags = strings(data.tags)
      if (tags.length) out.tags = tags
      if (typeof data.description === 'string') out.description = data.description
      entries.push({ kind, name, body, data: out })
      continue
    }
    if (!title && typeof data.title === 'string') title = data.title
    text += `${parsed.body}\n`
    manuscript.push(...splitHeadings(parsed.body))
  }
  return {
    kind: 'novelcrafter',
    title: title || plainTitle(source.name),
    language: guessLanguage(text),
    type: 'novel',
    manuscript,
    notes: [],
    entries,
    files: [],
    labels: [],
    statuses: [],
    report: [],
  }
}
