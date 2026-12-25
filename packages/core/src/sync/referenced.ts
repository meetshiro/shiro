import * as Y from 'yjs'
import type { VaultFs } from '../vault/fs'
import { projectMaps } from './doc'

/**
 * One definition of "a file is still used" (docs/files/never-lose-a-file.md): the client's
 * "Remove unused images" and Shiro Cloud's file sweep both ask it, so the two never drift.
 *
 * A path counts when any text of the project mentions it: a scene, a note, a World entry's front
 * matter, a whiteboard, the publish info, a comment, a history entry, an alternative, a trashed
 * file. It must have no false negatives: when unsure, a path counts. So the texts are read with
 * every encoding a path can take (percent-encoding, HTML entities, Unicode forms), and a file's
 * name alone, standing as a path segment, counts too: a whiteboard or entry may point to a file
 * beside it by name.
 */
export class References {
  private raw: string
  private plain: string

  constructor(texts: Iterable<string>) {
    const all: string[] = []
    for (const t of texts) all.push(t)
    this.raw = all.join('\n')
    this.plain = plainForm(this.raw)
  }

  /** Whether any text mentions `path`, in any form. */
  mentions(path: string): boolean {
    if (!path) return false
    if (this.raw.includes(path)) return true
    const p = plainForm(path)
    if (this.plain.includes(p)) return true
    const name = p.slice(p.lastIndexOf('/') + 1)
    return !!name && segment(name).test(this.plain)
  }

  /** The paths of `candidates` that some text mentions. */
  referenced(candidates: Iterable<string>): Set<string> {
    const out = new Set<string>()
    for (const p of candidates) if (this.mentions(p)) out.add(p)
    return out
  }
}

/** A path as it reads once every encoding is undone: NFC, no %XX, no HTML entities, `/` only. */
export function plainForm(s: string): string {
  return decodeEntities(decodePercent(s)).replace(/\\/g, '/').normalize('NFC')
}

function decodePercent(s: string): string {
  if (!s.includes('%')) return s
  return s.replace(/(?:%[0-9a-fA-F]{2})+/g, (m) => {
    try {
      return decodeURIComponent(m)
    } catch {
      return m
    }
  })
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
}

function decodeEntities(s: string): string {
  if (!s.includes('&')) return s
  return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m
    }
    return ENTITIES[e.toLowerCase()] ?? m
  })
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The file name standing on its own as a path segment: not part of a longer name. */
function segment(name: string): RegExp {
  return new RegExp(`(^|[^\\p{L}\\p{M}\\p{N}_.-])${escape(name)}(?![\\p{L}\\p{M}\\p{N}_-])`, 'u')
}

/** Every text of a project document: files, whiteboards and keyed files, `.shiro/` included. */
export function docTexts(doc: Y.Doc): string[] {
  const m = projectMaps(doc)
  const out: string[] = []
  for (const t of m.files.values()) out.push(t.toString())
  for (const map of [m.canvases, m.canvasNodes, m.canvasEdges, m.keyedMeta, m.keyedItems])
    for (const v of map.values()) if (typeof v === 'string') out.push(v)
  return out
}

/**
 * The paths of `candidates` that the documents mention. Pass the project's shared document and
 * every writer's private document: a conversation or a draft may be the only text that still
 * points to an attachment kept in the shared project.
 */
export function referencedPaths(docs: Y.Doc | Y.Doc[], candidates: Iterable<string>): Set<string> {
  const texts: string[] = []
  for (const d of Array.isArray(docs) ? docs : [docs]) texts.push(...docTexts(d))
  return new References(texts).referenced(candidates)
}

/** Files read as text when looking for references in a vault on disk. */
const TEXT_FILE =
  /\.(md|markdown|txt|json|canvas|ya?ml|html?|css|csv|tsv|xml|svg|bib|ris|fountain|opml|tex|typ)$/i

/**
 * Every text file of a vault, hidden folders (`.shiro/`, `.trash/`) included. A file that can't be
 * read makes it throw: a text skipped could be the one that still points to a file.
 */
export async function vaultTexts(fs: VaultFs): Promise<string[]> {
  const out: string[] = []
  const walk = async (dir: string) => {
    for (const e of await fs.list(dir)) {
      const path = dir ? `${dir}/${e.name}` : e.name
      if (e.kind === 'dir') await walk(path)
      else if (TEXT_FILE.test(e.name)) out.push(await fs.read(path))
    }
  }
  await walk('')
  return out
}

/** The paths of `candidates` that some text file of the vault mentions. */
export async function referencedPathsIn(
  fs: VaultFs,
  candidates: Iterable<string>,
): Promise<Set<string>> {
  return new References(await vaultTexts(fs)).referenced(candidates)
}
