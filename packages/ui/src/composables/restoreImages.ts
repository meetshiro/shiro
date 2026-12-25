import { fileEntriesOf, restoreImages, type BlobRef } from '@shiro/core'
import { useWorkspaceStore } from '../stores/workspace'

/**
 * Restored text brings its images back (public docs/files/never-lose-a-file.md, C4). A cloud
 * version records the files its text pointed to; the text read from it is remembered here with
 * them, so the restore that follows links back exactly those files.
 */
const recorded = new Map<string, Record<string, BlobRef>>()

/** Remembers the files a cloud version's text pointed to, for its restore. */
export function rememberImages(text: string, images?: Record<string, BlobRef>) {
  if (!images || !Object.keys(images).length) return
  recorded.set(text, images)
  if (recorded.size > 50) recorded.delete(recorded.keys().next().value!)
}

/**
 * Before restored text is saved into a cloud project: its images the map lost are linked back
 * (kept from quarantine on Shiro Cloud, never uploaded again). Returns the text, pointing to a
 * renamed copy when another file sits at an image's path now. Offline or on a local project it
 * changes nothing: an image that cannot come back shows as a placeholder that names it.
 */
export async function bringBackImages(text: string): Promise<string> {
  const workspace = useWorkspaceStore()
  // Through the store: this runs after awaits, outside any component's setup.
  const cloud = workspace.cloud()
  const id = workspace.currentId
  const v = workspace.vault
  if (!cloud || !id || !v || cloud.state.offlineMode) return text
  // Null for a local book, and for an encrypted one: its paths never leave the device.
  const lost = cloud.lostFiles(id)
  const fs = fileEntriesOf(v.fs)
  if (!lost || !fs) return text
  try {
    const r = await restoreImages(fs, text, lost, recorded.get(text))
    return r.text
  } catch {
    return text
  }
}

/** After an undo or an alternative switch: the scenes it touched get their images back. */
export async function healScenes(ids: Iterable<string>) {
  const v = useWorkspaceStore().vault
  if (!v) return
  for (const id of new Set(ids)) {
    if (!v.node(id)) continue
    const { body } = await v.readScene(id).catch(() => ({ body: null }))
    if (body === null) continue
    const next = await bringBackImages(body)
    if (next !== body) await v.saveScene(id, next)
  }
}
