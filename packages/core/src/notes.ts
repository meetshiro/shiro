import type { BinderNode, Vault } from './vault/vault'

/**
 * Notes (the vault's `Notes/` folder) linked to scenes and World or Research entries. A note keeps
 * the ids it is linked to in its front matter, as `links: [id, ...]`, so the link survives renames
 * and moves on both sides.
 */
export function noteLinks(note: BinderNode): string[] {
  const l = note.meta.links
  return Array.isArray(l) ? l.filter((x): x is string => typeof x === 'string' && !!x) : []
}

/** Every note under `root` in reading order, folders flattened. */
export function allNotes(root: BinderNode): BinderNode[] {
  return root.children.flatMap((c) => (c.kind === 'folder' ? allNotes(c) : [c]))
}

/** The notes linked to a scene or an entry. */
export function notesLinkedTo(vault: Vault, id: string): BinderNode[] {
  return allNotes(vault.notes).filter((n) => noteLinks(n).includes(id))
}

/** Links a note to a scene or entry, or removes the link; the note's text is left alone. */
export async function linkNote(vault: Vault, noteId: string, id: string, on = true) {
  const note = vault.node(noteId)
  if (!note) return
  const have = noteLinks(note)
  if (have.includes(id) === on) return
  await vault.updateMeta(noteId, { links: on ? [...have, id] : have.filter((x) => x !== id) })
}

/** The folders of `Notes/`, the top first, each with its depth, for "Move to". */
export function noteFolders(root: BinderNode, depth = 0): { node: BinderNode; depth: number }[] {
  return [
    { node: root, depth },
    ...root.children.filter((c) => c.kind === 'folder').flatMap((c) => noteFolders(c, depth + 1)),
  ]
}
