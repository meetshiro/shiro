import type { Account } from '@shiro/core'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, reactive } from 'vue'
import { BackendKey, type Backend } from '../src/backend/types'
import { eventKeys, matches } from '../src/composables/useShortcuts'
import { formatKeys } from '../src/platform'
import {
  blocks,
  allKeysOf,
  cleanBindings,
  defaultKeys,
  keysOf,
  normaliseKeys,
  SHORTCUTS,
  shortcutProblems,
} from '../src/shortcuts'
import { useShortcutsStore } from '../src/stores/shortcuts'

const key = (init: KeyboardEventInit) => new KeyboardEvent('keydown', init)
const kinds = (id: string, keys: string, mac = true, bindings = {}) =>
  shortcutProblems(id, keys, bindings, mac).map((p) => ('id' in p ? `${p.kind}:${p.id}` : p.kind))

describe('keys from the keyboard', () => {
  it('reads Cmd as mod on a Mac and Ctrl as mod elsewhere', () => {
    expect(eventKeys(key({ key: 'k', metaKey: true }), true)).toBe('mod+k')
    expect(eventKeys(key({ key: 'K', ctrlKey: true, shiftKey: true }), false)).toBe('mod+shift+k')
    expect(eventKeys(key({ key: 'k', ctrlKey: true }), true)).toBe('ctrl+k')
  })

  it('reads the key under Option from its place, since Option changes the character on a Mac', () => {
    expect(eventKeys(key({ key: '˙', code: 'KeyH', metaKey: true, altKey: true }), true)).toBe(
      'mod+alt+h',
    )
    expect(eventKeys(key({ key: '“', code: 'BracketLeft', altKey: true }), true)).toBe('alt+[')
    expect(eventKeys(key({ key: ' ', code: 'Space', metaKey: true }), true)).toBe('mod+space')
  })

  it('matches keys written in any order, and Control from a Mac on Windows', () => {
    expect(matches(key({ key: 'h', metaKey: true, altKey: true }), 'alt+mod+h', true)).toBe(true)
    expect(matches(key({ key: 'k', ctrlKey: true }), 'ctrl+k', false)).toBe(true)
    expect(matches(key({ key: 'k', ctrlKey: true }), null, false)).toBe(false)
  })

  it('shows keys the way each platform writes them', () => {
    expect(formatKeys('mod+ctrl+k', true)).toBe('⌘ ⌃ K')
    expect(formatKeys('mod+ctrl+k', false)).toBe('Ctrl K')
    expect(formatKeys('mod+shift+f5', false)).toBe('Ctrl Shift F5')
    expect(formatKeys('alt+tab', true)).toBe('⌥ Tab')
    expect(formatKeys('mod++', true)).toBe('⌘ +')
  })

  it('writes keys in one form', () => {
    expect(normaliseKeys('shift+alt+mod+H', true)).toBe('mod+alt+shift+h')
    expect(normaliseKeys('ctrl+mod+k', false)).toBe('mod+k')
    expect(normaliseKeys('mod++', true)).toBe('mod++')
  })
})

describe('conflicts', () => {
  it('finds another command with the same keys where both work', () => {
    expect(kinds('save', 'mod+k')).toEqual(['command:palette'])
    expect(kinds('palette', 'mod+n')).toEqual([
      'command:new-project',
      'command:new-scene',
      'command:board-new-scene',
    ])
    // Home, Write and Board are never on screen together.
    expect(kinds('new-project', 'mod+5')).toEqual([])
    expect(kinds('board-new-scene', 'mod+s')).toEqual([])
    // Find and replace works in every lens of a project.
    expect(kinds('board-new-scene', 'mod+alt+h')).toEqual(['command:replace'])
  })

  it('follows the writer’s changes, not only the defaults', () => {
    expect(kinds('save', 'mod+k', true, { palette: 'mod+y' })).toEqual([])
    expect(kinds('save', 'mod+y', true, { palette: 'mod+y' })).toEqual(['command:palette'])
  })

  it('refuses keys that type text, the system’s keys and the text’s fixed keys', () => {
    expect(kinds('save', 'k')).toEqual(['typing'])
    expect(kinds('save', 'shift+k')).toEqual(['typing'])
    expect(kinds('save', 'f6')).toEqual([])
    expect(kinds('save', 'mod+q')).toEqual(['system'])
    expect(kinds('save', 'alt+f4', false)).toEqual(['system'])
    expect(kinds('save', 'mod+c')).toEqual(['text'])
    expect(kinds('save', 'mod+b')).toEqual(['fixed:bold'])
    expect(kinds('palette', 'tab')).toEqual(['typing'])
    expect(kinds('palette', 'mod+arrowright')).toEqual(['command:accept-word'])
    expect(kinds('save', 'alt+]')).toEqual(['fixed:variants', 'option'])
    for (const p of shortcutProblems('save', 'mod+b', {}, true)) expect(blocks(p)).toBe(true)
  })

  it('warns about VoiceOver’s keys, whatever the platform, since shortcuts sync', () => {
    expect(kinds('save', 'ctrl+alt+s')).toEqual(['voiceover'])
    expect(kinds('save', 'mod+f5')).toEqual(['voiceover'])
    expect(kinds('save', 'mod+shift+f5')).toEqual([])
    const vo = shortcutProblems('save', 'ctrl+alt+s', {}, true)[0]!
    expect(blocks(vo)).toBe(false)
  })

  it('warns that Option alone types a character on a Mac', () => {
    expect(kinds('save', 'alt+e')).toEqual(['option'])
    expect(kinds('save', 'alt+e', false)).toEqual([])
    expect(kinds('save', 'mod+alt+e')).toEqual([])
  })

  it('has no conflicts in the defaults', () => {
    for (const c of SHORTCUTS.filter((x) => !x.fixed)) {
      const problems = shortcutProblems(c.id, defaultKeys(c, true), {}, true)
      expect(problems, c.id).toEqual([])
      expect(shortcutProblems(c.id, defaultKeys(c, false), {}, false), c.id).toEqual([])
    }
  })

  it('gives tabs Cmd+1 to Cmd+9, and the lenses Control on a Mac and Alt elsewhere', () => {
    expect(keysOf('tab-1', {}, true)).toBe('mod+1')
    expect(keysOf('tab-last', {}, false)).toBe('mod+9')
    expect(keysOf('lens-2', {}, true)).toBe('ctrl+2')
    expect(keysOf('lens-2', {}, false)).toBe('alt+2')
    expect(keysOf('snapshot', {}, true)).toBe('mod+alt+s')
    // Cmd+W is Shiro's now, to close a tab; the menu's Close Window took Cmd+Shift+W.
    expect(kinds('save', 'mod+w')).toEqual(['command:tab-close'])
    expect(kinds('save', 'mod+shift+w')).toEqual(['system'])
  })

  it('keeps second keys only while a command has its default keys', () => {
    expect(allKeysOf('tab-next', {}, true)).toEqual(['mod+alt+arrowright', 'ctrl+tab'])
    expect(allKeysOf('tab-next', { 'tab-next': 'mod+y' }, true)).toEqual(['mod+y'])
    expect(kinds('save', 'ctrl+tab')).toEqual(['command:tab-next'])
    expect(kinds('save', 'ctrl+tab', true, { 'tab-next': 'mod+y' })).toEqual([])
    // Fixed commands keep both.
    expect(allKeysOf('variants', {}, true)).toEqual(['alt+[', 'alt+]'])
  })

  it('keeps only known, changeable commands from saved or synced shortcuts', () => {
    expect(
      cleanBindings({ save: 'mod+p', bold: 'mod+g', nope: 'mod+x', palette: null, focus: 3 }),
    ).toEqual({ save: 'mod+p', palette: null })
    expect(cleanBindings('nope')).toEqual({})
    expect(keysOf('palette', { palette: null }, true)).toBeNull()
    expect(keysOf('bold', { bold: 'mod+g' }, true)).toBe('mod+b')
  })
})

/** A signed-in account on a stand-in for Shiro Cloud. */
function fakeCloud(account: Partial<Account> | null, reachable = true) {
  const state = reactive({ account: account as Account | null })
  const sent: unknown[] = []
  const cloud = {
    state,
    get signedIn() {
      return !!state.account
    },
    reachable,
    updateAccount: vi.fn(async (patch: { shortcuts?: Record<string, string | null> }) => {
      if (!cloud.reachable) throw new Error('offline')
      sent.push(patch.shortcuts)
      state.account = { ...state.account!, shortcuts: patch.shortcuts }
      return state.account
    }),
  }
  return { cloud, sent }
}

function storeWith(cloud: unknown) {
  const app = createApp({})
  app.provide(BackendKey, { cloud } as unknown as Backend)
  const pinia = createPinia()
  app.use(pinia)
  setActivePinia(pinia)
  return app.runWithContext(() => useShortcutsStore())
}

const flush = async () => {
  for (let i = 0; i < 5; i++) await nextTick()
}

describe('shortcuts kept and synced', () => {
  beforeEach(() => localStorage.clear())

  it('keeps changes on this device, and a reset brings the default back', () => {
    const s = storeWith(undefined)
    s.set('palette', 'mod+p')
    s.set('save', null)
    expect(s.keys('palette')).toBe('mod+p')
    expect(s.keys('save')).toBeNull()
    expect(storeWith(undefined).keys('palette')).toBe('mod+p')
    s.set('palette', 'mod+k')
    expect(s.isDefault('palette')).toBe(true)
    s.resetAll()
    expect(s.changed).toBe(false)
    expect(storeWith(undefined).keys('save')).toBe('mod+s')
  })

  it('moves keys from one command to another at once', () => {
    const s = storeWith(undefined)
    s.setMany({ palette: null, save: 'mod+k' })
    expect(s.keys('palette')).toBeNull()
    expect(s.keys('save')).toBe('mod+k')
  })

  it('sends changes to the account and takes the account’s at sign-in', async () => {
    const { cloud, sent } = fakeCloud({ id: 'u1', shortcuts: { palette: 'mod+p' } })
    const s = storeWith(cloud)
    expect(s.keys('palette')).toBe('mod+p')
    s.set('save', 'mod+shift+s')
    await flush()
    expect(sent).toEqual([{ palette: 'mod+p', save: 'mod+shift+s' }])

    // Another device changed them; the account read again brings them here.
    cloud.state.account = { ...cloud.state.account!, shortcuts: { focus: 'mod+shift+d' } }
    await flush()
    expect(s.keys('palette')).toBe('mod+k')
    expect(s.keys('focus')).toBe('mod+shift+d')
  })

  it('sends a device’s shortcuts up when the account has none yet', async () => {
    storeWith(undefined).set('palette', 'mod+p')
    const { cloud, sent } = fakeCloud(null)
    const s = storeWith(cloud)
    cloud.state.account = { id: 'u1' } as Account
    await flush()
    expect(sent).toEqual([{ palette: 'mod+p' }])
    expect(s.keys('palette')).toBe('mod+p')
  })

  it('keeps changes made offline and sends them before taking the account’s', async () => {
    const { cloud, sent } = fakeCloud({ id: 'u1', shortcuts: {} }, false)
    const s = storeWith(cloud)
    s.set('palette', 'mod+p')
    await flush()
    expect(sent).toEqual([])
    cloud.reachable = true
    // The account is read again at the next start, with the old shortcuts.
    cloud.state.account = { ...cloud.state.account!, shortcuts: {} }
    await flush()
    expect(sent).toEqual([{ palette: 'mod+p' }])
    expect(s.keys('palette')).toBe('mod+p')
  })
})
