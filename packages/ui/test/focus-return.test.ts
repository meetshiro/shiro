import { describe, expect, it } from 'vitest'
import { keepFocusThatMovedOn, returnFocusTo } from '../src/composables/focusReturn'

// A popover anchored to a button gives focus back to it as it closes, unless the writer has
// already moved on: another card opened while this one faded keeps its field focused.

const UNMOUNT = 'focusScope.autoFocusOnUnmount'

function setUp() {
  keepFocusThatMovedOn()
  document.body.innerHTML = `
    <button id="opener">Book target</button>
    <div role="dialog" id="closing" data-state="closed"><input id="old" /></div>
    <div role="dialog" id="other" data-state="open"><input id="field" /></div>`
  const el = (id: string) => document.getElementById(id) as HTMLElement
  const closing = el('closing')
  closing.addEventListener(UNMOUNT, (e) => returnFocusTo(e, el('opener')))
  const close = () => {
    const e = new CustomEvent(UNMOUNT, { cancelable: true })
    closing.dispatchEvent(e)
    return e
  }
  return { el, close }
}

describe('returnFocusTo', () => {
  it('gives focus back to the button when it was left on nothing', () => {
    const { el, close } = setUp()
    ;(document.activeElement as HTMLElement | null)?.blur()
    const e = close()
    expect(document.activeElement).toBe(el('opener'))
    // reka's own focus return is cancelled: the button is focused once, by us.
    expect(e.defaultPrevented).toBe(true)
  })

  it('leaves focus in another card opened while this one faded', () => {
    const { el, close } = setUp()
    el('field').focus()
    close()
    expect(document.activeElement).toBe(el('field'))
  })
})
