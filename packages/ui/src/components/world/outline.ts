import type { InjectionKey, Ref } from 'vue'
import type { TabTarget } from '../../composables/useDeskTabs'

/** A row being dragged in the World's outline: an entry, or a folder by its path under the root. */
export type DragRow = { kind: 'entry'; id: string } | { kind: 'folder'; dir: string }

/** Where a drag over a row would land: between rows (a line), or inside the row (a fill). */
export type DropWhere = 'before' | 'after' | 'into'

/** What a row tells the outline about itself while something is dragged over it. */
export interface DropRow {
  /** Unique across the outline, for its highlight. */
  uid: string
  /** The folder the row sits in ('' for the root), and its key in that folder's order. */
  dir: string
  key: string
  /** A folder row: its own path under the root, and whether it is unfolded. */
  folder?: string
  open?: boolean
  /** An entry row: files dropped on it are added to it. */
  entry?: string
}

/** What the outline's rows share with the outline: folding, opening, dragging and the menus. */
export interface OutlineContext {
  /** The entry open now. */
  current: Ref<string | null>
  isOpen: (key: string) => boolean
  toggle: (key: string) => void
  pick: (e: MouseEvent, target: TabTarget, here: () => void) => void
  middle: (e: MouseEvent, target: TabTarget) => void
  openEntry: (id: string) => void
  /** The row a drag is over, by uid, and where it would land. */
  over: Ref<{ uid: string; where: DropWhere } | null>
  /** The row being dragged, faded while it moves. */
  dragging: Ref<DragRow | null>
  dragStart: (e: DragEvent, row: DragRow, name: string) => void
  dragOver: (e: DragEvent, row: DropRow) => void
  dragLeave: (uid: string) => void
  drop: (e: DragEvent, row: DropRow) => void
  dragEnd: () => void
  /** An entry just made or moved, lit for a moment. */
  fresh: Ref<string | null>
  /** Alt+Up and Alt+Down: a row one step up or down in its folder. */
  step: (e: KeyboardEvent, dir: string, key: string) => void
  newEntryIn: (dir: string) => void
  newFolderIn: (dir: string) => void
  renameFolder: (dir: string) => void
  moveFolder: (dir: string) => void
  deleteFolder: (dir: string) => void
  renameEntry: (id: string) => void
  moveEntry: (id: string) => void
  /** Show in Finder (Explorer, Files): desktop only. `path` is a file under the root. */
  canReveal: boolean
  reveal: (path: string) => void
  /** Show in Finder for a folder under the root, made first when it is not on disk yet. */
  revealFolder: (dir: string) => void
  /** A shortcut's hint with this computer's key: ⌘⇧P, or Ctrl+Shift+P. */
  keyHint: (keys: string) => string
}

export const OUTLINE: InjectionKey<OutlineContext> = Symbol('worldOutline')

/** The type of a drag that carries an entry, so a drop can tell it from files. */
export const ENTRY_DRAG = 'application/x-shiro-entry'
/** The type of a drag that carries a folder of the World. */
export const FOLDER_DRAG = 'application/x-shiro-world-folder'
