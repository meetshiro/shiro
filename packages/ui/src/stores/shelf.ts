import {
  cleanShelf,
  pinOnShelf,
  shelfToneOf,
  toneOnShelf,
  type Shelf,
  type ShelfTone,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { inject, ref, watch } from 'vue'
import { BackendKey } from '../backend/types'

const KEY = 'shiro.shelf'

interface Saved {
  shelf?: unknown
  /** Changed while signed in but away from Shiro Cloud: sent when it is reached again. */
  unsent?: boolean
}

function load(): Saved {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') as Saved
  } catch {
    return {}
  }
}

/**
 * Home's shelf (core shelf.ts): the books pinned to the top and the cloth colours picked. Kept on
 * this device and, once signed in, with the account, like pen names: at sign-in the account's
 * shelf wins; a device that changed it away from Shiro Cloud sends it up when it is reached again.
 */
export const useShelfStore = defineStore('shelf', () => {
  const backend = inject(BackendKey, null)
  const cloud = backend?.cloud ?? null
  const saved = load()
  const shelf = ref<Shelf>(cleanShelf(saved.shelf))
  const unsent = ref(saved.unsent ?? false)
  let sending = 0
  let queue: Promise<void> = Promise.resolve()

  function save() {
    try {
      globalThis.localStorage?.setItem(
        KEY,
        JSON.stringify({ shelf: shelf.value, unsent: unsent.value } satisfies Saved),
      )
    } catch {
      // Storage can be unavailable; the shelf then lasts for the session only.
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
        await cloud.updateAccount({ shelf: shelf.value })
        unsent.value = false
      } catch {
        unsent.value = true
      } finally {
        sending--
        save()
      }
    })
  }

  function commit(next: Shelf) {
    shelf.value = cleanShelf(next)
    save()
    push()
  }

  const isPinned = (id: string) => !!shelf.value.pinned?.includes(id)
  /** The colour picked for a book, or null when it has the one its id gives. */
  const picked = (id: string): ShelfTone | null => shelf.value.tones?.[id] ?? null
  /** The cloth a book's cover shows when it has no picture. */
  const toneOf = (id: string): ShelfTone => picked(id) ?? shelfToneOf(id)

  function pin(id: string, on = !isPinned(id)) {
    commit(pinOnShelf(shelf.value, id, on))
  }
  function setTone(id: string, tone: ShelfTone | null) {
    commit(toneOnShelf(shelf.value, id, tone))
  }

  // The account was read: at sign-in, at start and after each change sent from here.
  if (cloud)
    watch(
      () => cloud.state.account,
      (account) => {
        if (!account || sending > 0) return
        const mine = Object.keys(shelf.value).length > 0
        if (unsent.value || (account.shelf === undefined && mine)) return push()
        if (account.shelf === undefined) return
        const theirs = cleanShelf(account.shelf)
        if (JSON.stringify(theirs) === JSON.stringify(shelf.value)) return
        shelf.value = theirs
        save()
      },
      { immediate: true },
    )
  if (cloud)
    watch(
      () => cloud.reachable,
      (reachable) => reachable && unsent.value && push(),
    )

  // Another window of the desktop app changed the shelf.
  globalThis.addEventListener?.('storage', (e: StorageEvent) => {
    if (e.key !== KEY || !e.newValue) return
    try {
      const other = JSON.parse(e.newValue) as Saved
      shelf.value = cleanShelf(other.shelf)
      unsent.value = other.unsent ?? false
    } catch {
      // Not ours to read.
    }
  })

  return { shelf, isPinned, picked, toneOf, pin, setTone }
})
