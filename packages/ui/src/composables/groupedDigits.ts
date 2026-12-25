// A whole number in a text field, shown with the language's thousands separator as it is typed
// (EN 10,000, FR 10 000 with a narrow no-break space). The caret stays after the same digit when
// a separator comes or goes, and Backspace or Delete next to a separator takes the digit beyond
// it, as if the separator were not there.

/** The digits of a field's text, without leading zeros: "10,000 words" is "10000". */
export function digitsOf(s: string): string {
  return s.replace(/\D/g, '').replace(/^0+/, '')
}

/** Where the caret goes in `text` to sit after its `count`-th digit. */
function afterDigit(text: string, count: number): number {
  if (count <= 0) return 0
  let seen = 0
  for (let i = 0; i < text.length; i++) {
    if (/\d/.test(text[i]!) && ++seen === count) return i + 1
  }
  return text.length
}

/**
 * Reformats the field after an input event: digits only, grouped with `format`, at most `max`.
 * Returns the digits ("" when empty), for the model.
 */
export function regroup(
  el: HTMLInputElement,
  format: (n: number) => string,
  max = Number.MAX_SAFE_INTEGER,
): string {
  const at = el.selectionStart ?? el.value.length
  const raw = el.value.replace(/\D/g, '')
  let digits = digitsOf(raw)
  // The digits before the caret, less the leading zeros that go.
  let before = el.value.slice(0, at).replace(/\D/g, '').length - (raw.length - digits.length)
  if (digits && Number(digits) > max) {
    digits = String(max)
    before = digits.length
  }
  const text = digits ? format(Number(digits)) : ''
  if (text !== el.value) {
    el.value = text
    const pos = afterDigit(text, before)
    if (el.ownerDocument.activeElement === el) el.setSelectionRange(pos, pos)
  }
  return digits
}

/**
 * On beforeinput: Backspace just after a separator (or Delete just before one) removes the digit
 * on its far side, since removing the separator alone would only bring it back.
 */
export function skipSeparator(e: InputEvent) {
  const el = e.target as HTMLInputElement
  const from = el.selectionStart
  if (from === null || from !== el.selectionEnd) return
  const back = e.inputType === 'deleteContentBackward'
  if (!back && e.inputType !== 'deleteContentForward') return
  const v = el.value
  let i = back ? from - 1 : from
  if (i < 0 || i >= v.length || /\d/.test(v[i]!)) return
  while (i >= 0 && i < v.length && !/\d/.test(v[i]!)) i += back ? -1 : 1
  if (i < 0 || i >= v.length) return
  // Drop the digit and let the input event regroup the rest.
  e.preventDefault()
  el.value = v.slice(0, i) + v.slice(i + 1)
  el.setSelectionRange(i, i)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}
