import { type Language } from '../language'
import type { ProjectType } from '../project'
import { PROJECT_TYPES } from '../project'
import { parseFile } from '../vault/frontmatter'

/**
 * Structures (docs/structures): metadata that describes how a book or a scene is organised, and is
 * only ever an indication. A book structure places beats at a share of the book; a scene structure
 * names the beats inside a scene. Both are Markdown files: front matter, then one `##` heading per
 * beat with the paragraph that describes it.
 *
 * ```markdown
 * ---
 * structure: book
 * name: Save the Cat
 * parts:
 *   - { name: Thesis, to: 20 }
 * ---
 *
 * ## Catalyst · 10%
 *
 * Something arrives that the old life cannot absorb.
 * ```
 */

/** How the structure picker draws a book structure. */
export type StructureArt = 'line' | 'circle' | 'panels' | 'lanes' | 'blocks'
export const STRUCTURE_ARTS: readonly StructureArt[] = [
  'line',
  'circle',
  'panels',
  'lanes',
  'blocks',
]

export interface BookBeat {
  name: string
  /** Its aim: the share of the book, 0 to 100, where it should start. */
  at: number
  /** The plotline it belongs to, one of the structure's `plotlines`. */
  plotline?: string
  /** What the beat is: the synopsis of a scene added at it, and what the AI reads. */
  text: string
}

export interface StructurePart {
  name: string
  /** Where the part ends, as a share of the book. */
  to: number
}

export interface SceneSlot {
  name: string
  /** The question an empty slot shows. */
  text: string
}

interface StructureBase {
  /** The file name without `.md` (and without `.fr`). */
  id: string
  name: string
  /** Who the method comes from, credited wherever it is shown. */
  by?: string
  /** The file as written, so a book can keep an exact copy of it. */
  text: string
  /** The language of this version. */
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
}

export interface BookStructure extends StructureBase {
  kind: 'book'
  for: ProjectType[]
  plotlines: string[]
  parts: StructurePart[]
  beats: BookBeat[]
  art: StructureArt
}

export interface SceneStructure extends StructureBase {
  kind: 'scene'
  slots: SceneSlot[]
}

export type Structure = BookStructure | SceneStructure

export interface ParsedStructure {
  structure: Structure | null
  /** Everything wrong with the file, in plain words, for `shiro plugin check` and the gallery. */
  problems: string[]
}

/** A file name for a structure: lowercase words joined by hyphens. */
export const STRUCTURE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** `## Catalyst · 10%`, `## B story · 22% · B story`, or `## Goal` for a scene structure. */
function heading(line: string): { name: string; at?: number; plotline?: string } | null {
  const m = /^##\s+(.+?)\s*$/.exec(line)
  if (!m) return null
  const parts = m[1]!.split(/\s+·\s+/)
  const name = parts[0]!.trim()
  const pct = parts[1] ? /^(\d+(?:\.\d+)?)\s*%$/.exec(parts[1].trim()) : null
  return {
    name,
    ...(pct ? { at: Number(pct[1]) } : {}),
    ...(parts[2]?.trim() ? { plotline: parts[2].trim() } : {}),
  }
}

/** The `##` sections of a body: each heading with the text under it. */
function sections(body: string): { head: ReturnType<typeof heading>; raw: string; text: string }[] {
  const out: { head: ReturnType<typeof heading>; raw: string; text: string }[] = []
  for (const line of body.split(/\r?\n/)) {
    const h = /^##\s/.test(line) ? heading(line) : null
    if (h) out.push({ head: h, raw: line, text: '' })
    else if (out.length) out[out.length - 1]!.text += `${line}\n`
  }
  return out.map((s) => ({ ...s, text: s.text.trim() }))
}

/**
 * Reads a structure file. `id` comes from the file name. A file that is not a structure, or has no
 * beats, gives `structure: null`; smaller problems are listed and the structure is still read.
 */
export function parseStructure(
  text: string,
  id: string,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
): ParsedStructure {
  const problems: string[] = []
  const { data, body } = parseFile(text)
  const kind = data.structure
  if (kind !== 'book' && kind !== 'scene')
    return {
      structure: null,
      problems: ['Front matter needs `structure: book` or `structure: scene`'],
    }
  if (!STRUCTURE_ID.test(id))
    problems.push(`"${id}" is not a file name of lowercase words and hyphens`)
  const name = str(data.name) || id
  if (!str(data.name)) problems.push('Front matter has no `name`')
  const by = str(data.by)
  const base = { id, name, ...(by ? { by } : {}), text, language }
  const found = sections(body)

  if (kind === 'scene') {
    const slots = found.map((s) => ({ name: s.head!.name, text: s.text }))
    if (!slots.length) return { structure: null, problems: [...problems, 'No `##` beats'] }
    return { structure: { ...base, kind: 'scene', slots }, problems }
  }

  const plotlines = Array.isArray(data.plotlines) ? data.plotlines.map(str).filter(Boolean) : []
  const forTypes = Array.isArray(data.for)
    ? data.for.filter((t): t is ProjectType => PROJECT_TYPES.includes(t as ProjectType))
    : []
  const beats: BookBeat[] = []
  let last = -1
  for (const s of found) {
    const h = s.head!
    if (h.at === undefined) {
      problems.push(`"${h.name}" has no share of the book (write it as "## ${h.name} · 10%")`)
      continue
    }
    if (h.at < 0 || h.at > 100) problems.push(`"${h.name}" is at ${h.at}%, outside 0 to 100`)
    if (h.at < last) problems.push(`"${h.name}" comes before the beat above it`)
    last = Math.max(last, h.at)
    if (h.plotline && !plotlines.includes(h.plotline))
      problems.push(`"${h.name}" names the plotline "${h.plotline}", which \`plotlines\` lacks`)
    beats.push({
      name: h.name,
      at: Math.min(100, Math.max(0, h.at)),
      ...(h.plotline ? { plotline: h.plotline } : {}),
      text: s.text,
    })
  }
  if (!beats.length) return { structure: null, problems: [...problems, 'No `##` beats'] }
  const names = new Set<string>()
  for (const b of beats) {
    if (names.has(b.name)) problems.push(`Two beats are called "${b.name}"`)
    names.add(b.name)
  }

  const parts: StructurePart[] = []
  if (Array.isArray(data.parts))
    for (const p of data.parts) {
      const o = (p ?? {}) as Record<string, unknown>
      const pn = str(o.name)
      const to = Number(o.to)
      if (!pn || !Number.isFinite(to)) {
        problems.push('Each part needs a `name` and a `to` share')
        continue
      }
      parts.push({ name: pn, to: Math.min(100, Math.max(0, to)) })
    }
  for (let i = 1; i < parts.length; i++)
    if (parts[i]!.to <= parts[i - 1]!.to)
      problems.push(`Part "${parts[i]!.name}" ends before the part above it`)
  if (parts.length && parts[parts.length - 1]!.to !== 100)
    problems.push('The last part should end at 100')

  const art = STRUCTURE_ARTS.find((a) => a === data.art) ?? 'line'
  return {
    structure: {
      ...base,
      kind: 'book',
      for: forTypes,
      plotlines,
      // A structure without parts is one part, named after it.
      parts: parts.length ? parts : [{ name, to: 100 }],
      beats,
      art,
    },
    problems,
  }
}

/** The id and language of a structure file name: `save-the-cat.md`, `save-the-cat.fr.md`. */
export function structureFileName(
  file: string,
): { id: string; language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' } | null {
  const m = /^(.+?)(?:\.(fr|de|es|hi|ja))?\.md$/i.exec(file)
  if (!m) return null
  return { id: m[1]!, language: (m[2]?.toLowerCase() as Language | undefined) ?? 'en' }
}

/** The part a share of the book falls in. */
export function partAt(s: BookStructure, at: number): StructurePart {
  return s.parts.find((p) => at < p.to) ?? s.parts[s.parts.length - 1]!
}

/** Where a part starts, as a share of the book. */
export function partStart(s: BookStructure, part: StructurePart): number {
  const i = s.parts.indexOf(part)
  return i > 0 ? s.parts[i - 1]!.to : 0
}
