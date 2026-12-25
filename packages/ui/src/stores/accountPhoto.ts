import { ACCOUNT_PHOTO_SIDE, sha256, type PenNamePhoto } from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useBackend } from '../backend/types'
import { keepPhoto, readPhoto, type PhotoError } from './pennames'

/** Larger than this, a picture is refused before it is even drawn. */
const MAX_INPUT_BYTES = 25_000_000

/**
 * A picture as the account keeps it: the middle square of the image, drawn on a white ground (a
 * transparent PNG stays readable on any theme), at most `ACCOUNT_PHOTO_SIDE` a side, as a JPEG.
 */
export async function squarePhoto(
  data: Uint8Array,
): Promise<{ data: Uint8Array; photo: Omit<PenNamePhoto, 'hash'> }> {
  if (data.length > MAX_INPUT_BYTES) throw new Error('large')
  const url = URL.createObjectURL(new Blob([data as BlobPart]))
  try {
    const img = new Image()
    img.src = url
    await img.decode().catch(() => {
      throw new Error('type')
    })
    const w = img.naturalWidth
    const h = img.naturalHeight
    if (!w || !h) throw new Error('type')
    const crop = Math.min(w, h)
    const side = Math.min(ACCOUNT_PHOTO_SIDE, crop)
    const canvas = document.createElement('canvas')
    canvas.width = side
    canvas.height = side
    const g = canvas.getContext('2d')!
    g.fillStyle = '#fff'
    g.fillRect(0, 0, side, side)
    g.imageSmoothingQuality = 'high'
    g.drawImage(img, (w - crop) / 2, (h - crop) / 2, crop, crop, 0, 0, side, side)
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.88))
    if (!blob) throw new Error('type')
    return {
      data: new Uint8Array(await blob.arrayBuffer()),
      photo: { type: 'image/jpeg', width: side, height: side },
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * The writer's picture (Settings › Profile), shown in place of their initials on the rail, in
 * the avatar menu and atop You. Kept with the account like a pen name's photo: the account names
 * it by hash, then the bytes follow; this device keeps a copy so it shows offline.
 */
export const useAccountPhotoStore = defineStore('accountPhoto', () => {
  const cloud = useBackend().cloud ?? null
  const photo = computed(() => cloud?.state.account?.photo ?? null)
  /** Bytes this device has just made, before the account has them. */
  const fresh = new Map<string, Uint8Array>()
  const url = ref<string | null>(null)
  const busy = ref(false)
  let shown: string | null = null

  async function bytes(hash: string): Promise<Uint8Array | null> {
    const here = fresh.get(hash) ?? readPhoto(hash)
    if (here || !cloud?.signedIn) return here
    try {
      const data = await cloud.api.penNamePhoto(hash)
      if (!(data instanceof Uint8Array) || (await sha256(data)) !== hash) return null
      keepPhoto(hash, data)
      return data
    } catch {
      return null
    }
  }

  watch(
    () => photo.value?.hash,
    async (hash) => {
      if (shown) URL.revokeObjectURL(shown)
      shown = null
      url.value = null
      if (!hash) return
      const data = await bytes(hash)
      if (!data || photo.value?.hash !== hash) return
      shown = URL.createObjectURL(new Blob([data as BlobPart], { type: photo.value.type }))
      url.value = shown
    },
    { immediate: true },
  )

  /** Takes an image file for the picture. Resolves to why it was refused, or null. */
  async function set(data: Uint8Array): Promise<PhotoError | null> {
    if (!cloud) return 'save'
    busy.value = true
    try {
      let ready: Awaited<ReturnType<typeof squarePhoto>>
      try {
        ready = await squarePhoto(data)
      } catch (e) {
        return (e as Error).message === 'large' ? 'large' : 'type'
      }
      const hash = await sha256(ready.data)
      fresh.set(hash, ready.data)
      keepPhoto(hash, ready.data)
      try {
        // The account names it first: the server only takes a photo the account names.
        await cloud.updateAccount({ photo: { hash, ...ready.photo } })
        await cloud.api.putPenNamePhoto(hash, ready.data)
      } catch {
        return 'save'
      }
      return null
    } finally {
      busy.value = false
    }
  }

  /** Back to the initials. */
  async function remove(): Promise<boolean> {
    if (!cloud) return false
    busy.value = true
    try {
      await cloud.updateAccount({ photo: null })
      return true
    } catch {
      return false
    } finally {
      busy.value = false
    }
  }

  return { photo, url, busy, set, remove }
})
