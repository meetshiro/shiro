import { sceneInfo } from '../meta'
import type { Vault } from '../vault/vault'
import type { IndexedBook, StoryIndex } from './position'

/** A book of the story index, from an open vault: its project id and its scenes in order. */
export function indexBook(vault: Vault): IndexedBook {
  return {
    id: vault.project.id,
    title: vault.project.title,
    scenes: vault.scenes().map((n) => {
      const t = sceneInfo(n).storyTime
      return { id: n.id, title: n.title, ...(t ? { storyTime: t } : {}), fields: n.meta }
    }),
  }
}

/** The index of a standalone book, or of a series' books in reading order. */
export const storyIndex = (books: IndexedBook[]): StoryIndex => ({ books })

/** A book's position: the start of the book, by its project id (never by its number). */
export const bookId = (vault: Vault) => `book:${vault.project.id}`

/** What the vault knew before a rescan: each scene's path and text, to tell what changed. */
export interface VaultSnapshot {
  paths: Map<string, string>
  bodies: Map<string, string>
  meta: Map<string, string>
}

export function snapshotVault(vault: Vault): VaultSnapshot {
  const paths = new Map<string, string>()
  const bodies = new Map<string, string>()
  const meta = new Map<string, string>()
  for (const n of vault.scenes()) {
    paths.set(n.path, n.id)
    bodies.set(n.id, vault.bodyOf(n.id))
    meta.set(n.id, JSON.stringify(n.meta))
  }
  return { paths, bodies, meta }
}

/**
 * A change on the bus from paths a watcher or a sync reported, once the vault and the World were
 * read again (docs/analysis section 10.1): the scenes at those paths (or that were there), the
 * entries, and every other file. `text` says whether a scene's text changed, not only its fields.
 */
export function changeFromPaths(
  vault: Vault,
  before: VaultSnapshot,
  paths: string[],
  entryAt: (path: string) => string | undefined = () => undefined,
): { scenes: string[]; entries: string[]; files: string[]; text: boolean } {
  const byPath = new Map(vault.scenes().map((n) => [n.path, n.id]))
  const scenes = new Set<string>()
  const entries = new Set<string>()
  const files = new Set<string>()
  let text = false
  for (const raw of paths) {
    const p = raw.replace(/\\/g, '/')
    const id = byPath.get(p) ?? before.paths.get(p)
    if (id) {
      const now = vault.node(id)
      const changed = !now || before.bodies.get(id) !== vault.bodyOf(id) || !before.bodies.has(id)
      const fields = !now || before.meta.get(id) !== JSON.stringify(now.meta)
      if (changed || fields) scenes.add(id)
      if (changed) text = true
      continue
    }
    const e = entryAt(p)
    if (e) entries.add(e)
    else files.add(p)
  }
  return { scenes: [...scenes], entries: [...entries], files: [...files], text }
}
