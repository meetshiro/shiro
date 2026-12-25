import { onBeforeUnmount, onMounted, ref } from 'vue'
import { fromWindow } from '../uiZoom'

/**
 * How much of the screen an on-screen keyboard covers, from the visual viewport (and the
 * VirtualKeyboard API where there is one). Kept in `--keyboard-inset` on the document, so bars
 * fixed at the bottom sit above the keyboard, and returned for components that place things.
 * The visible height goes in `--viewport-height`, so a sheet fixed at the bottom can be no taller
 * than what is left above the keyboard.
 *
 * One watcher for the whole app (App.vue starts it): Write's editor asks for the same one, and the
 * document's values stay while anyone still listens.
 */
const inset = ref(0)
let users = 0
let frame = 0

function read() {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(() => {
    const vv = window.visualViewport
    const vk = (navigator as Navigator & { virtualKeyboard?: { boundingRect: DOMRect } })
      .virtualKeyboard
    const fromVk = vk?.boundingRect.height ?? 0
    // Pinched in, the visual viewport is smaller without any keyboard: only a page at its own
    // scale says how much a keyboard covers.
    const zoomed = !!vv && vv.scale > 1.05
    // The keyboard's whole height, wherever the browser has slid the page to.
    const fromVv = vv && !zoomed ? Math.max(0, window.innerHeight - vv.height) : 0
    // Under 80 px is browser chrome moving, not a keyboard. Both lengths are styles, so they are
    // counted in the interface's own pixels when it is zoomed.
    const h = Math.max(fromVk, fromVv)
    inset.value = h > 80 ? Math.round(fromWindow(h)) : 0
    // iPhone Safari does not make the page shorter for its keyboard: it slides the whole page up
    // to keep the caret in sight. The app makes room for the keyboard itself (the padding below),
    // so it slides the page back: slid, the foot of the page showed under the text, a band of
    // the desk where Safari's bar had been, and the keyboard seemed not to be up at all. Only a
    // page that does not scroll on its own: everything in the app scrolls inside its panes.
    if (inset.value && vv && !zoomed && vv.offsetTop > 0) {
      const page = document.scrollingElement ?? document.documentElement
      if (page.scrollHeight <= window.innerHeight + 1) window.scrollTo(0, 0)
    }
    const root = document.documentElement
    root.style.setProperty('--keyboard-inset', `${inset.value}px`)
    root.style.setProperty(
      '--viewport-height',
      `${Math.round(fromWindow(window.innerHeight) - inset.value)}px`,
    )
    root.classList.toggle('keyboard-open', inset.value > 0)
  })
}

function start() {
  if (users++) return
  const vk = (
    navigator as Navigator & { virtualKeyboard?: EventTarget & { overlaysContent: boolean } }
  ).virtualKeyboard
  if (vk) {
    vk.overlaysContent = true
    vk.addEventListener('geometrychange', read)
  }
  window.visualViewport?.addEventListener('resize', read)
  window.visualViewport?.addEventListener('scroll', read)
  window.addEventListener('resize', read)
  read()
}

function stop() {
  if (--users) return
  cancelAnimationFrame(frame)
  const vk = (navigator as Navigator & { virtualKeyboard?: EventTarget }).virtualKeyboard
  vk?.removeEventListener('geometrychange', read)
  window.visualViewport?.removeEventListener('resize', read)
  window.visualViewport?.removeEventListener('scroll', read)
  window.removeEventListener('resize', read)
  const root = document.documentElement
  root.style.removeProperty('--keyboard-inset')
  root.style.removeProperty('--viewport-height')
  root.classList.remove('keyboard-open')
  inset.value = 0
}

export function useKeyboardInset() {
  onMounted(start)
  onBeforeUnmount(stop)
  return inset
}

/**
 * iPhone and iPad Safari zoom the page in when a field under 16px takes the focus, and stay zoomed:
 * the app then looks cut off on both sides. A viewport that may not scale past 1 stops that zoom
 * there; Safari still lets the writer pinch to zoom, so nothing is taken from them. Other browsers
 * would take the pinch away too, so only Apple's touch screens get it.
 */
export function keepPhoneScale() {
  if (typeof document === 'undefined') return
  const touchApple =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  if (!touchApple) return
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')
  if (!meta || /maximum-scale/.test(meta.content)) return
  meta.content = `${meta.content}, maximum-scale=1`
}
