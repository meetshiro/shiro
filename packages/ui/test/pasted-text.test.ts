import { describe, expect, it } from 'vitest'
import {
  isLongPaste,
  LONG_PASTE_CHARS,
  LONG_PASTE_LINES,
  pasteName,
} from '../src/components/shell/pastedText'

describe('a long paste in the message box', () => {
  it('stays text when it is a sentence or a paragraph', () => {
    expect(isLongPaste('Does the ferry scene land?')).toBe(false)
    expect(isLongPaste('a'.repeat(LONG_PASTE_CHARS))).toBe(false)
    expect(isLongPaste('line\n'.repeat(LONG_PASTE_LINES - 1))).toBe(false)
    expect(isLongPaste(' \n'.repeat(4000))).toBe(false)
  })

  it('becomes a file past the length or the line count', () => {
    expect(isLongPaste('a'.repeat(LONG_PASTE_CHARS + 1))).toBe(true)
    expect(isLongPaste('short\n'.repeat(LONG_PASTE_LINES + 1))).toBe(true)
    expect(isLongPaste('one\r\n'.repeat(LONG_PASTE_LINES + 1))).toBe(true)
  })

  it('is named after its first words', () => {
    expect(pasteName('The flats ran white.\nRousse waited.', 'Pasted text')).toBe(
      'Pasted text (The flats ran white).txt',
    )
    expect(
      pasteName('\n\n  Chapter one: the ferry leaves at six and nobody sees it go', 'Pasted text'),
    ).toBe('Pasted text (Chapter one the ferry leaves at…).txt')
    expect(pasteName('a/b\\c*d?e"f<g>h|i', 'Texte collé')).toBe(
      'Texte collé (a b c d e f g h i).txt',
    )
  })

  it('cuts one long word, and falls back to the label alone', () => {
    expect(pasteName('x'.repeat(80), 'Pasted text')).toBe(`Pasted text (${'x'.repeat(32)}…).txt`)
    expect(pasteName('   \n  ', 'Pasted text')).toBe('Pasted text.txt')
    expect(pasteName('???', 'Pasted text')).toBe('Pasted text.txt')
  })
})
