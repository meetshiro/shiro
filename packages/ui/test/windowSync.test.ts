import { describe, expect, it } from 'vitest'
import {
  later,
  merge,
  stampNow,
  SYNCED,
  type Stamps,
  type Synced,
  type SyncedField,
} from '../src/stores/windowSync'

/** A window of the desktop app, as the ui store keeps it: its values, stamps and clock. */
interface Win {
  id: string
  values: Synced
  stamps: Stamps
}
const empty = (): Synced => ({ beside: {}, tabs: {}, lastTab: {}, worldRecent: {} })
const win = (id: string): Win => ({ id, values: empty(), stamps: {} })

function change(w: Win, field: SyncedField, project: string, value: unknown, at: number) {
  w.values = { ...w.values, [field]: { ...w.values[field], [project]: value } }
  w.stamps = {
    ...w.stamps,
    [field]: { ...w.stamps[field], [project]: stampNow(w.id, w.stamps[field]?.[project], at) },
  }
}
/** What a window writes to localStorage. */
const save = (w: Win) =>
  JSON.parse(JSON.stringify({ ...w.values, stamps: w.stamps })) as Synced & {
    stamps: Stamps
  }
/** The storage event: takes what is newer; whether anything changed, so the window saves again. */
function hear(w: Win, saved: ReturnType<typeof save>): boolean {
  const taken = merge(w.values, w.stamps, saved, saved.stamps)
  if (!taken) return false
  w.values = { ...w.values, ...taken.values }
  w.stamps = taken.stamps
  return true
}

/**
 * Two windows, each saving after any change and hearing the other's saves one step later, as the
 * storage event does: returns how many saves were heard before nothing was left to send.
 */
function settle(a: Win, b: Win, first: { a: boolean; b: boolean }): number {
  let toB = first.a ? save(a) : null
  let toA = first.b ? save(b) : null
  let heard = 0
  while (toA || toB) {
    if (++heard > 100) throw new Error('the windows never settle')
    const nextToB = toA && hear(a, toA) ? save(a) : null
    const nextToA = toB && hear(b, toB) ? save(b) : null
    toA = nextToA
    toB = nextToB
  }
  return heard
}

describe('windows sharing tabs', () => {
  it('orders stamps by time, then by window, and none comes first', () => {
    expect(later([2, 'a'], [1, 'z'])).toBe(true)
    expect(later([1, 'b'], [1, 'a'])).toBe(true)
    expect(later([1, 'a'], [1, 'a'])).toBe(false)
    expect(later(undefined, [0, ''])).toBe(false)
    expect(later([0, ''], undefined)).toBe(true)
    // A change always comes after the one before it, even with the clock set back.
    expect(stampNow('a', [100, 'b'], 50)).toEqual([101, 'a'])
  })

  it('settles two saves that cross on the later one, in both windows', () => {
    const a = win('a')
    const b = win('b')
    // Both windows show the same project and change its row at the same moment.
    change(a, 'tabs', 'p', ['Ideas', 'Board', 'New page'], 1000)
    change(b, 'tabs', 'p', ['Wololo', 'Board', 'Claims'], 1001)
    settle(a, b, { a: true, b: true })
    expect(a.values.tabs.p).toEqual(['Wololo', 'Board', 'Claims'])
    expect(b.values.tabs.p).toEqual(['Wololo', 'Board', 'Claims'])
    expect(a.stamps).toEqual(b.stamps)
  })

  it('takes nothing back after a window takes another one’s tabs', () => {
    const a = win('a')
    const b = win('b')
    change(a, 'tabs', 'p', ['Ideas'], 1000)
    // B hears A, takes its row and saves; A hears that save and has nothing newer to take.
    expect(settle(a, b, { a: true, b: false })).toBeLessThanOrEqual(2)
    expect(b.values.tabs.p).toEqual(['Ideas'])
  })

  it('keeps what each window changed in its own project', () => {
    const a = win('a')
    const b = win('b')
    change(a, 'tabs', 'p', ['Ideas'], 1000)
    change(a, 'lastTab', 'p', { world: 'entry:ideas' }, 1000)
    change(b, 'tabs', 'q', ['Salt Flats'], 1001)
    change(b, 'beside', 'q', { kind: 'doc', id: 'n1' }, 1001)
    settle(a, b, { a: true, b: true })
    for (const w of [a, b]) {
      expect(w.values.tabs).toEqual({ p: ['Ideas'], q: ['Salt Flats'] })
      expect(w.values.lastTab).toEqual({ p: { world: 'entry:ideas' } })
      expect(w.values.beside).toEqual({ q: { kind: 'doc', id: 'n1' } })
    }
  })

  it('closes a project’s last tab in the other window too', () => {
    const a = win('a')
    const b = win('b')
    change(a, 'tabs', 'p', ['Ideas'], 1000)
    settle(a, b, { a: true, b: false })
    a.values = { ...a.values, tabs: {} }
    a.stamps = { ...a.stamps, tabs: { p: stampNow('a', a.stamps.tabs?.p, 2000) } }
    settle(a, b, { a: true, b: false })
    expect(b.values.tabs).toEqual({})
  })

  it('takes nothing from a save made before stamps', () => {
    const a = win('a')
    change(a, 'tabs', 'p', ['Ideas'], 1000)
    expect(merge(a.values, a.stamps, { tabs: { p: ['Old'] } }, {})).toBeNull()
    // And a window with no stamps yet takes a stamped one.
    const b = win('b')
    expect(hear(b, save(a))).toBe(true)
    expect(b.values.tabs.p).toEqual(['Ideas'])
    expect(SYNCED).toContain('tabs')
  })
})
