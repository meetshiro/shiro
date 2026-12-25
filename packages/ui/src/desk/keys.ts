// Keys for a system shortcut, written as the desktop shell reads them (`Shift+Super+KeyI`): by
// physical key, so a keyboard layout does not move them, and with Super for Command, the Windows
// key and Super. The shell checks them again and has the last word (src-tauri/src/desk.rs).

const NAMED = new Set([
  'Space',
  'Minus',
  'Equal',
  'BracketLeft',
  'BracketRight',
  'Backslash',
  'Semicolon',
  'Quote',
  'Comma',
  'Period',
  'Slash',
  'Backquote',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'Insert',
  'Delete',
])

/** The keys of a key press, or null while only modifiers are down or the key cannot be used. */
export function deskKeysOf(e: {
  code: string
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
  metaKey: boolean
}): string | null {
  const code = e.code
  const key =
    /^Key[A-Z]$/.test(code) || /^Digit\d$/.test(code) || NAMED.has(code)
      ? code
      : /^F([1-9]|1\d|2[0-4])$/.test(code)
        ? code
        : null
  if (!key) return null
  const parts: string[] = []
  if (e.ctrlKey) parts.push('Control')
  if (e.altKey) parts.push('Alt')
  if (e.shiftKey) parts.push('Shift')
  if (e.metaKey) parts.push('Super')
  parts.push(key)
  return parts.join('+')
}

const SHOWN: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`',
}

/**
 * The keys as the writer reads them: `⌃ ⌥ ⌘ I` on a Mac, `Win Shift I` on Windows, where the
 * Windows key (Super on Linux) is named first.
 */
export function showDeskKeys(keys: string, os: 'macos' | 'windows' | 'linux'): string {
  const mac = os === 'macos'
  const parts = keys.split('+')
  const ordered = mac
    ? parts
    : [...parts.filter((k) => k === 'Super'), ...parts.filter((k) => k !== 'Super')]
  return ordered
    .map((k) => {
      if (k === 'Control') return mac ? '⌃' : 'Ctrl'
      if (k === 'Alt') return mac ? '⌥' : 'Alt'
      if (k === 'Shift') return mac ? '⇧' : 'Shift'
      if (k === 'Super') return mac ? '⌘' : os === 'windows' ? 'Win' : 'Super'
      if (k.startsWith('Key')) return k.slice(3)
      if (k.startsWith('Digit')) return k.slice(5)
      return SHOWN[k] ?? k
    })
    .join(' ')
}
