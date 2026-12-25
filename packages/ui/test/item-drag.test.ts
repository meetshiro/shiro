import { afterEach, describe, expect, it, vi } from 'vitest'
import { chapterNotes, notesOf, passageName, quoteNotes } from '../src/composables/useItemDrops'
import {
  hasItem,
  ITEM_DRAG,
  itemDrag,
  itemFor,
  itemOf,
  startItemDrag,
  stopItemDrag,
  trackItemDrags,
} from '../src/drop/itemDrag'

/** A drag event with a data transfer that keeps what is set on it. */
function drag(type: string, data: Record<string, string> = {}, init: Partial<DragEvent> = {}) {
  const store = { ...data }
  const e = new Event(type, { bubbles: true, cancelable: true }) as DragEvent
  const dt = {
    get types() {
      return Object.keys(store)
    },
    setData: (k: string, v: string) => (store[k] = v),
    getData: (k: string) => store[k] ?? '',
    setDragImage: vi.fn(),
    dropEffect: 'none',
  }
  Object.defineProperty(e, 'dataTransfer', { value: dt })
  for (const [k, v] of Object.entries(init)) Object.defineProperty(e, k, { value: v })
  return e
}

describe('dragging the book’s own things', () => {
  afterEach(() => {
    vi.useRealTimers()
    itemDrag.active = false
    itemDrag.item = null
    itemDrag.copy = false
    itemDrag.hint = ''
  })

  it('carries the item as its own type, with Alt as a copy', () => {
    const e = drag('dragstart', {}, {
      altKey: true,
      clientX: 10,
      clientY: 20,
    } as Partial<DragEvent>)
    const item = { kind: 'scene', id: 's1', title: 'The jetty' } as const
    startItemDrag(e, item, { kind: 'Scene' })
    expect(hasItem(e)).toBe(true)
    expect(JSON.parse(e.dataTransfer!.getData(ITEM_DRAG))).toEqual(item)
    expect(itemDrag.item).toEqual(item)
    expect(itemDrag.copy).toBe(true)
    expect(itemDrag.x).toBe(10)
    expect(e.dataTransfer!.setDragImage).toHaveBeenCalled()
  })

  it('reads the item from the drag when another window started it', () => {
    const passage = { kind: 'passage', scene: 's2', text: 'Rain *again*.', label: 'Rain again.' }
    const e = drag('dragover', { [ITEM_DRAG]: JSON.stringify(passage) })
    expect(itemOf(e)).toEqual(passage)
    expect(itemFor(e, (i) => i.kind === 'scene')).toBeNull()
    expect(itemOf(drag('dragover', { Files: '' }))).toBeNull()
  })

  it('ends on the window’s drop, or after a while with no dragover', () => {
    vi.useFakeTimers()
    const stop = trackItemDrags(window)
    itemDrag.item = { kind: 'scene', id: 's1', title: 'A' }
    itemDrag.active = true
    window.dispatchEvent(
      drag('dragover', { [ITEM_DRAG]: '{}' }, { altKey: true } as Partial<DragEvent>),
    )
    expect(itemDrag.copy).toBe(true)
    vi.advanceTimersByTime(1300)
    expect(itemDrag.item).toBeNull()
    expect(itemDrag.active).toBe(false)
    stop()
  })

  it('keeps the item for the drop’s own handlers, then lets go', () => {
    vi.useFakeTimers()
    itemDrag.item = { kind: 'chapter', id: 'c1', title: 'One', scenes: 2 }
    stopItemDrag()
    expect(itemDrag.item).not.toBeNull()
    vi.runAllTimers()
    expect(itemDrag.item).toBeNull()
  })
})

describe('what an entry made from the book holds', () => {
  it('names a passage by its first words', () => {
    expect(passageName('The rain had not stopped since Tuesday…')).toBe('The rain had not stopped…')
    expect(passageName('Nell ran.')).toBe('Nell ran')
  })

  it('keeps a script a script', () => {
    expect(notesOf('INT. JETTY - NIGHT\n\nNell waits.', true)).toBe(
      '```fountain\nINT. JETTY - NIGHT\n\nNell waits.\n```',
    )
    expect(notesOf('  Prose.  ', false)).toBe('Prose.')
  })

  it('gives a chapter a heading per scene', () => {
    expect(
      chapterNotes([
        { title: 'Arrival', body: 'She came.', script: false },
        { title: 'Empty', body: '', script: false },
      ]),
    ).toBe('## Arrival\n\nShe came.\n\n## Empty')
  })

  it('quotes a passage at the end of the notes, with its scene', () => {
    expect(quoteNotes('Old notes.', 'One.\n\nTwo.', 'The jetty')).toBe(
      'Old notes.\n\n> One.\n>\n> Two.\n>\n> — *The jetty*\n',
    )
    expect(quoteNotes('', 'One.', 'S')).toBe('> One.\n>\n> — *S*\n')
  })
})
