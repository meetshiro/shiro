import { afterEach, describe, expect, it } from 'vitest'
import { guardStrayDrops } from '../src/dropGuard'

/** A drag event carrying the given types, as the webview sends it. */
function drag(type: 'dragover' | 'drop', types: string[]) {
  const e = new Event(type, { bubbles: true, cancelable: true }) as DragEvent
  Object.defineProperty(e, 'dataTransfer', { value: { types, dropEffect: 'copy' } })
  return e
}

describe('stray drops', () => {
  let stop = () => {}
  afterEach(() => {
    stop()
    document.body.innerHTML = ''
  })

  it('keeps a file dropped on nothing from opening', () => {
    stop = guardStrayDrops()
    const over = drag('dragover', ['Files'])
    document.body.dispatchEvent(over)
    expect(over.defaultPrevented).toBe(true)
    expect(over.dataTransfer!.dropEffect).toBe('none')
    const drop = drag('drop', ['Files'])
    document.body.dispatchEvent(drop)
    expect(drop.defaultPrevented).toBe(true)
  })

  it('leaves a real drop target its say', () => {
    stop = guardStrayDrops()
    const zone = document.createElement('div')
    zone.addEventListener('dragover', (e) => {
      e.preventDefault()
      ;(e as DragEvent).dataTransfer!.dropEffect = 'copy'
    })
    document.body.append(zone)
    const over = drag('dragover', ['Files'])
    zone.dispatchEvent(over)
    expect(over.dataTransfer!.dropEffect).toBe('copy')
  })

  it('lets text and the editor take their own drags', () => {
    stop = guardStrayDrops()
    const text = drag('dragover', ['text/plain'])
    document.body.dispatchEvent(text)
    expect(text.defaultPrevented).toBe(false)
    const editor = document.createElement('div')
    editor.setAttribute('contenteditable', 'true')
    editor.innerHTML = '<p>Once</p>'
    document.body.append(editor)
    const over = drag('dragover', ['Files'])
    editor.firstElementChild!.dispatchEvent(over)
    expect(over.defaultPrevented).toBe(false)
    // ...but a file the editor did not take still does not open.
    const drop = drag('drop', ['Files'])
    editor.firstElementChild!.dispatchEvent(drop)
    expect(drop.defaultPrevented).toBe(true)
    const link = drag('drop', ['text/uri-list'])
    editor.dispatchEvent(link)
    expect(link.defaultPrevented).toBe(false)
  })
})
