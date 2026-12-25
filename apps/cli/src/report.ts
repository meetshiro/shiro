import {
  countWords,
  isCarnet,
  parseFile,
  readPublish,
  sceneInfo,
  statusesFor,
  type Vault,
  type World,
} from '@shiro/core'

export interface Stats {
  title: string
  words: number
  /** Parts of the book (Vault.outline); 0 for a book with none. */
  parts: number
  chapters: number
  scenes: number
  notes: number
  /** Scenes per status, in the project's status order; scenes without one under "none". */
  status: Record<string, number>
  perChapter: { title: string; scenes: number; words: number }[]
  world: number
  /** A Carnet's pages (docs/specs/2026-12-06-carnet.md); absent for a book. */
  pages?: number
}

export function stats(v: Vault, world: World | null): Stats {
  if (isCarnet(v.project)) {
    // A Carnet is pages: their number and their words, and no book to count.
    const pages = world?.list(undefined, { pages: true }) ?? []
    return {
      title: v.project.title,
      words: pages.reduce((n, e) => n + countWords(e.body), 0),
      parts: 0,
      chapters: 0,
      scenes: 0,
      notes: 0,
      status: {},
      perChapter: [],
      world: pages.length,
      pages: pages.length,
    }
  }
  const status: Record<string, number> = {}
  for (const s of statusesFor(v.project)) status[s] = 0
  const scenes = v.scenes()
  for (const n of scenes) {
    const k = sceneInfo(n).status ?? 'none'
    status[k] = (status[k] ?? 0) + 1
  }
  // Every chapter, those in parts too (Vault.outline), named with its part.
  const chapters = v.bookFolders({ parts: false })
  return {
    title: v.project.title,
    words: v.words,
    parts: v.outline().parts.length,
    chapters: chapters.length,
    scenes: scenes.length,
    notes: v.documents().length - scenes.length,
    status,
    perChapter: chapters.map((c) => ({
      title: c.title,
      scenes: v.scenes(c.node).length,
      words: c.node.words,
    })),
    world: world?.list().length ?? 0,
  }
}

export interface Problem {
  level: 'error' | 'warning'
  path: string
  message: string
}

/**
 * Checks a project the way a build server would: what would lose data or break an export is an
 * error, what the writer probably meant otherwise is a warning.
 */
export async function validate(v: Vault, world: World | null): Promise<Problem[]> {
  const out: Problem[] = []
  const statuses = new Set(statusesFor(v.project))
  for (const n of v.documents()) {
    const text = await v.fs.read(n.path)
    if (/^---[ \t]*\r?\n/.test(text) && !parseFile(text).yaml)
      out.push({
        level: 'error',
        path: n.path,
        message: 'Front matter could not be read; the file is kept as text.',
      })
    if (n.kind !== 'scene') continue
    const info = sceneInfo(n)
    if (info.status && !statuses.has(info.status))
      out.push({
        level: 'warning',
        path: n.path,
        message: `Status "${info.status}" is not one of this project’s statuses.`,
      })
    if (!world) continue
    for (const name of [...info.cast, ...info.mentioned, ...(info.location ? [info.location] : [])])
      if (!world.find(name))
        out.push({
          level: 'warning',
          path: n.path,
          message: `"${name}" has no ${world.root} entry.`,
        })
  }
  const cover = readPublish(v.project).cover
  if (cover && !(await v.fs.exists(cover)))
    out.push({
      level: 'error',
      path: '.shiro/project.json',
      message: `The cover ${cover} is missing.`,
    })
  return out
}
