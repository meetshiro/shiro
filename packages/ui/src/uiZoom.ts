import { platform } from '@floating-ui/dom'

// The interface size is a CSS zoom on <html> (App.vue). Inside a zoomed page the browser speaks two
// kinds of pixel: the page's own, which is what every style is written in (`left: 100px`, a width,
// offsetWidth), and the window's, which is where a box or the pointer really is on the screen. At
// 125 % a box placed at `left: 100px` is reported at 125 by getBoundingClientRect, the pointer over
// it says clientX 125, and the window is still innerWidth wide: taken as they come, a menu placed
// "where the pointer is" lands a quarter too far, and "as tall as the window" is a quarter too tall.
//
// Everything that places a thing by where another thing is goes through here, so that it reads
// places in the page's own pixels. Engines have not always agreed on which numbers a zoom reaches
// (Chromium changed its answer in 2024, when CSS zoom was standardised), so nothing is assumed:
// each kind is measured once per interface size.

interface Scales {
  /** Window pixels per page pixel in what getBoundingClientRect and getClientRects report. */
  rect: number
  /** The same for the pointer: clientX, clientY, and what elementFromPoint takes. */
  pointer: number
  /** The same for the window's own size: innerWidth, innerHeight, the visual viewport, a viewport unit. */
  window: number
}

const ONE: Scales = { rect: 1, pointer: 1, window: 1 }
let measured: { zoom: string; scales: Scales } | null = null

/** A number worth dividing by, or 1. */
const sane = (n: number) => (Number.isFinite(n) && n > 0 ? n : 1)

function measure(): Scales {
  const body = document.body
  if (!body) return ONE
  // A box whose page size is known, in the middle of the window so that every guess at where the
  // pointer would find it stays on screen. It is added, read and removed in one go: never painted.
  const probe = document.createElement('div')
  const KNOWN = 1000
  const SIZE = 4
  const base = 'position:fixed;margin:0;border:0;padding:0;z-index:2147483647;opacity:0;'
  probe.style.cssText = `${base}left:0;top:0;width:${KNOWN}px;height:${KNOWN}px`
  body.appendChild(probe)
  try {
    const rect = sane(probe.getBoundingClientRect().width / KNOWN)
    probe.style.cssText = `${base}inset:0`
    const full = probe.getBoundingClientRect()
    const page = { width: full.width / rect, height: full.height / rect }
    const window_ = sane(globalThis.innerWidth / page.width)
    const at = { x: Math.round(page.width / 2), y: Math.round(page.height / 2) }
    probe.style.cssText = `${base}left:${at.x}px;top:${at.y}px;width:${SIZE}px;height:${SIZE}px`
    // The pointer: the first guess under which the middle of the box is the box.
    const middle = { x: at.x + SIZE / 2, y: at.y + SIZE / 2 }
    const pointer =
      [rect, window_, 1].find(
        (k) => document.elementFromPoint?.(middle.x * k, middle.y * k) === probe,
      ) ?? rect
    return { rect, pointer, window: window_ }
  } finally {
    probe.remove()
  }
}

function scales(): Scales {
  if (typeof document === 'undefined') return ONE
  // Read from the style App.vue writes, which costs nothing: no zoom, nothing to measure.
  const zoom = document.documentElement.style.getPropertyValue('zoom')
  if (!zoom || zoom === '1') return ONE
  if (measured?.zoom !== zoom) measured = { zoom, scales: measure() }
  return measured.scales
}

/** A box in the page's own pixels, as plain numbers. */
export interface PageRect {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
  x: number
  y: number
}

/** A box as it was read. The editor's coordsAtPos gives the four edges and no size. */
export interface ReadRect {
  left: number
  top: number
  right: number
  bottom: number
  width?: number
  height?: number
}

function scaled(r: ReadRect, by: number): PageRect {
  const left = r.left / by
  const top = r.top / by
  return {
    left,
    top,
    right: r.right / by,
    bottom: r.bottom / by,
    width: (r.width ?? r.right - r.left) / by,
    height: (r.height ?? r.bottom - r.top) / by,
    x: left,
    y: top,
  }
}

/** A length read from getBoundingClientRect, getClientRects or the editor's coordsAtPos. */
export const fromRect = (n: number) => n / scales().rect
/** A place read from a pointer event: clientX, clientY. */
export const fromPointer = (n: number) => n / scales().pointer
/** A length read from the window: innerWidth, innerHeight, the visual viewport. */
export const fromWindow = (n: number) => n / scales().window
/** A page length as getBoundingClientRect would report it, to compare with a box read raw. */
export const toRect = (n: number) => n * scales().rect

/**
 * Where an element is, or a place in the text as coordsAtPos gives it, in the page's own pixels:
 * what `left` and `top` can be set to.
 */
export function pageRect(of: Element | Range | ReadRect): PageRect {
  const r = 'getBoundingClientRect' in of ? of.getBoundingClientRect() : of
  return scaled(r, scales().rect)
}

/** Where a pointer event happened, in the page's own pixels. */
export function pagePoint(e: { clientX: number; clientY: number }): { x: number; y: number } {
  const by = scales().pointer
  return { x: e.clientX / by, y: e.clientY / by }
}

/** The window's size in the page's own pixels: the room a pop-up has. */
export function pageWindow(): { width: number; height: number } {
  const by = scales().window
  return { width: globalThis.innerWidth / by, height: globalThis.innerHeight / by }
}

// Every menu, select and popover is placed by reka-ui, which asks Floating UI where. Floating UI
// reads the anchor and the window as they come (window pixels) and the pop-up's own size in page
// pixels, then writes its answer as a style. Its two readings are corrected here, once, for all of
// them: the anchor's box and the window it must stay inside.
type FloatingPlatform = typeof platform
type ElementRectsArgs = Parameters<FloatingPlatform['getElementRects']>[0]
type ClippingRectArgs = Parameters<FloatingPlatform['getClippingRect']>[0]

const original = {
  getElementRects: platform.getElementRects,
  getClippingRect: platform.getClippingRect,
}

platform.getElementRects = async function (this: FloatingPlatform, args: ElementRectsArgs) {
  const rects = await original.getElementRects.call(this, args)
  const s = scales()
  if (s === ONE) return rects
  // An anchor measured against a positioned ancestor is already divided by that ancestor's scale.
  const parent = await (this.getOffsetParent ?? platform.getOffsetParent)(args.floating)
  if (await platform.isElement(parent)) return rects
  // A place with no element behind it is where the pointer was (a right-click menu).
  const by = (await platform.isElement(args.reference)) ? s.rect : s.pointer
  const { x, y, width, height } = rects.reference
  return { ...rects, reference: { x: x / by, y: y / by, width: width / by, height: height / by } }
}

platform.getClippingRect = function (this: FloatingPlatform, args: ClippingRectArgs) {
  if (scales() === ONE || args.rootBoundary !== 'viewport') {
    return original.getClippingRect.call(this, args)
  }
  const { width, height } = pageWindow()
  return original.getClippingRect.call(this, {
    ...args,
    rootBoundary: { x: 0, y: 0, width, height },
  })
}
