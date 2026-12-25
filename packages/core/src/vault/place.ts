import type { BinderNode, Vault } from './vault'

/**
 * Where Write's New puts what it makes (docs/specs/2026-11-22-write-new.md), worked
 * out once so the main button, its tooltip, the menu's hints and an upload agree. The rules are
 * WriteLens's `newFromOutline`, `newScene`, `newChapter` and `newPart`.
 */

export type NewWhat = 'scene' | 'chapter' | 'part'

/** Where the writer is in Write, as the outline knows it. */
export interface NewHere {
  /** The scene the outline marks as current; none while a chapter's or a part's page shows. */
  scene?: string | null
  /** The chapter or part whose page shows. */
  folder?: string | null
  /** The page before or after the story in view: a page's id, or `cover`. */
  page?: string | null
}

export interface Place {
  what: NewWhat
  /** The folder it goes in; null when there is no chapter yet and Chapter 1 is made to hold it. */
  parent: BinderNode | null
  /** Its place in `parent`; undefined: at the end. */
  index?: number
  /** What it comes right after in `parent`, to say where it goes. */
  after?: BinderNode
}

/** What Write's main New button makes where the writer is. */
export function mainNew(v: Vault, here: NewHere): 'scene' | 'chapter' | 'page' {
  if (here.page && here.page !== 'cover' && v.node(here.page) && v.isMatter(here.page))
    return 'page'
  const folder = here.folder ? v.node(here.folder) : undefined
  if (folder && v.isPart(folder)) return 'chapter'
  return 'scene'
}

/** Where a new scene, chapter or part goes from `here`. */
export function placeNew(v: Vault, what: NewWhat, here: NewHere): Place {
  const at = here.folder ? null : (here.scene ?? null)
  const from = at ?? here.folder ?? undefined
  if (what === 'scene') return placeScene(v, at, here.folder ?? null)
  if (what === 'chapter') return placeChapter(v, from)
  const { index } = v.newPartPlace(from)
  const kids = v.manuscript.children
  return {
    what,
    parent: v.manuscript,
    index,
    ...(index > 0 && kids[index - 1] ? { after: kids[index - 1] } : {}),
  }
}

function placeScene(v: Vault, at: string | null, folderId: string | null): Place {
  const anchor = at ? v.node(at) : undefined
  if (anchor?.kind === 'scene') {
    const parent = v.parentOf(anchor.id)
    if (parent) {
      return {
        what: 'scene',
        parent,
        index: parent.children.indexOf(anchor) + 1,
        after: anchor,
      }
    }
  }
  const folder = folderId ? v.node(folderId) : undefined
  if (folder?.kind === 'folder') {
    const last = folder.children.filter((c) => c.kind === 'scene').at(-1)
    if (last) {
      return {
        what: 'scene',
        parent: folder,
        index: folder.children.indexOf(last) + 1,
        after: last,
      }
    }
    return { what: 'scene', parent: folder }
  }
  const first = v.outline().chapters[0]
  return { what: 'scene', parent: first ?? null }
}

function placeChapter(v: Vault, from: string | undefined): Place {
  // After a scene's chapter, or after the chapter itself when its page shows, in the same part;
  // after a scene outside any chapter, in its part or in the book; at the end of a part whose
  // page shows; else at the end of the book, in its last part when the book ends on one.
  const chapter = from ? v.chapterOf(from) : undefined
  const part = from ? v.partOf(from) : undefined
  const last = from ? undefined : v.manuscript.children.at(-1)
  const parent =
    (chapter && v.parentOf(chapter.id)) ?? part ?? (v.isPart(last) ? last! : v.manuscript)
  const at = chapter ?? (from && v.parentOf(from) === parent ? v.node(from) : undefined)
  if (!at) return { what: 'chapter', parent }
  return { what: 'chapter', parent, index: parent.children.indexOf(at) + 1, after: at }
}
