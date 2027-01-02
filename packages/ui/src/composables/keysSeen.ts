/**
 * Marks the page (`html[data-keys]`) while the writer moves around with a keyboard, so a touch
 * screen shows focus rings only then (styles/base.css). Typing does not count: the screen's own
 * keyboard types too. A touch takes the mark off.
 */
export function watchKeys() {
  const root = document.documentElement
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Tab' || e.key.startsWith('Arrow')) root.dataset.keys = ''
    },
    true,
  )
  window.addEventListener('pointerdown', () => delete root.dataset.keys, true)
}
