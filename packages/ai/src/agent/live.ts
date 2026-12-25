import { findScene, isHidden, isLocked, type Book } from './book'
import { partialJsonField } from './structured'

/**
 * An edit of the manuscript while the model is still writing it, for the editor to show as it
 * comes: the passage it replaces struck through and the new words arriving after it, or the new
 * words arriving beside their anchor. Nothing in the text changes until the edit lands.
 */
export interface LiveEdit {
  /** The scene's id. */
  scene: string
  /** replace: `old` gives way to `text`. insert: `text` goes before or after `anchor`, or at the end. */
  kind: 'replace' | 'insert'
  old?: string
  anchor?: string
  position?: 'before' | 'after'
  /** A whole scene written into an empty one: shown only while the scene is empty. */
  full?: boolean
  /** The new words so far, in Markdown. */
  text: string
  /** Who writes, when not Shiro itself: an outside agent's name ("Cursor"). */
  by?: string
  /**
   * A take of the scene being made (its name, "B"): not in the book, so never written into the
   * text. The editor says the take is being made, its words counting up, while it plays.
   */
  take?: string
  /**
   * The page is Shiro's while it writes (With AI's first draft): its words carry no wash on their
   * way in and no mark once they land, so a scene landing changes nothing on screen.
   */
  quiet?: boolean
  /**
   * The scene holds only a template's headings and prompts (core `unwritten`): with `full`, they
   * give way whole to the words on their way, which are laid under the same headings.
   */
  unwritten?: boolean
  /**
   * Shiro's caret waits for a scene's first words (With AI's first draft): what Shiro does
   * meanwhile, and the brief's lines once written, said at the caret until the words come.
   */
  waiting?: {
    doing: 'reading' | 'planning' | 'brief' | 'chapter' | 'comments' | null
    brief: string[]
  }
}

/** The scene a tool's input names, if Shiro may write in it. */
function sceneFor(b: Book, ref: string): string | null {
  const n = findScene(b, ref)
  return n && !isHidden(b, n.id) && !isLocked(b, n.id) ? n.id : null
}

/**
 * Reads the input of an `edit` call as it streams, once it says where the change goes. Null for
 * another tool, an alternative outside the book, or until the scene and the passage it changes
 * have arrived whole.
 */
export function liveEdit(b: Book, tool: string, json: string): LiveEdit | null {
  if (tool !== 'edit') return null
  const action = partialJsonField(json, 'action')
  const scene = partialJsonField(json, 'scene')
  if (!action?.closed || !scene?.closed) return null
  // An alternative is not in the book: nothing on the page changes.
  if (partialJsonField(json, 'alternative')?.value) return null
  const id = sceneFor(b, scene.value)
  if (!id) return null
  if (action.value === 'replace') {
    const old = partialJsonField(json, 'old')
    if (!old?.closed || !old.value.trim()) return null
    return {
      scene: id,
      kind: 'replace',
      old: old.value,
      text: partialJsonField(json, 'new')?.value ?? '',
    }
  }
  if (action.value === 'insert') {
    const anchor = partialJsonField(json, 'anchor')
    if (!anchor?.closed || !anchor.value.trim()) return null
    // The position may come after the text: after the anchor until it says otherwise.
    const position = partialJsonField(json, 'position')
    return {
      scene: id,
      kind: 'insert',
      anchor: anchor.value,
      position: position?.closed && position.value === 'before' ? 'before' : 'after',
      text: partialJsonField(json, 'text')?.value ?? '',
    }
  }
  if (action.value === 'full') {
    const text = partialJsonField(json, 'text') ?? partialJsonField(json, 'new')
    return { scene: id, kind: 'insert', full: true, text: text?.value ?? '' }
  }
  return null
}

/** The `write` tool's prose as the Write model streams it, beside its anchor or at the end. */
export function liveWrite(
  b: Book,
  ref: string,
  anchor: string | undefined,
  position: 'before' | 'after' | undefined,
  text: string,
): LiveEdit | null {
  const id = sceneFor(b, ref)
  if (!id) return null
  return {
    scene: id,
    kind: 'insert',
    ...(anchor ? { anchor, position: position ?? 'after' } : {}),
    text,
  }
}
