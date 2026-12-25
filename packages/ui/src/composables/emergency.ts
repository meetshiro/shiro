/** Whatever holds the text: only its project's id is read. */
type Vault = { project: { id: string } }

/**
 * The last place text waits when the project's own disk takes nothing (unplugged, full,
 * read-only, a network drive gone): this app's storage, which lives elsewhere. Written only when
 * a recovery copy could not be, read back when the scene opens, cleared once it is saved.
 */
const PREFIX = 'shiro.unsaved'
const key = (v: Vault, id: string) => `${PREFIX}:${v.project.id}:${id}`
/** Keys written in this window, so clearing costs nothing when there is none. */
const held = new Set<string>()

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export const emergency = {
  save(v: Vault, id: string, text: string) {
    const k = key(v, id)
    try {
      storage()?.setItem(k, text)
      held.add(k)
    } catch {
      // Full as well: the text is still in the editor, and saving is tried again.
    }
  },
  read(v: Vault, id: string): string | null {
    try {
      const text = storage()?.getItem(key(v, id)) ?? null
      // A copy another window left while this one was open: once read here, it is this
      // window's to clear, or it would put the scene back each time the scene is opened.
      if (text !== null) held.add(key(v, id))
      return text
    } catch {
      return null
    }
  },
  clear(v: Vault, id: string) {
    const k = key(v, id)
    if (!held.has(k) && !initial().has(k)) return
    held.delete(k)
    initialKeys?.delete(k)
    try {
      storage()?.removeItem(k)
    } catch {
      // Nothing more to do.
    }
  },
}

/** Keys left by an earlier session, read once. */
let initialKeys: Set<string> | null = null
function initial(): Set<string> {
  if (initialKeys) return initialKeys
  initialKeys = new Set()
  const s = storage()
  try {
    for (let i = 0; s && i < s.length; i++) {
      const k = s.key(i)
      if (k?.startsWith(`${PREFIX}:`)) initialKeys.add(k)
    }
  } catch {
    // No storage: nothing was left.
  }
  return initialKeys
}
