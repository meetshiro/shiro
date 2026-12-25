import { langOf } from '@shiro/core'
import { readsFiles, seePicture, toBase64 } from '@shiro/ai'
import { mediaType, namedAfterFile, type Entry } from '@shiro/core'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { shrinkImage } from '../chatUploads'
import { useAiStore } from './ai'
import { useWorkspaceStore } from './workspace'

/** What Shiro filled on a picture, kept in its front matter until the writer changes it. */
export type PictureFill = 'name' | 'description'

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
}

/** Locked (docs/world, "Locks"): Shiro does not name it or write about it, nor does Undo. */
const locked = (e: Entry) => e.data.locked === true

/** The fields Shiro filled and the writer has not changed since. */
export function filledBy(e: Entry): PictureFill[] {
  const v = e.data.ai_filled
  return Array.isArray(v)
    ? v.filter((x): x is PictureFill => x === 'name' || x === 'description')
    : []
}

/**
 * Pictures dropped into World (docs/world/pictures.md): the Pictures model (Settings › Models)
 * looks at each once, names it while it still carries its file's name, and writes what it shows
 * under "What's in it" while that is empty. Both are marked as Shiro's (`ai_filled`) until the
 * writer changes them; Undo puts the file's name back and clears the description.
 */
export const usePicturesStore = defineStore('pictures', () => {
  const ai = useAiStore()
  const workspace = useWorkspaceStore()
  /** Pictures being looked at now, by id. */
  const seeing = ref(new Set<string>())
  /** Why the last look gave nothing, by id: no model that sees images, or it failed. */
  const missed = ref(new Map<string, 'blind' | 'failed'>())

  /** Whether a picture has something left for Shiro to fill. */
  function wants(e: Entry) {
    return namedAfterFile(e) || !String(e.data.description ?? '').trim()
  }

  async function see(id: string, opts: { force?: boolean } = {}) {
    const w = workspace.world
    const e = w?.get(id)
    if (!w || !e || e.kind !== 'picture' || locked(e) || seeing.value.has(id) || ai.toolsOff) return
    if (!opts.force && !wants(e)) return
    const file = e.media.find((m) => mediaType(m) === 'image')
    const mime = MIME[file?.split('.').pop()?.toLowerCase() ?? '']
    if (!file || !mime) return
    seeing.value = new Set([...seeing.value, id])
    missed.value.delete(id)
    try {
      const m = await ai.handle('picture-names', null, undefined, undefined, { quiet: true })
      if (!m || !readsFiles(m.profile).includes('image')) {
        missed.value = new Map(missed.value).set(id, 'blind')
        return
      }
      let data = await w.fs.readBytes(file)
      let type = mime
      const small = await shrinkImage(data, mime).catch(() => null)
      if (small) {
        data = small
        type = 'image/jpeg'
      }
      const language = langOf(workspace.vault?.project.language)
      const read = await seePicture(m, { mime: type, data: toBase64(data) }, language)
      if (!read) {
        missed.value = new Map(missed.value).set(id, 'failed')
        return
      }
      // The writer may have named it or written about it while the model looked.
      const now = w.get(id)
      if (!now || locked(now)) return
      const filled = new Set(filledBy(now))
      const patch: Record<string, unknown> = {}
      const named = read.name && (namedAfterFile(now) || filled.has('name'))
      const described =
        read.description &&
        (!String(now.data.description ?? '').trim() || filled.has('description'))
      if (described) {
        patch.description = read.description
        filled.add('description')
      }
      if (named) filled.add('name')
      if (!named && !described) return
      patch.ai_filled = [...filled]
      await w.update(id, patch)
      if (named && read.name !== now.name) await w.rename(id, read.name)
      workspace.touchWorld()
    } catch {
      missed.value = new Map(missed.value).set(id, 'failed')
    } finally {
      const next = new Set(seeing.value)
      next.delete(id)
      seeing.value = next
    }
  }

  /** The writer changed a field Shiro filled: it is theirs now. */
  async function own(id: string, field: PictureFill) {
    const w = workspace.world
    const e = w?.get(id)
    if (!w || !e || locked(e) || !filledBy(e).includes(field)) return
    const rest = filledBy(e).filter((f) => f !== field)
    await w.update(id, { ai_filled: rest.length ? rest : undefined })
  }

  /** Undo: the file's name back, the description emptied, nothing marked as Shiro's. */
  async function undo(id: string) {
    const w = workspace.world
    const e = w?.get(id)
    if (!w || !e || locked(e)) return
    const filled = filledBy(e)
    const file = e.media[0]
    await w.update(id, {
      ai_filled: undefined,
      ...(filled.includes('description') ? { description: undefined } : {}),
    })
    if (filled.includes('name') && file) {
      const stem = file.slice(file.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '')
      if (stem !== e.name) await w.rename(id, stem)
    }
    workspace.touchWorld()
  }

  return { seeing, missed, see, own, undo, wants }
})
