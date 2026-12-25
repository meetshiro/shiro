// What stands upright in a vertical line: a number of two digits (12), or two marks (!?), set side
// by side in one square (tate-chu-yoko). Longer runs of Latin letters and figures lie on their side.

export interface TextSpan {
  from: number
  to: number
}

/** Two or three half-width digits or marks standing alone among full-width text. */
const TCY = /(?<![\u0021-\u007e])(?:\d{2,3}|[!?]{2,3})(?![\u0021-\u007e])/g

/** The stretches of a paragraph set upright in one square, as offsets into it. */
export function uprightSpans(text: string): TextSpan[] {
  if (!/[\d!?]/.test(text)) return []
  return [...text.matchAll(TCY)].map((m) => ({ from: m.index, to: m.index + m[0].length }))
}

/** A half-width character alone (1, A): upright in vertical text as its full-width form is. */
const LONE = /(?<![\u0021-\u007e])[0-9A-Za-z](?![\u0021-\u007e])/g
export function loneSpans(text: string): TextSpan[] {
  return [...text.matchAll(LONE)].map((m) => ({ from: m.index, to: m.index + 1 }))
}
