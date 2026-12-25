/**
 * Shiro's keyboard shortcuts: every command with keys, its default, and where it works. Keys are
 * written `mod+shift+k`, with `mod` meaning Cmd on macOS and Ctrl elsewhere, and `ctrl` the
 * Control key on a Mac. The writer can rebind any command not marked fixed; what they change is
 * kept by `useShortcutsStore` and syncs with their account.
 */
export type ShortcutGroup = 'everywhere' | 'home' | 'tabs' | 'write' | 'board'
/** Where keys work; `project` is every lens of an open project. */
export type ShortcutScope = ShortcutGroup | 'project'

export interface ShortcutCommand {
  id: string
  group: ShortcutGroup
  /** Where the keys work, when not the whole group (find and replace works in every lens). */
  scope?: ShortcutScope
  /** An i18n key. */
  label: string
  /** The default keys; on Windows and Linux, `other` instead when it is set. */
  keys: string
  /** The default keys on Windows and Linux, when they differ from a Mac's. */
  other?: string
  /** Keys the text or the system owns: listed, not changed. */
  fixed?: boolean
  /**
   * Second keys that do the same ("⌥[ or ⌥]", "⌘⌥→ or ⌃Tab"). A rebindable command keeps them only
   * while it has its default keys: once the writer chooses keys, those are its only ones.
   */
  or?: string
}

/** Tab 1 to 8 by number, as in a browser; Cmd+9 is the last tab. */
const TAB_NUMBERS: ShortcutCommand[] = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
  id: `tab-${n}`,
  group: 'tabs',
  scope: 'project',
  label: `settings.shortcuts.tab${n}`,
  keys: `mod+${n}`,
}))

export const SHORTCUTS: readonly ShortcutCommand[] = [
  { id: 'palette', group: 'everywhere', label: 'palette.label', keys: 'mod+k' },
  {
    id: 'theme-flip',
    group: 'everywhere',
    label: 'settings.shortcuts.themeFlip',
    keys: 'mod+alt+l',
  },
  {
    id: 'lens-1',
    group: 'everywhere',
    label: 'settings.shortcuts.lens.board',
    keys: 'ctrl+1',
    other: 'alt+1',
  },
  {
    id: 'lens-2',
    group: 'everywhere',
    label: 'settings.shortcuts.lens.write',
    keys: 'ctrl+2',
    other: 'alt+2',
  },
  {
    id: 'lens-3',
    group: 'everywhere',
    label: 'settings.shortcuts.lens.world',
    keys: 'ctrl+3',
    other: 'alt+3',
  },
  {
    id: 'lens-4',
    group: 'everywhere',
    label: 'settings.shortcuts.lens.publish',
    keys: 'ctrl+4',
    other: 'alt+4',
  },
  { id: 'shiro', group: 'everywhere', label: 'palette.shiro', keys: 'mod+shift+j' },
  { id: 'focus', group: 'everywhere', label: 'palette.focus', keys: 'mod+shift+f' },
  {
    id: 'leave-focus',
    group: 'everywhere',
    label: 'settings.shortcuts.leaveFocus',
    keys: 'escape',
    fixed: true,
  },
  {
    id: 'series-previous',
    group: 'everywhere',
    label: 'settings.shortcuts.seriesPrevious',
    keys: 'mod+[',
  },
  { id: 'series-next', group: 'everywhere', label: 'settings.shortcuts.seriesNext', keys: 'mod+]' },
  { id: 'settings', group: 'everywhere', label: 'palette.settings', keys: 'mod+,' },
  { id: 'history', group: 'everywhere', label: 'palette.history', keys: 'mod+alt+z' },
  { id: 'new-project', group: 'home', label: 'palette.newProject', keys: 'mod+n' },
  {
    id: 'tab-new',
    group: 'tabs',
    scope: 'project',
    label: 'settings.shortcuts.tabNew',
    keys: 'mod+t',
  },
  {
    id: 'tab-find',
    group: 'tabs',
    scope: 'project',
    label: 'settings.shortcuts.tabFind',
    keys: 'mod+o',
  },
  {
    id: 'tab-close',
    group: 'tabs',
    scope: 'project',
    label: 'settings.shortcuts.tabClose',
    keys: 'mod+w',
  },
  {
    id: 'tab-reopen',
    group: 'tabs',
    scope: 'project',
    label: 'settings.shortcuts.tabReopen',
    keys: 'mod+shift+t',
  },
  {
    id: 'tab-previous',
    group: 'tabs',
    scope: 'project',
    label: 'settings.shortcuts.tabPrevious',
    keys: 'mod+alt+arrowleft',
    or: 'ctrl+shift+tab',
  },
  {
    id: 'tab-next',
    group: 'tabs',
    scope: 'project',
    label: 'settings.shortcuts.tabNext',
    keys: 'mod+alt+arrowright',
    or: 'ctrl+tab',
  },
  ...TAB_NUMBERS,
  {
    id: 'tab-last',
    group: 'tabs',
    scope: 'project',
    label: 'settings.shortcuts.tabLast',
    keys: 'mod+9',
  },
  { id: 'new-scene', group: 'write', label: 'palette.newScene', keys: 'mod+n' },
  { id: 'new-chapter', group: 'write', label: 'settings.shortcuts.newChapter', keys: 'mod+alt+n' },
  {
    id: 'split-here',
    group: 'write',
    label: 'settings.shortcuts.splitHere',
    keys: 'mod+shift+enter',
  },
  {
    id: 'new-menu',
    group: 'write',
    label: 'settings.shortcuts.newMenu',
    keys: 'mod+shift+n',
  },
  { id: 'write-bar', group: 'write', label: 'settings.shortcuts.writeBar', keys: 'mod+j' },
  { id: 'slash', group: 'write', label: 'settings.shortcuts.slash', keys: '/', fixed: true },
  {
    id: 'accept-ghost',
    group: 'write',
    label: 'settings.shortcuts.acceptGhost',
    keys: 'enter',
    fixed: true,
  },
  {
    id: 'keep-ghost-alternative',
    group: 'write',
    label: 'settings.shortcuts.keepGhostAlternative',
    keys: 'mod+enter',
    fixed: true,
  },
  {
    id: 'ghost-again',
    group: 'write',
    label: 'settings.shortcuts.ghostAgain',
    keys: 'tab',
    fixed: true,
  },
  {
    id: 'accept-word',
    group: 'write',
    label: 'settings.shortcuts.acceptWord',
    keys: 'mod+arrowright',
  },
  {
    id: 'accept-sentence',
    group: 'write',
    label: 'settings.shortcuts.acceptSentence',
    keys: 'mod+shift+arrowright',
  },
  { id: 'write-again', group: 'write', label: 'settings.shortcuts.writeAgain', keys: 'mod+alt+r' },
  {
    id: 'variants',
    group: 'write',
    label: 'settings.shortcuts.variants',
    keys: 'alt+[',
    or: 'alt+]',
    fixed: true,
  },
  { id: 'find', group: 'write', label: 'settings.shortcuts.find', keys: 'mod+f' },
  {
    id: 'find-replace',
    group: 'write',
    label: 'settings.shortcuts.findReplace',
    keys: 'mod+shift+h',
  },
  { id: 'find-next', group: 'write', label: 'settings.shortcuts.findNext', keys: 'mod+g' },
  {
    id: 'find-previous',
    group: 'write',
    label: 'settings.shortcuts.findPrevious',
    keys: 'mod+shift+g',
  },
  { id: 'comment', group: 'write', label: 'settings.shortcuts.comment', keys: 'mod+alt+m' },
  { id: 'stash', group: 'write', label: 'stash.cut', keys: 'mod+alt+x' },
  { id: 'link', group: 'write', label: 'settings.shortcuts.link', keys: 'mod+shift+k' },
  { id: 'ruby', group: 'write', label: 'japanese.ruby', keys: 'mod+alt+k' },
  { id: 'vertical', group: 'write', label: 'japanese.toggle', keys: 'mod+alt+v' },
  { id: 'hindi-keys', group: 'write', label: 'hindi.toggle', keys: 'mod+alt+g' },
  { id: 'next-change', group: 'write', label: 'settings.shortcuts.nextChange', keys: 'mod+alt+.' },
  {
    id: 'previous-change',
    group: 'write',
    label: 'settings.shortcuts.previousChange',
    keys: 'mod+alt+,',
  },
  {
    id: 'accept-change',
    group: 'write',
    label: 'settings.shortcuts.acceptChange',
    keys: 'mod+alt+enter',
  },
  {
    id: 'reject-change',
    group: 'write',
    label: 'settings.shortcuts.rejectChange',
    keys: 'mod+alt+backspace',
  },
  { id: 'next-issue', group: 'write', label: 'settings.shortcuts.nextIssue', keys: 'f8' },
  {
    id: 'previous-issue',
    group: 'write',
    label: 'settings.shortcuts.previousIssue',
    keys: 'shift+f8',
  },
  { id: 'whats-here', group: 'write', label: 'settings.shortcuts.whatsHere', keys: 'mod+alt+/' },
  {
    id: 'spelling-menu',
    group: 'write',
    label: 'settings.shortcuts.spellingMenu',
    keys: 'shift+f10',
    fixed: true,
  },
  // Shift-F7, as in word processors.
  { id: 'thesaurus', group: 'write', label: 'settings.shortcuts.thesaurus', keys: 'shift+f7' },
  {
    id: 'next-scene',
    group: 'write',
    label: 'settings.shortcuts.nextScene',
    keys: 'mod+alt+arrowdown',
  },
  {
    id: 'previous-scene',
    group: 'write',
    label: 'settings.shortcuts.previousScene',
    keys: 'mod+alt+arrowup',
  },
  { id: 'book-page', group: 'write', label: 'palette.bookPage', keys: 'mod+alt+b' },
  { id: 'display', group: 'write', label: 'display.label', keys: 'mod+alt+d' },
  { id: 'zoom-in', group: 'write', label: 'settings.shortcuts.zoomIn', keys: 'mod+=' },
  { id: 'zoom-out', group: 'write', label: 'settings.shortcuts.zoomOut', keys: 'mod+-' },
  { id: 'zoom-reset', group: 'write', label: 'settings.shortcuts.zoomReset', keys: 'mod+0' },
  { id: 'print', group: 'write', label: 'settings.shortcuts.print', keys: 'mod+p' },
  { id: 'save', group: 'write', label: 'settings.shortcuts.save', keys: 'mod+s' },
  { id: 'snapshot', group: 'write', label: 'palette.snapshot', keys: 'mod+alt+s' },
  {
    id: 'replace',
    group: 'write',
    scope: 'project',
    label: 'palette.replace',
    keys: 'mod+alt+h',
  },
  { id: 'cite', group: 'write', label: 'settings.shortcuts.cite', keys: 'mod+shift+c' },
  { id: 'footnote', group: 'write', label: 'settings.shortcuts.footnote', keys: 'mod+alt+f' },
  { id: 'read-aloud', group: 'write', label: 'palette.readAloud', keys: 'mod+shift+l' },
  { id: 'dictate', group: 'write', label: 'palette.dictate', keys: 'mod+shift+d' },
  {
    id: 'mode-suggest',
    group: 'write',
    label: 'settings.shortcuts.modeSuggest',
    keys: 'mod+shift+e',
  },
  { id: 'mode-cycle', group: 'write', label: 'settings.shortcuts.modeCycle', keys: 'mod+shift+m' },
  {
    id: 'authorship',
    group: 'write',
    scope: 'project',
    label: 'palette.authorship',
    keys: 'mod+shift+y',
  },
  { id: 'beside', group: 'write', label: 'beside.openBeside', keys: 'mod+\\' },
  {
    id: 'drawer',
    group: 'write',
    scope: 'project',
    label: 'settings.shortcuts.drawer',
    keys: 'mod+alt+i',
  },
  { id: 'bold', group: 'write', label: 'settings.shortcuts.bold', keys: 'mod+b', fixed: true },
  { id: 'italic', group: 'write', label: 'settings.shortcuts.italic', keys: 'mod+i', fixed: true },
  {
    id: 'underline',
    group: 'write',
    label: 'settings.shortcuts.underline',
    keys: 'mod+u',
    fixed: true,
  },
  {
    id: 'strike',
    group: 'write',
    label: 'settings.shortcuts.strike',
    keys: 'mod+shift+s',
    fixed: true,
  },
  { id: 'code', group: 'write', label: 'settings.shortcuts.code', keys: 'mod+e', fixed: true },
  {
    id: 'paragraph',
    group: 'write',
    label: 'settings.shortcuts.paragraph',
    keys: 'mod+alt+0',
    fixed: true,
  },
  {
    id: 'heading',
    group: 'write',
    label: 'settings.shortcuts.heading',
    keys: 'mod+alt+1',
    or: 'mod+alt+6',
    fixed: true,
  },
  {
    id: 'bullet-list',
    group: 'write',
    label: 'settings.shortcuts.bulletList',
    keys: 'mod+shift+8',
    fixed: true,
  },
  {
    id: 'numbered-list',
    group: 'write',
    label: 'settings.shortcuts.numberedList',
    keys: 'mod+shift+7',
    fixed: true,
  },
  {
    id: 'paste-plain',
    group: 'write',
    label: 'settings.shortcuts.pastePlain',
    keys: 'mod+shift+v',
    fixed: true,
  },
  { id: 'undo', group: 'write', label: 'settings.shortcuts.undo', keys: 'mod+z', fixed: true },
  {
    id: 'redo',
    group: 'write',
    label: 'settings.shortcuts.redo',
    keys: 'mod+shift+z',
    fixed: true,
  },
  { id: 'board-new-scene', group: 'board', label: 'palette.newScene', keys: 'mod+n' },
  // The Board's last change to the binder, through the project history (useBoardUndo).
  {
    id: 'board-undo',
    group: 'board',
    label: 'settings.shortcuts.boardUndo',
    keys: 'mod+z',
    fixed: true,
  },
  {
    id: 'board-redo',
    group: 'board',
    label: 'settings.shortcuts.boardRedo',
    keys: 'mod+shift+z',
    fixed: true,
  },
]

export const SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  'everywhere',
  'home',
  'tabs',
  'write',
  'board',
]

const BY_ID = new Map(SHORTCUTS.map((c) => [c.id, c]))

export function shortcut(id: string): ShortcutCommand | undefined {
  return BY_ID.get(id)
}

/** The writer's changes, by command id; null is a command left without keys. */
export type ShortcutBindings = Record<string, string | null>

const MODIFIERS = ['mod', 'ctrl', 'alt', 'shift'] as const

/**
 * Keys in their one written form: modifiers in a fixed order, then the key. Control on Windows and
 * Linux is `mod`, so keys set on a Mac with Control still work there.
 */
export function normaliseKeys(keys: string, mac: boolean): string {
  // Asked for every command at every key pressed: the few written forms there are, are kept.
  const known = mac ? NORMALISED_MAC : NORMALISED
  const hit = known.get(keys)
  if (hit !== undefined) return hit
  const parts = keys.toLowerCase().split('+')
  // `mod++` is the plus key.
  const key = keys.endsWith('++') ? '+' : parts.pop()!
  const held = new Set(parts.filter(Boolean).map((p) => (!mac && p === 'ctrl' ? 'mod' : p)))
  const out = [...MODIFIERS.filter((m) => held.has(m)), key].join('+')
  if (known.size > 2000) known.clear()
  known.set(keys, out)
  return out
}
const NORMALISED = new Map<string, string>()
const NORMALISED_MAC = new Map<string, string>()

/** A command's default keys on this platform. */
export function defaultKeys(c: ShortcutCommand, mac: boolean): string {
  return mac ? c.keys : (c.other ?? c.keys)
}

/** The keys a command has now: the writer's, else the default; null when it has none. */
export function keysOf(id: string, bindings: ShortcutBindings, mac: boolean): string | null {
  const c = BY_ID.get(id)
  if (!c) return null
  if (c.fixed || !(id in bindings)) return defaultKeys(c, mac)
  return bindings[id] ?? null
}

/** Every key a command answers to now: its keys, and its second keys while they are the default. */
export function allKeysOf(id: string, bindings: ShortcutBindings, mac: boolean): string[] {
  const c = BY_ID.get(id)
  const keys = keysOf(id, bindings, mac)
  const or = c?.or && (c.fixed || !(id in bindings)) ? c.or : null
  return [keys, or].filter((x): x is string => !!x)
}

/** Whether two places can be on screen at once, so the same keys would do two things. */
function overlaps(a: ShortcutScope, b: ShortcutScope): boolean {
  if (a === b || a === 'everywhere' || b === 'everywhere') return true
  const inProject = (s: ShortcutScope) =>
    s === 'project' || s === 'tabs' || s === 'write' || s === 'board'
  return (a === 'project' && inProject(b)) || (b === 'project' && inProject(a))
}

/**
 * Keys the operating system or the browser keeps for itself: Shiro never sees them, or taking them
 * would stop copy and paste. Cmd+W is Shiro's (it closes a tab); the menu's Close Window is Cmd+Shift+W.
 */
const SYSTEM_MAC = new Set([
  'mod+q',
  'mod+shift+w',
  'mod+h',
  'mod+m',
  'mod+tab',
  'mod+space',
  'mod+`',
  'mod+alt+escape',
  'mod+shift+3',
  'mod+shift+4',
  'mod+shift+5',
  'mod+ctrl+q',
  'mod+ctrl+f',
  'mod+ctrl+space',
])
const SYSTEM_OTHER = new Set(['alt+f4', 'alt+tab', 'mod+alt+delete', 'mod+escape'])
const TEXT = new Set(['mod+a', 'mod+c', 'mod+x', 'mod+v'])

export type ShortcutProblem =
  /** No modifier: the keys would type text instead. */
  | { kind: 'typing' }
  /** The system or the browser keeps these keys. */
  | { kind: 'system' }
  /** Keys every text field uses: select all, copy, cut, paste. */
  | { kind: 'text' }
  /** Keys a fixed command has, such as Bold. */
  | { kind: 'fixed'; id: string }
  /** Another command has these keys where both work. */
  | { kind: 'command'; id: string }
  /** VoiceOver's own keys: Control-Option with any key, and Cmd-F5 to turn it on or off. */
  | { kind: 'voiceover' }
  /** On a Mac, Option with a key types a character, such as é or «. */
  | { kind: 'option' }

/** Problems that keep keys from being used at all; the others ask the writer first. */
export function blocks(p: ShortcutProblem): boolean {
  return p.kind === 'typing' || p.kind === 'system' || p.kind === 'text' || p.kind === 'fixed'
}

const FUNCTION_KEY = /^f([1-9]|1[0-9]|2[0-4])$/

/**
 * What stands in the way of giving `keys` to command `id`, the most serious first. Shortcuts sync
 * between a writer's devices, so a Mac's keys are checked whatever the platform.
 */
export function shortcutProblems(
  id: string,
  keys: string,
  bindings: ShortcutBindings,
  mac: boolean,
): ShortcutProblem[] {
  const k = normaliseKeys(keys, mac)
  const parts = k.split('+')
  const key = parts.at(-1)!
  const held = new Set(parts.slice(0, -1))
  const out: ShortcutProblem[] = []
  if (!held.has('mod') && !held.has('ctrl') && !held.has('alt') && !FUNCTION_KEY.test(key))
    return [{ kind: 'typing' }]
  if ((mac ? SYSTEM_MAC : SYSTEM_OTHER).has(k)) out.push({ kind: 'system' })
  if (TEXT.has(k)) out.push({ kind: 'text' })
  const scope = BY_ID.get(id)?.scope ?? BY_ID.get(id)?.group ?? 'everywhere'
  for (const c of SHORTCUTS) {
    if (c.id === id || !overlaps(scope, c.scope ?? c.group)) continue
    const theirs = allKeysOf(c.id, bindings, mac)
    if (!theirs.some((x) => normaliseKeys(x, mac) === k)) continue
    out.push(c.fixed ? { kind: 'fixed', id: c.id } : { kind: 'command', id: c.id })
  }
  if (
    (held.has('ctrl') && held.has('alt')) ||
    (mac && held.has('mod') && key === 'f5' && !held.has('shift'))
  )
    out.push({ kind: 'voiceover' })
  if (mac && held.has('alt') && !held.has('mod') && !held.has('ctrl') && key.length === 1)
    out.push({ kind: 'option' })
  return out.sort((a, b) => Number(blocks(b)) - Number(blocks(a)))
}

/** Only what can be kept: known commands that are not fixed, with keys or none. */
export function cleanBindings(raw: unknown): ShortcutBindings {
  const out: ShortcutBindings = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [id, keys] of Object.entries(raw as Record<string, unknown>)) {
    const c = BY_ID.get(id)
    if (!c || c.fixed) continue
    if (keys === null) out[id] = null
    else if (typeof keys === 'string' && keys.length > 0 && keys.length <= 40) out[id] = keys
  }
  return out
}
