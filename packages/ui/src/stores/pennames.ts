import {
  base64,
  bookCopy,
  bookPenNameId,
  cleanPenNames,
  copyIsStale,
  imageInfo,
  newPenName,
  PEN_NAME_PHOTO_MAX_BYTES,
  PEN_NAME_PHOTO_MAX_SIDE,
  readBookPenName,
  readPublish,
  sha256,
  Vault,
  type PenName,
  type PenNamePhoto,
  type PublishInfo,
  trashAside,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, inject, ref, watch } from 'vue'
import { BackendKey } from '../backend/types'
import { useWorkspaceStore } from './workspace'

const KEY = 'shiro.penNames'
const photoKey = (hash: string) => `${KEY}.photo.${hash}`

interface Saved {
  list?: unknown
  /** Changed while signed in but away from Shiro Cloud: sent when it is reached again. */
  unsent?: boolean
  /** Photos the account already holds, by hash. */
  uploaded?: string[]
}

function load(): Saved {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') as Saved
  } catch {
    return {}
  }
}

export function fromBase64(s: string): Uint8Array {
  const bin = atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export function readPhoto(hash: string): Uint8Array | null {
  try {
    const s = globalThis.localStorage?.getItem(photoKey(hash))
    return s ? fromBase64(s) : null
  } catch {
    return null
  }
}

export function keepPhoto(hash: string, data: Uint8Array): boolean {
  try {
    globalThis.localStorage?.setItem(photoKey(hash), base64(data))
    return true
  } catch {
    return false
  }
}

/** Why a photo was not taken. */
export type PhotoError = 'type' | 'large' | 'save'

/**
 * A photo as pen names keep it: a JPEG, or a PNG when it has transparency, no longer than 1,200
 * pixels on its longer side. Drawn in the browser; a photo already small enough is kept as it is.
 */
export async function preparePhoto(
  data: Uint8Array,
): Promise<{ data: Uint8Array; type: PenNamePhoto['type']; width: number; height: number }> {
  const info = imageInfo(data)
  if (!info || info.type === 'image/gif') throw new Error('type')
  const fits =
    Math.max(info.width, info.height) <= PEN_NAME_PHOTO_MAX_SIDE &&
    data.length <= PEN_NAME_PHOTO_MAX_BYTES
  if (fits) return { data, type: info.type, width: info.width, height: info.height }
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type: info.type }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const scale = Math.min(1, PEN_NAME_PHOTO_MAX_SIDE / Math.max(info.width, info.height))
    const w = Math.max(1, Math.round(info.width * scale))
    const h = Math.max(1, Math.round(info.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    canvas.getContext('2d')!.drawImage(img, 0, 0, w, h)
    const type = info.type === 'image/png' ? 'image/png' : 'image/jpeg'
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, 0.85))
    if (!blob) throw new Error('type')
    let out = new Uint8Array(await blob.arrayBuffer())
    let outType: PenNamePhoto['type'] = type
    // A PNG photograph can stay large: a JPEG is far smaller.
    if (out.length > PEN_NAME_PHOTO_MAX_BYTES && type === 'image/png') {
      const jpeg = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.85))
      if (jpeg) {
        out = new Uint8Array(await jpeg.arrayBuffer())
        outType = 'image/jpeg'
      }
    }
    if (out.length > PEN_NAME_PHOTO_MAX_BYTES) throw new Error('large')
    return { data: out, type: outType, width: w, height: h }
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * The writer's pen names (docs/pen-names, Settings › Pen names). Kept on this device and, once
 * signed in, with the account, like shortcuts: at sign-in the account's list wins; a device that
 * changed its list away from Shiro Cloud sends it up. Photos are kept apart, by hash.
 */
export const usePenNamesStore = defineStore('penNames', () => {
  const backend = inject(BackendKey, null)
  const cloud = backend?.cloud ?? null
  const saved = load()
  const list = ref<PenName[]>(cleanPenNames(saved.list))
  const unsent = ref(saved.unsent ?? false)
  const uploaded = new Set(saved.uploaded ?? [])
  /** Bumps when a photo arrives, so pictures shown recompute. */
  const photoVersion = ref(0)
  let sending = 0
  let queue: Promise<void> = Promise.resolve()

  const signedIn = computed(() => !!cloud?.signedIn)

  function get(id: string | null | undefined): PenName | null {
    return (id && list.value.find((p) => p.id === id)) || null
  }

  function save() {
    try {
      globalThis.localStorage?.setItem(
        KEY,
        JSON.stringify({
          list: list.value,
          unsent: unsent.value,
          uploaded: [...uploaded],
        } satisfies Saved),
      )
    } catch {
      // Storage can be unavailable; the list then lasts for the session only.
    }
    sweep()
  }

  /** Photos no pen name names any more are dropped from this device. */
  function sweep() {
    const used = new Set(list.value.map((p) => p.photo?.hash).filter(Boolean))
    try {
      const store = globalThis.localStorage
      if (!store) return
      for (let i = store.length - 1; i >= 0; i--) {
        const k = store.key(i)
        if (!k?.startsWith(`${KEY}.photo.`)) continue
        if (!used.has(k.slice(`${KEY}.photo.`.length))) store.removeItem(k)
      }
    } catch {
      // Nothing to sweep.
    }
  }

  function push() {
    if (!cloud?.signedIn) return
    unsent.value = true
    save()
    if (!cloud.reachable) return
    sending++
    queue = queue.then(async () => {
      try {
        await cloud.updateAccount({ penNames: list.value })
        // The list first, then its photos: the server only takes photos the list names.
        for (const p of list.value) {
          const hash = p.photo?.hash
          if (!hash || uploaded.has(hash)) continue
          const data = readPhoto(hash)
          if (!data) continue
          await cloud.api.putPenNamePhoto(hash, data)
          uploaded.add(hash)
        }
        unsent.value = false
        save()
      } catch {
        unsent.value = true
        save()
      } finally {
        sending--
      }
    })
  }

  function commit(next: PenName[]) {
    list.value = cleanPenNames(next)
    save()
    push()
  }

  /** A new pen name with this name, at the end of the list. */
  function create(name: string): PenName {
    const p = newPenName(name)
    commit([...list.value, p])
    return list.value.find((x) => x.id === p.id) ?? p
  }

  /** Changes a pen name; its `rev` goes up, so the books using it take the change. */
  function update(id: string, patch: Partial<Omit<PenName, 'id' | 'rev'>>) {
    const cur = get(id)
    if (!cur) return
    const next: PenName = { ...cur, ...patch, rev: cur.rev + 1 }
    for (const [k, v] of Object.entries(patch)) if (v === undefined) delete (next as never)[k]
    if (JSON.stringify({ ...next, rev: cur.rev }) === JSON.stringify(cur)) return
    commit(list.value.map((p) => (p.id === id ? next : p)))
  }

  function remove(id: string) {
    commit(list.value.filter((p) => p.id !== id))
  }

  /** Takes a JPEG or PNG for a pen name's photo. Resolves to why it was refused, or null. */
  async function setPhoto(id: string, data: Uint8Array): Promise<PhotoError | null> {
    let ready: Awaited<ReturnType<typeof preparePhoto>>
    try {
      ready = await preparePhoto(data)
    } catch (e) {
      return (e as Error).message === 'large' ? 'large' : 'type'
    }
    const hash = await sha256(ready.data)
    if (!keepPhoto(hash, ready.data)) return 'save'
    photoVersion.value++
    update(id, { photo: { hash, type: ready.type, width: ready.width, height: ready.height } })
    return null
  }

  function removePhoto(id: string) {
    update(id, { photo: undefined })
  }

  const fetching = new Map<string, Promise<Uint8Array | null>>()
  /** A photo's bytes: from this device, else from the account (and kept here). */
  async function photoBytes(hash: string): Promise<Uint8Array | null> {
    const here = readPhoto(hash)
    if (here) return here
    if (!cloud?.signedIn || !cloud.reachable) return null
    let f = fetching.get(hash)
    if (!f) {
      f = cloud.api
        .penNamePhoto(hash)
        .then(async (data) => {
          if (!(data instanceof Uint8Array) || (await sha256(data)) !== hash) return null
          keepPhoto(hash, data)
          uploaded.add(hash)
          photoVersion.value++
          return data
        })
        .catch(() => null)
        .finally(() => fetching.delete(hash))
      fetching.set(hash, f)
    }
    return f
  }

  // ---------------------------------------------------------------- books

  /** Ticks when the open book's copy of its pen name was written, so Publish reads it again. */
  const bookVersion = ref(0)

  /**
   * Gives a book `p`: its copy in `.shiro/project.json` and the photo file next to the cover.
   * `own`: chosen for this book in Details rather than taken from its series. `projectId`, for a
   * cloud book, so Shiro Cloud knows its pen name.
   */
  async function applyTo(v: Vault, p: PenName, own: boolean, projectId?: string | null) {
    const pub = readPublish(v.project)
    const old = readBookPenName(pub.penName)
    let copy = bookCopy(p)
    if (copy.photo) {
      const path = copy.photo.path
      const same =
        old?.photo?.hash === copy.photo.hash && (await v.fs.exists(path).catch(() => false))
      if (!same) {
        const data = await photoBytes(copy.photo.hash)
        if (data) {
          await v.fs.mkdir('assets')
          // The book's earlier photo at that place goes to the trash, never over.
          await trashAside(v.fs, path, 'photo-replaced')
          await v.fs.writeBytes(path, data)
        } else {
          // Not on this device yet: the book goes without until it is.
          copy = { ...copy }
          delete copy.photo
        }
      }
    }
    if (old?.photo && old.photo.path !== copy.photo?.path)
      await trashAside(v.fs, old.photo.path, 'photo-replaced').catch(() => undefined)
    const next: PublishInfo = { ...pub, penName: copy }
    if (own) next.penNameOwn = true
    else delete next.penNameOwn
    await v.saveProject({ publish: next })
    const w = useWorkspaceStore()
    if (w.vault === v) bookVersion.value++
    if (projectId && cloud?.isCloud(projectId)) void cloud.setPenName(projectId, p.id)
  }

  /** Brings the open book's copy up to date with its pen name in the list, when there. */
  let syncing: Promise<void> = Promise.resolve()
  function syncOpen(): Promise<void> {
    syncing = syncing
      .then(async () => {
        const w = useWorkspaceStore()
        const v = w.vault
        if (!v) return
        const pub = readPublish(v.project)
        const p = get(bookPenNameId(pub, w.series?.file.penName))
        if (p && copyIsStale(pub, p)) await applyTo(v, p, !!pub.penNameOwn, w.currentId)
      })
      .catch(() => undefined)
    return syncing
  }

  /**
   * Gives every book of the open series that Shiro can open the series' pen name, except books
   * that chose another in their own Details. Resolves to those books, by id.
   */
  async function applyToSeries(
    id: string | null,
  ): Promise<{ id: string; title: string; penName: string }[]> {
    const w = useWorkspaceStore()
    const s = w.series
    if (!s) return []
    const p = get(id)
    const differ: { id: string; title: string; penName: string }[] = []
    for (const m of s.members) {
      if (m.kind !== 'book' || !m.id) continue
      try {
        const v =
          m.id === w.currentId && w.vault ? w.vault : await Vault.open(await backend!.fs(m.id))
        const pub = readPublish(v.project)
        const theirs = readBookPenName(pub.penName)
        if (pub.penNameOwn && theirs && theirs.id !== id) {
          differ.push({ id: m.id, title: m.title, penName: theirs.name })
          continue
        }
        if (p && copyIsStale({ ...pub, penNameOwn: false }, p)) await applyTo(v, p, false, m.id)
        else if (p && pub.penNameOwn) await applyTo(v, p, false, m.id)
      } catch {
        // A book that cannot be opened is left as it is.
      }
    }
    return differ
  }

  /** The books of the open series whose own pen name differs from the series'. */
  async function seriesDiffer(): Promise<{ id: string; title: string; penName: string }[]> {
    const w = useWorkspaceStore()
    const s = w.series
    const id = s?.file.penName
    if (!s || !id) return []
    const out: { id: string; title: string; penName: string }[] = []
    for (const m of s.members) {
      if (m.kind !== 'book' || !m.id) continue
      try {
        const v =
          m.id === w.currentId && w.vault ? w.vault : await Vault.open(await backend!.fs(m.id))
        const pub = readPublish(v.project)
        const theirs = readBookPenName(pub.penName)
        if (pub.penNameOwn && theirs && theirs.id !== id)
          out.push({ id: m.id, title: m.title, penName: theirs.name })
      } catch {
        // Left out.
      }
    }
    return out
  }

  /** Gives a book of the open series its series' pen name, clearing its own choice. */
  async function useSeriesFor(projectId: string) {
    const w = useWorkspaceStore()
    const p = get(w.series?.file.penName)
    if (!p) return
    const v =
      projectId === w.currentId && w.vault
        ? w.vault
        : await Vault.open(await backend!.fs(projectId))
    await applyTo(v, p, false, projectId)
  }

  /**
   * Gives a book a pen name from Home, open or not, as its own choice (unless it is the open
   * series' own pen name, which it then follows).
   */
  async function giveTo(projectId: string, id: string) {
    const w = useWorkspaceStore()
    const p = get(id)
    if (!p) return
    const v = await w.bookVault(projectId)
    const own = !(projectId === w.currentId && w.series?.file.penName === id)
    await applyTo(v, p, own, projectId)
    await w.refresh()
  }

  watch(list, () => void syncOpen())

  // The account was read: at sign-in, at start and after each change sent from here.
  if (cloud)
    watch(
      () => cloud.state.account,
      (account) => {
        if (!account || sending > 0) return
        if (unsent.value || (account.penNames === undefined && list.value.length)) return push()
        if (account.penNames === undefined) return
        const theirs = cleanPenNames(account.penNames)
        // What the account holds is uploaded, by definition.
        for (const p of theirs) if (p.photo) uploaded.add(p.photo.hash)
        if (JSON.stringify(theirs) === JSON.stringify(list.value)) return
        list.value = theirs
        save()
      },
      { immediate: true },
    )
  if (cloud)
    watch(
      () => cloud.reachable,
      (reachable) => reachable && unsent.value && push(),
    )

  // Another window of the desktop app changed the list.
  globalThis.addEventListener?.('storage', (e: StorageEvent) => {
    if (e.key !== KEY || !e.newValue) return
    try {
      const other = JSON.parse(e.newValue) as Saved
      list.value = cleanPenNames(other.list)
      unsent.value = other.unsent ?? false
    } catch {
      // Not ours to read.
    }
  })

  return {
    list,
    signedIn,
    photoVersion,
    get,
    create,
    update,
    remove,
    setPhoto,
    removePhoto,
    photoBytes,
    bookVersion,
    applyTo,
    syncOpen,
    applyToSeries,
    seriesDiffer,
    useSeriesFor,
    giveTo,
  }
})
