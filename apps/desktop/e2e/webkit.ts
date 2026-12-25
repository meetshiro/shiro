import type { Page } from '@playwright/test'

/**
 * Plays the Mac app (WebKit): text in a scene the page has not laid out yet (content-visibility:
 * auto, far from the screen) measures as an empty box at the top left, where Chromium lays it out
 * on demand.
 */
export const playWebKit = (page: Page) =>
  page.addInitScript(() => {
    const elBox = Element.prototype.getBoundingClientRect
    // Skipped: inside a box with content-visibility: auto that is far from the screen.
    const skipped = (n: Node | null) => {
      for (
        let el = n instanceof Element ? n : (n?.parentElement ?? null);
        el;
        el = el.parentElement
      ) {
        if (getComputedStyle(el).contentVisibility !== 'auto') continue
        const r = elBox.call(el)
        return r.bottom < -innerHeight / 2 || r.top > innerHeight * 1.5
      }
      return false
    }
    const empty = () => new DOMRect(0, 0, 0, 0)
    const rangeRects = Range.prototype.getClientRects
    const rangeBox = Range.prototype.getBoundingClientRect
    const elRects = Element.prototype.getClientRects
    Range.prototype.getClientRects = function () {
      return skipped(this.startContainer)
        ? (elRects.call(document.createElement('i')) as DOMRectList)
        : rangeRects.call(this)
    }
    Range.prototype.getBoundingClientRect = function () {
      return skipped(this.startContainer) ? empty() : rangeBox.call(this)
    }
    Element.prototype.getClientRects = function () {
      return skipped(this) ? elRects.call(document.createElement('i')) : elRects.call(this)
    }
    Element.prototype.getBoundingClientRect = function () {
      return skipped(this) && !this.classList.contains('scene-section') ? empty() : elBox.call(this)
    }
  })
