import { describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import type { Attachment } from '@shiro/ai'
import { forgetSparkDraft, useSparkDraft } from '../src/composables/useSparkDraft'

// The idea's draft as the device keeps it (IndexedDB, here a small stand-in). It used to read every
// waiting file into the record at each pause in typing, could be brought back by a write that
// landed after it was forgotten, and kept a file still being saved as "saving" for good.

/** What the device holds, by key, and every key written, in order. */
const held = new Map<string, unknown>()
const wrote: string[] = []
/** A write of a draft's record takes this long, to catch one in flight. */
let slow = 0

function request<T>(f: () => T, ms = 0) {
  const r: { result?: T; onsuccess?: () => void; onerror?: () => void } = {}
  setTimeout(() => {
    r.result = f()
    r.onsuccess?.()
  }, ms)
  return r
}
const store = {
  get: (k: string) => request(() => structuredClone(held.get(k))),
  put: (v: unknown, k: string) =>
    request(
      () => {
        held.set(k, structuredClone(v))
        wrote.push(k)
      },
      k.includes('\u0000') ? 0 : slow,
    ),
  delete: (k: string) => request(() => void held.delete(k)),
}
globalThis.indexedDB = {
  open: () => {
    const r = request(() => ({
      createObjectStore: () => store,
      transaction: () => ({ objectStore: () => store }),
    })) as { result?: unknown; onupgradeneeded?: () => void }
    return r
  },
} as unknown as IDBFactory

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const bytesWritten = (key: string) => wrote.filter((k) => k.startsWith(`${key}\u0000`)).length
const bytesHeld = (key: string) => [...held.keys()].filter((k) => k.startsWith(`${key}\u0000`))
const records = (key: string) => wrote.filter((k) => k === key).length
/** Waits, however loaded the machine, for what is checked to hold. */
const until = (f: () => void) => vi.waitFor(f, { timeout: 5000, interval: 20 })
/** The box has its draft, and what fills it is behind it: the next change is the writer's. */
const ready = async (k: { loaded: { value: boolean } }) => {
  await until(() => expect(k.loaded.value).toBe(true))
  await wait(10)
}

describe('The idea’s draft on the device', () => {
  it('keeps a waiting file’s bytes once: a pause in typing writes the words alone', async () => {
    const key = 'new-book:bytes'
    const scope = effectScope()
    const k = scope.run(() => useSparkDraft({ key }))!
    await ready(k)
    k.draft.files.push({
      id: 0,
      name: 'map.txt',
      kind: 'text',
      file: new File(['an island'], 'map.txt'),
    })
    await until(() => expect(records(key)).toBe(1))
    expect(bytesWritten(key)).toBe(1)
    k.draft.text = 'Maëlle'
    await until(() => expect(records(key)).toBe(2))
    k.draft.title = 'The Island'
    await until(() => expect(records(key)).toBe(3))
    expect(bytesWritten(key)).toBe(1)
    // The record names the bytes; it does not hold them.
    expect(JSON.stringify(held.get(key))).not.toContain('an island')
    // The file removed, its bytes go too.
    k.draft.files = []
    await until(() => expect(bytesHeld(key)).toEqual([]))
    scope.stop()
    await forgetSparkDraft(key)
  })

  it('gives the draft back with its files after a reload, and lets go of every byte when forgotten', async () => {
    const key = 'new-book:reload'
    const one = effectScope()
    const a = one.run(() => useSparkDraft({ key }))!
    await ready(a)
    a.draft.text = 'Notes'
    a.draft.files.push({
      id: 0,
      name: 'map.txt',
      kind: 'text',
      file: new File(['an island'], 'map.txt'),
    })
    await until(() => expect(records(key)).toBe(1))
    one.stop()
    // A reload: nothing in memory, the device's copy alone.
    await forgetLiveOnly(key)
    const two = effectScope()
    const b = two.run(() => useSparkDraft({ key }))!
    await ready(b)
    expect(b.draft.text).toBe('Notes')
    expect(await b.draft.files[0]!.file!.text()).toBe('an island')
    // Typing again writes no bytes a second time.
    const before = bytesWritten(key)
    b.draft.text = 'More notes'
    await until(() => expect(records(key)).toBe(2))
    expect(bytesWritten(key)).toBe(before)
    two.stop()
    await forgetSparkDraft(key)
    expect(held.has(key)).toBe(false)
    expect(bytesHeld(key)).toEqual([])
  })

  it('still loads a draft kept in the old shape, its bytes in the record', async () => {
    const key = 'new-book:old'
    held.set(key, {
      v: 1,
      at: Date.now(),
      title: 'Old',
      text: 'Kept before',
      files: [{ id: 0, name: 'map.txt', kind: 'text', data: new TextEncoder().encode('tides') }],
      left: [],
    })
    const scope = effectScope()
    const k = scope.run(() => useSparkDraft({ key }))!
    await ready(k)
    expect(k.draft.text).toBe('Kept before')
    expect(await k.draft.files[0]!.file!.text()).toBe('tides')
    scope.stop()
    // Something that is not a draft at all is dropped, never a crash.
    held.set('new-book:junk', { v: 2, at: Date.now(), text: 'x', files: [null, 3, { id: 0 }] })
    const junk = effectScope()
    const j = junk.run(() => useSparkDraft({ key: 'new-book:junk' }))!
    await ready(j)
    expect(j.draft.files).toEqual([])
    junk.stop()
    await forgetSparkDraft(key)
    await forgetSparkDraft('new-book:junk')
  })

  it('stays forgotten when a write was in flight as it was let go of', async () => {
    const key = 'book:in-flight'
    const scope = effectScope()
    const k = scope.run(() => useSparkDraft({ key }))!
    await ready(k)
    slow = 300
    k.draft.text = 'Written as Start is pressed'
    await wait(0)
    k.flush()
    await wait(20)
    // The write has started and not landed: Start lets the draft go.
    await forgetSparkDraft(key)
    await wait(50)
    slow = 0
    expect(records(key)).toBe(1)
    expect(held.has(key)).toBe(false)
    scope.stop()
  })

  it('a file still saving when the box closed comes back saved, never as "saving" for good', async () => {
    const key = 'book:late'
    const att: Attachment = {
      name: 'notes.txt',
      path: 'World/Media/assets/notes.txt',
      kind: 'text',
      mime: 'text/plain',
      size: 3,
    }
    const one = effectScope()
    const a = one.run(() => useSparkDraft({ key }))!
    await ready(a)
    a.draft.text = 'Notes'
    // In a book, a file shows at once and is saved after (useAttachments with the box's settler).
    a.draft.files.push({ id: 0, name: 'notes.txt', kind: 'text' })
    const saved = a.settler()
    await until(() => expect(records(key)).toBe(1))
    one.stop()

    // Opened again before the save lands: no chip waiting for a save no one makes.
    const two = effectScope()
    const b = two.run(() => useSparkDraft({ key }))!
    await ready(b)
    expect(b.draft.text).toBe('Notes')
    expect(b.draft.files).toEqual([])
    // The save lands: in the box open on the draft, and in the draft kept.
    saved(0, 'notes.txt', att)
    expect(b.draft.files.map((f) => f.att?.path)).toEqual([att.path])
    two.stop()

    // Saved while no box is open: the draft kept has it when the box opens.
    const three = effectScope()
    const c = three.run(() => useSparkDraft({ key }))!
    await ready(c)
    c.draft.files.push({ id: 1, name: 'more.txt', kind: 'text' })
    const later = c.settler()
    three.stop()
    later(1, 'more.txt', { ...att, name: 'more.txt', path: 'World/Media/assets/more.txt' })
    const four = effectScope()
    const d = four.run(() => useSparkDraft({ key }))!
    await ready(d)
    expect(d.draft.files.map((f) => f.name)).toEqual(['notes.txt', 'more.txt'])
    expect(d.draft.files.every((f) => f.att)).toBe(true)
    four.stop()
    await forgetSparkDraft(key)
  })
})

/** What a reload does: the session's copy goes, the device's stays. */
async function forgetLiveOnly(key: string) {
  const copy = new Map(held)
  await forgetSparkDraft(key)
  for (const [k, v] of copy) held.set(k, v)
}
