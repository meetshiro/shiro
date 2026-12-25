import { defineStore } from 'pinia'
import { computed, inject, ref, watch } from 'vue'
import { BackendKey } from '../backend/types'
import { detectPlatform, formatKeys, PlatformKey } from '../platform'
import {
  allKeysOf,
  cleanBindings,
  defaultKeys,
  keysOf,
  shortcut,
  type ShortcutBindings,
} from '../shortcuts'

const KEY = 'shiro.shortcuts'

interface Saved {
  bindings?: ShortcutBindings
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
 * The keyboard shortcuts the writer changed (Settings, Shortcuts). They are kept on this device and,
 * once signed in, with the account, so every device has the same keys. At sign-in the account's
 * shortcuts win; a device that changed its keys before any account had some sends them up.
 */
export const useShortcutsStore = defineStore('shortcuts', () => {
  const cloud = inject(BackendKey, null)?.cloud ?? null
  // Some defaults differ between a Mac and Windows or Linux (the lenses' keys).
  const mac = inject(PlatformKey, detectPlatform, true).mac
  const saved = load()
  const bindings = ref<ShortcutBindings>(cleanBindings(saved.bindings))
  const unsent = ref(saved.unsent ?? false)
  /** Pushes on their way: the account read back meanwhile is older than the keys here. */
  let sending = 0
  let queue: Promise<void> = Promise.resolve()

  const changed = computed(() => Object.keys(bindings.value).length > 0)

  /** The keys command `id` has now, or null. */
  function keys(id: string): string | null {
    return keysOf(id, bindings.value, mac)
  }
  /** Every key command `id` answers to: its keys, and its second keys while they are the default. */
  function all(id: string): string[] {
    return allKeysOf(id, bindings.value, mac)
  }
  /** The keys of command `id` as shown, such as "⌘K" or "Ctrl+K"; empty when it has none. */
  function show(id: string, mac: boolean): string {
    const k = keys(id)
    return k ? formatKeys(k, mac) : ''
  }
  /** A tooltip with the command's keys after it, "New tab (⌘ T)", or the text alone without keys. */
  function titled(text: string, id: string): string {
    const k = keys(id)
    return k ? `${text} (${formatKeys(k, mac)})` : text
  }
  function isDefault(id: string): boolean {
    return !(id in bindings.value)
  }

  function save() {
    try {
      globalThis.localStorage?.setItem(
        KEY,
        JSON.stringify({ bindings: bindings.value, unsent: unsent.value } satisfies Saved),
      )
    } catch {
      // Storage can be unavailable; the keys then last for the session only.
    }
  }

  function push() {
    if (!cloud?.signedIn) return
    unsent.value = true
    save()
    // Offline mode reaches no server: the keys wait for it to end.
    if (!cloud.reachable) return
    sending++
    queue = queue.then(async () => {
      try {
        await cloud.updateAccount({ shortcuts: bindings.value })
        unsent.value = false
        save()
      } catch {
        // Kept as unsent: the next time the account is read, these keys go up.
        unsent.value = true
        save()
      } finally {
        sending--
      }
    })
  }

  function commit(next: ShortcutBindings) {
    bindings.value = next
    save()
    push()
  }

  /** Gives command `id` new keys, or none with null. */
  function set(id: string, keys: string | null) {
    const c = shortcut(id)
    if (!c || c.fixed) return
    const next = { ...bindings.value }
    if (keys === defaultKeys(c, mac)) delete next[id]
    else next[id] = keys
    commit(next)
  }
  /** Gives several commands their keys at once, when keys move from one command to another. */
  function setMany(changes: ShortcutBindings) {
    const next = { ...bindings.value }
    for (const [id, keys] of Object.entries(changes)) {
      const c = shortcut(id)
      if (!c || c.fixed) continue
      if (keys === defaultKeys(c, mac)) delete next[id]
      else next[id] = keys
    }
    commit(next)
  }
  function reset(id: string) {
    if (!(id in bindings.value)) return
    const next = { ...bindings.value }
    delete next[id]
    commit(next)
  }
  function resetAll() {
    commit({})
  }

  // The account was read: at sign-in, at start and after each change sent from here.
  if (cloud)
    watch(
      () => cloud.state.account,
      (account) => {
        if (!account || sending > 0) return
        if (unsent.value || (account.shortcuts === undefined && changed.value)) return push()
        if (account.shortcuts === undefined) return
        const theirs = cleanBindings(account.shortcuts)
        if (JSON.stringify(theirs) === JSON.stringify(bindings.value)) return
        bindings.value = theirs
        save()
      },
      { immediate: true },
    )
  // Back online, or out of Offline mode.
  if (cloud)
    watch(
      () => cloud.reachable,
      (reachable) => reachable && unsent.value && push(),
    )

  // Another window of the desktop app changed its keys.
  globalThis.addEventListener?.('storage', (e: StorageEvent) => {
    if (e.key !== KEY || !e.newValue) return
    try {
      const other = JSON.parse(e.newValue) as Saved
      bindings.value = cleanBindings(other.bindings)
      unsent.value = other.unsent ?? false
    } catch {
      // Not ours to read.
    }
  })

  return { bindings, changed, keys, all, show, titled, isDefault, set, setMany, reset, resetAll }
})
