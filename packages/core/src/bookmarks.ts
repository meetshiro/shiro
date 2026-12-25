import type { EntryKind } from './world/kinds'
import type { World } from './world/world'
import type { BinderNode, Vault } from './vault/vault'

/**
 * A starred item of one project, kept in `.shiro/bookmarks.json` in the writer's order (the order
 * it was starred, until moved): a scene or note of the book (`doc`), a chapter or a folder of notes
 * (`folder`, whose id is its path and follows it when it is renamed or moved), an entry of its
 * World or Research, sources included, or a Media board.
 */
export interface Bookmark {
  kind: 'doc' | 'folder' | 'entry' | 'board'
  id: string
}

const KINDS: readonly Bookmark['kind'][] = ['doc', 'folder', 'entry', 'board']

/** A bookmark that still points at something, with what the lists show of it. */
export interface BookmarkItem extends Bookmark {
  /** What it is: a scene, a note, a chapter, a folder of notes, the entry's kind, or a board. */
  type: 'scene' | 'note' | 'chapter' | 'folder' | 'board' | EntryKind
  title: string
}

const same = (a: Bookmark, b: Bookmark) => a.kind === b.kind && a.id === b.id

export function isBookmarked(list: Bookmark[], b: Bookmark): boolean {
  return list.some((x) => same(x, b))
}

/** Stars an item at the end of the list, or takes its star away. */
export function toggleBookmark(list: Bookmark[], b: Bookmark): Bookmark[] {
  return isBookmarked(list, b)
    ? list.filter((x) => !same(x, b))
    : [...list, { kind: b.kind, id: b.id }]
}

/**
 * Moves a bookmark just before or after another one. The list's own order is kept for the rest,
 * hidden bookmarks included; a bookmark that is not in the list leaves it unchanged.
 */
export function moveBookmark(
  list: Bookmark[],
  b: Bookmark,
  target: Bookmark,
  place: 'before' | 'after',
): Bookmark[] {
  const moving = list.find((x) => same(x, b))
  if (!moving || same(b, target) || !isBookmarked(list, target)) return list
  const rest = list.filter((x) => x !== moving)
  const at = rest.findIndex((x) => same(x, target)) + (place === 'after' ? 1 : 0)
  return [...rest.slice(0, at), moving, ...rest.slice(at)]
}

/**
 * The bookmarks whose scene, note, folder, entry or board exists. The others stay in the file, hidden, so
 * one that comes back from the trash keeps its star.
 */
export function resolveBookmarks(
  list: Bookmark[],
  vault: Vault,
  world: World | null,
): BookmarkItem[] {
  const out: BookmarkItem[] = []
  for (const b of list) {
    if (b.kind === 'doc') {
      const n = vault.node(b.id)
      if (n && (n.kind === 'scene' || n.kind === 'note'))
        out.push({ ...b, type: n.kind, title: n.title })
    } else if (b.kind === 'folder') {
      // Manuscript and Notes themselves are not starred; folders under Manuscript are chapters.
      const n = vault.node(b.id)
      if (n?.kind === 'folder' && n !== vault.manuscript && n !== vault.notes)
        out.push({ ...b, type: inside(vault.manuscript, n) ? 'chapter' : 'folder', title: n.title })
    } else if (b.kind === 'entry') {
      const e = world?.get(b.id)
      if (e) out.push({ ...b, type: e.kind, title: e.name })
    } else {
      const board = world?.boards.find((x) => x.id === b.id)
      if (board) out.push({ ...b, type: 'board', title: board.name })
    }
  }
  return out
}

const inside = (root: BinderNode, n: BinderNode) => n.path.startsWith(`${root.path}/`)

/** Reads a bookmarks file, keeping only well-formed, distinct entries. */
export function parseBookmarks(text: string): Bookmark[] {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return []
  }
  if (!Array.isArray(raw)) return []
  const out: Bookmark[] = []
  for (const x of raw as ({ kind?: unknown; id?: unknown } | null)[]) {
    const kind = KINDS.find((k) => k === x?.kind)
    if (!kind || typeof x?.id !== 'string' || !x.id) continue
    const b = { kind, id: x.id }
    if (!isBookmarked(out, b)) out.push(b)
  }
  return out
}
