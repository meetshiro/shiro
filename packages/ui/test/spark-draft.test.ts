import { describe, expect, it } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import {
  DRAFT_DAYS,
  DRAFT_FILE_BYTES,
  draftOf,
  emptySpark,
  forgetSparkDraft,
  keptOf,
  sparkIsEmpty,
  useSparkDraft,
} from '../src/composables/useSparkDraft'
import type { Pending } from '../src/composables/useAttachments'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('Spark drafts', () => {
  it('count notes and files, not a title alone', () => {
    expect(sparkIsEmpty({ ...emptySpark(), title: 'The Island' })).toBe(true)
    expect(sparkIsEmpty(emptySpark('  '))).toBe(true)
    expect(sparkIsEmpty(emptySpark('A mapmaker'))).toBe(false)
  })

  it('name waiting files by where their bytes are kept, and give them back as files', async () => {
    const d = emptySpark('Notes')
    d.title = 'The Island'
    d.files = [
      { id: 0, name: 'map.txt', kind: 'text', file: new File(['an island'], 'map.txt') },
      {
        id: 1,
        name: 'kept.pdf',
        kind: 'pdf',
        att: { path: 'Uploads/kept.pdf', name: 'kept.pdf', kind: 'pdf' } as never,
      },
    ]
    const kept = keptOf(d, 1000, () => 'bytes:map')
    expect(kept.left).toEqual([])
    // The record holds no bytes: they are kept apart, once.
    expect(kept.files[0]).toEqual({ id: 0, name: 'map.txt', kind: 'text', bytes: 'bytes:map' })
    const data = new Uint8Array(await d.files[0]!.file!.arrayBuffer())
    const read = { ...kept, files: [{ ...kept.files[0]!, data }, kept.files[1]!] }
    const back = draftOf(structuredClone(read), 2000)!
    expect(back.at).toBe(1000)
    expect(back.draft).toMatchObject({
      title: 'The Island',
      text: 'Notes',
    })
    expect(back.draft.files.map((f) => f.name)).toEqual(['map.txt', 'kept.pdf'])
    expect(await back.draft.files[0]!.file!.text()).toBe('an island')
    expect(back.draft.files[1]!.att).toEqual(d.files[1]!.att)
    // A file whose bytes are gone is left out, never shown as waiting.
    expect(draftOf(structuredClone(kept), 2000)!.draft.files.map((f) => f.name)).toEqual([
      'kept.pdf',
    ])
  })

  it('name the files too large to keep, to add again', () => {
    const d = emptySpark('Notes')
    const big = new File([new Uint8Array(DRAFT_FILE_BYTES + 1)], 'scan.pdf')
    d.files = [{ id: 0, name: 'scan.pdf', kind: 'pdf', file: big }]
    const kept = keptOf(d, 0, () => 'bytes:scan')
    expect(kept.files).toEqual([])
    expect(kept.left).toEqual(['scan.pdf'])
  })

  it(`let go of a draft after ${DRAFT_DAYS} days, and of what is not one`, async () => {
    const kept = keptOf(emptySpark('Notes'), 0, () => '')
    expect(draftOf(kept, DRAFT_DAYS * 86_400_000 - 1)).not.toBeNull()
    expect(draftOf(kept, DRAFT_DAYS * 86_400_000 + 1)).toBeNull()
    expect(draftOf({ v: 2 }, 0)).toBeNull()
    expect(draftOf(null, 0)).toBeNull()
    expect(
      draftOf(
        keptOf(emptySpark(), 0, () => ''),
        0,
      ),
    ).toBeNull()
    expect(draftOf({ v: 2, at: 0, text: 'Notes', files: 'not a list' }, 0)?.draft.text).toBe(
      'Notes',
    )
  })

  it('outlive the box: a second keeper on the same key finds the first one’s words', async () => {
    await forgetSparkDraft('new-book:test')
    const scope = effectScope()
    const one = scope.run(() => useSparkDraft({ key: 'new-book:test' }))!
    await wait(0)
    one.draft.text = 'Maëlle finds the maps.'
    one.draft.title = 'The Island'
    await wait(450)
    scope.stop()

    const again = effectScope()
    const two = again.run(() => useSparkDraft({ key: 'new-book:test' }))!
    await wait(0)
    expect(two.draft.text).toBe('Maëlle finds the maps.')
    expect(two.draft.title).toBe('The Island')
    expect(two.restored.value).not.toBeNull()

    // Start over empties the box and can be undone until the writer types again.
    two.startOver()
    await nextTick()
    expect(two.draft.text).toBe('')
    expect(two.draft.title).toBe('The Island')
    two.bringBack()
    expect(two.draft.text).toBe('Maëlle finds the maps.')

    // Read it: the book holds the notes, the draft is gone.
    await two.done()
    // The page closes over the words before the box empties.
    expect(two.draft.text).toBe('Maëlle finds the maps.')
    two.reset()
    expect(two.draft.text).toBe('')
    again.stop()
    const third = effectScope()
    const three = third.run(() => useSparkDraft({ key: 'new-book:test' }))!
    await wait(0)
    expect(three.draft.text).toBe('')
    expect(three.restored.value).toBeNull()
    third.stop()
  })

  it('take what the box starts with when it comes after the box, until the writer changes it', async () => {
    await forgetSparkDraft('book:late')
    const given = ref<{ text: string; files: Pending[] }>({ text: '', files: [] })
    const att = { path: 'World/Media/assets/map.txt', name: 'map.txt', kind: 'text' } as never
    const scope = effectScope()
    const k = scope.run(() => useSparkDraft({ key: 'book:late', initial: () => given.value }))!
    await wait(0)
    expect(k.draft.files).toEqual([])
    // The book's notes and files, read after the box opened.
    given.value = { text: 'Notes', files: [{ id: 0, name: 'map.txt', kind: 'text', att }] }
    await nextTick()
    expect(k.draft.text).toBe('Notes')
    expect(k.draft.files.map((f) => f.name)).toEqual(['map.txt'])
    // Once the writer has changed the box, it is theirs.
    k.draft.text = 'Mine'
    await nextTick()
    given.value = { text: 'Other', files: [] }
    await nextTick()
    expect(k.draft.text).toBe('Mine')
    scope.stop()
    await forgetSparkDraft('book:late')
  })

  it('keep each key’s words under its own key when the key changes mid-typing', async () => {
    const key = ref<string | null>('book:a')
    const scope = effectScope()
    const k = scope.run(() => useSparkDraft({ key }))!
    await wait(0)
    k.draft.text = 'For book A'
    await nextTick()
    key.value = 'book:b'
    await wait(0)
    expect(k.draft.text).toBe('')
    key.value = 'book:a'
    await wait(0)
    expect(k.draft.text).toBe('For book A')
    scope.stop()
    await forgetSparkDraft('book:a')
  })
})
