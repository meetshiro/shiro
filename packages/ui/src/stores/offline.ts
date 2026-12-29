import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { ProjectSummary } from '@shiro/core'
import { useBackend } from '../backend/types'
import { changedCounts, type DeviceBook, type FilesOver } from '../cloud/offline'

/**
 * What works without a connection, said the same way everywhere:
 * which cloud books are on this device and which need a connection (Home), when this device last
 * reached Shiro Cloud and what waits to go (the sync dot), books downloaded by hand and the space
 * they take (Settings › Offline), and the one rule for what needs Shiro Cloud: it stays where it
 * is, marked, and says "Needs a connection" rather than failing.
 */
export const useOfflineStore = defineStore('offline', () => {
  const backend = useBackend()
  const cloud = backend.cloud ?? null

  /** Signed in to Shiro Cloud here: cloud books, and this record of them. */
  const signedIn = computed(() => !!cloud?.state.account)
  /** Shiro Cloud can be reached now (Offline mode, no network, or a network that leads nowhere). */
  const online = computed(
    () => !cloud || (cloud.state.online !== false && !cloud.state.offlineMode),
  )
  /** Why not: `offline` (no network or Offline mode) or `away` (a network that does not reach it). */
  const reach = computed(() =>
    !cloud ? 'online' : cloud.state.offlineMode ? 'offline' : (cloud.state.reach ?? 'online'),
  )
  /** The app opens without a connection here (the Mac and iPhone apps), so a Settings page. */
  const opensOffline = computed(() => !!backend.opensOffline && signedIn.value)

  const book = (id: string): DeviceBook | null => cloud?.deviceBook?.(id) ?? null
  const onDevice = (id: string) => !cloud?.onDevice || cloud.onDevice(id)
  /** A book that cannot open now: a cloud book with no copy here, while offline. */
  const far = (p: Pick<ProjectSummary, 'id' | 'storage'>) =>
    !online.value && p.storage === 'cloud' && !onDevice(p.id)

  /** What waits to be sent, in every book on this device. */
  const waiting = computed(() => {
    const books = cloud?.deviceBooks ? Object.values(cloud.deviceBooks()) : []
    const out = { books: 0, scenes: 0, other: 0, since: undefined as number | undefined }
    for (const b of books) {
      if (!b.waiting) continue
      out.books++
      const c = changedCounts(b.changed)
      out.scenes += c.scenes
      out.other += c.other
      out.since = Math.min(out.since ?? b.waiting, b.waiting)
    }
    return out
  })

  const filesOver = computed<FilesOver>(() => cloud?.state.filesOver ?? 'wifi')
  const setFilesOver = (v: FilesOver) => cloud?.setFilesOver(v)

  /** Books downloading now, by id. */
  const downloading = ref<Record<string, boolean>>({})
  async function download(id: string) {
    if (!cloud) return
    downloading.value = { ...downloading.value, [id]: true }
    try {
      await cloud.keepOffline(id, true)
    } finally {
      const next = { ...downloading.value }
      delete next[id]
      downloading.value = next
    }
  }
  /** Takes a downloaded book's copy off this device; `current` is the book open on screen. */
  async function remove(id: string, current = false) {
    if (!cloud) return 'done' as const
    await cloud.keepOffline(id, false)
    return cloud.removeCopy(id, current)
  }
  const measure = (id: string) => cloud?.measure(id) ?? Promise.resolve(null)
  const retry = () => cloud?.verifyReach() ?? Promise.resolve(true)

  return {
    signedIn,
    online,
    reach,
    opensOffline,
    book,
    onDevice,
    far,
    waiting,
    filesOver,
    setFilesOver,
    downloading,
    download,
    remove,
    measure,
    retry,
  }
})

/** "just now", "12 min ago", "3 hr ago", "yesterday": when something last happened. */
export function agoLabel(at: number, locale: string, justNow: string, now = Date.now()) {
  const min = Math.round((now - at) / 60_000)
  if (min < 1) return justNow
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' })
  if (min < 60) return rtf.format(-min, 'minute')
  const hr = Math.round(min / 60)
  if (hr < 24) return rtf.format(-hr, 'hour')
  return rtf.format(-Math.round(hr / 24), 'day')
}
