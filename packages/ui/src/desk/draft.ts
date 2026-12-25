// The capture window's draft (docs/desk, section 3.2): kept from the first key, cleared only once
// the capture is written, so hiding the window, a failed write or a quit never loses a thought.

const KEY = 'shiro.desk.draft'

export function readDraft(): string {
  try {
    return globalThis.localStorage?.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}

export function keepDraft(text: string) {
  try {
    if (text) globalThis.localStorage?.setItem(KEY, text)
    else globalThis.localStorage?.removeItem(KEY)
  } catch {
    // Storage off or full: the draft lasts as long as the window, which is as long as the app.
  }
}
