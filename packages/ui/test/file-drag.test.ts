import { afterEach, describe, expect, it } from 'vitest'
import { dragTakes, fileDrag, takesImage, trackFileDrags } from '../src/drop/fileDrag'

/** A drag event carrying files of these types, as the webview sends it. */
function drag(type: string, mimes: string[]) {
  const e = new Event(type, { bubbles: true, cancelable: true }) as DragEvent
  Object.defineProperty(e, 'dataTransfer', {
    value: { types: ['Files'], items: mimes.map((m) => ({ kind: 'file', type: m })) },
  })
  return e
}

describe('file drags over the window', () => {
  let stop = () => {}
  afterEach(() => {
    stop()
    document.body.innerHTML = ''
  })

  it('is on from the file coming in until it leaves the window', () => {
    stop = trackFileDrags()
    const a = document.createElement('div')
    const b = document.createElement('div')
    document.body.append(a, b)
    a.dispatchEvent(drag('dragenter', ['image/png']))
    expect(fileDrag.active).toBe(true)
    expect(fileDrag.mimes).toEqual(['image/png'])
    // Moving from one element to the next: the next is entered before the first is left.
    b.dispatchEvent(drag('dragenter', ['image/png']))
    a.dispatchEvent(drag('dragleave', ['image/png']))
    expect(fileDrag.active).toBe(true)
    b.dispatchEvent(drag('dragleave', ['image/png']))
    expect(fileDrag.active).toBe(false)
  })

  it('ends on the drop', () => {
    stop = trackFileDrags()
    document.body.dispatchEvent(drag('dragenter', ['application/pdf']))
    document.body.dispatchEvent(drag('drop', ['application/pdf']))
    expect(fileDrag.active).toBe(false)
  })

  it('tells which spots take the files', () => {
    stop = trackFileDrags()
    document.body.dispatchEvent(drag('dragenter', ['application/pdf']))
    expect(dragTakes(takesImage)).toBe(false)
    expect(dragTakes((m) => m === 'application/pdf')).toBe(true)
    document.body.dispatchEvent(drag('drop', []))
    // A file the webview cannot type is let through: the spot decides once it has it.
    document.body.dispatchEvent(drag('dragenter', ['']))
    expect(dragTakes(takesImage)).toBe(true)
  })
})
