import { onBeforeUnmount, onMounted } from 'vue'
import { normaliseKeys } from '../shortcuts'
import { useShortcutsStore } from '../stores/shortcuts'

/**
 * What a handler returns to leave the keys to whatever else has them (Cmd+Z in a text field): the
 * event goes on as if the command were not there.
 */
export const LEAVE_KEYS = Symbol('leave keys')

/** Handlers by command id (see `SHORTCUTS`); the keys are the writer's, set in Settings. */
export type ShortcutMap = Partial<Record<string, (e: KeyboardEvent) => unknown>>

/** Keys whose `e.key` Option changes on a Mac (⌥E is a dead key, ⌥[ is “): read from the key's place. */
const CODES: Record<string, string> = {
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Semicolon: ';',
  Quote: "'",
  Minus: '-',
  Equal: '=',
  Backquote: '`',
}
function fromCode(code: string): string | null {
  const m = /^(?:Key([A-Z])|Digit(\d))$/.exec(code)
  if (m) return (m[1] ?? m[2]!).toLowerCase()
  return CODES[code] ?? null
}

/**
 * Normalises a keyboard event to `mod+shift+k`, with `mod` meaning Cmd on macOS and Ctrl elsewhere,
 * and `ctrl` the Control key on a Mac.
 */
export function eventKeys(e: KeyboardEvent, mac: boolean): string {
  // One key pressed is compared with every command's keys: it is read once.
  const read = mac ? READ_MAC : READ
  const hit = read.get(e)
  if (hit !== undefined) return hit
  const parts: string[] = []
  if (mac ? e.metaKey : e.ctrlKey) parts.push('mod')
  if (mac && e.ctrlKey) parts.push('ctrl')
  if (e.altKey) parts.push('alt')
  if (e.shiftKey) parts.push('shift')
  let key = e.key === ' ' ? 'space' : e.key.toLowerCase()
  if ((mac && e.altKey) || key === 'dead') key = fromCode(e.code) ?? key
  parts.push(key)
  const out = parts.join('+')
  read.set(e, out)
  return out
}
const READ = new WeakMap<KeyboardEvent, string>()
const READ_MAC = new WeakMap<KeyboardEvent, string>()

/** Whether a keyboard event is a command's keys. */
export function matches(e: KeyboardEvent, keys: string | null, mac: boolean): boolean {
  return !!keys && normaliseKeys(keys, mac) === eventKeys(e, mac)
}

/** Window-level shortcuts, active while the calling component is mounted. */
export function useShortcuts(map: () => ShortcutMap, mac: boolean) {
  const shortcuts = useShortcutsStore()
  function onKey(e: KeyboardEvent) {
    for (const [id, handler] of Object.entries(map())) {
      if (!handler || !shortcuts.all(id).some((k) => matches(e, k, mac))) continue
      if (handler(e) === LEAVE_KEYS) continue
      e.preventDefault()
      return
    }
  }
  onMounted(() => window.addEventListener('keydown', onKey))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
}
