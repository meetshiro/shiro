// @vitest-environment happy-dom
import { HindiReader, unicodeToKruti } from '@shiro/core'
import { HINDI_WORDS } from '@shiro/core/hindi-words'
import type { Editor } from '@tiptap/core'
import { afterEach, describe, expect, it } from 'vitest'
import { createSceneEditor, editorMarkdown } from '../src/editor'
import { cleanPastedHTML } from '../src/paste'
import { hindiTypingKey, type HindiKeys } from '../src/hindi'

const reader = new HindiReader(HINDI_WORDS.split(' '))
const made: Editor[] = []
afterEach(() => made.splice(0).forEach((e) => e.destroy()))

function setup(keys: HindiKeys, markdown = '', suggesting = false) {
  const chosen: string[] = []
  const element = document.createElement('div')
  document.body.append(element)
  const e = createSceneEditor({
    element,
    markdown,
    lang: 'hi',
    critic: { suggesting: () => suggesting },
    hindi: { keys: () => keys, reader: () => reader, onChoose: (t, w) => chosen.push(`${t} ${w}`) },
  })
  made.push(e)
  e.commands.focus('end')
  return { e, chosen, text: () => editorMarkdown(e).trim() }
}
const CODES: Record<string, string> = {
  ' ': 'Space',
  '.': 'Period',
  ',': 'Comma',
  '/': 'Slash',
  ';': 'Semicolon',
  "'": 'Quote',
  '"': 'Quote',
  '[': 'BracketLeft',
  '`': 'Backquote',
  '=': 'Equal',
  '<': 'Comma',
  '>': 'Period',
  '{': 'BracketLeft',
  '\\': 'Backslash',
  '-': 'Minus',
}
/** Presses keys as a browser does: the key first, then the text it writes. */
function press(e: Editor, keys: string | string[], more: KeyboardEventInit = {}) {
  for (const key of keys) {
    const shift = /^[A-Z"<>{]$/.test(key)
    const code =
      CODES[key] ??
      (/^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : key)
    const ev = new KeyboardEvent('keydown', { key, code, shiftKey: shift, ...more })
    if (e.view.someProp('handleKeyDown', (f) => f(e.view, ev))) continue
    if (key.length > 1) continue
    const { from, to } = e.state.selection
    const put = () => e.state.tr.insertText(key)
    if (!e.view.someProp('handleTextInput', (f) => f(e.view, from, to, key, put)))
      e.view.dispatch(put())
  }
}
const words = (e: Editor) => hindiTypingKey.getState(e.state)?.words

describe('Hindi typed in Latin letters', () => {
  it('takes the first word at a space, and the danda for a full stop', () => {
    const { e, text, chosen } = setup('phonetic')
    press(e, 'mujhe nahi pata.')
    expect(text()).toBe('मुझे नहीं पता।')
    expect(chosen).toContain('pata पता')
    press(e, ' ghar..')
    expect(text()).toBe('मुझे नहीं पता। घर..')
    press(e, '.')
    expect(text()).toBe('मुझे नहीं पता। घर…')
  })
  it('offers others by number and arrow, and keeps the Latin letters with Escape', () => {
    const { e, text } = setup('phonetic')
    press(e, 'ki')
    expect(words(e)!.slice(0, 2).sort()).toEqual(['कि', 'की'].sort())
    const second = words(e)![1]!
    press(e, '2')
    expect(text()).toBe(second)
    press(e, ' iPhone')
    press(e, ['Escape'])
    press(e, ' ')
    expect(text()).toBe(`${second} iPhone`)
    press(e, 'ghar')
    press(e, ['ArrowDown', 'ArrowUp', 'Enter'])
    expect(text()).toContain('घर')
  })
  it('leaves words already there, and gives back what was typed on undo', () => {
    const { e, text } = setup('phonetic', 'Shiro')
    press(e, 's ')
    expect(text()).toBe('Shiros')
    const b = setup('phonetic')
    press(b.e, 'ghar')
    press(b.e, ['Tab'])
    expect(b.text()).toBe('घर')
    b.e.commands.undo()
    expect(b.text()).toBe('ghar')
  })
  it('records what it writes as a suggestion when suggesting', () => {
    const { e, text } = setup('phonetic', 'वह', true)
    press(e, ' ghar gaya.')
    expect(text()).toBe('वह{++ घर गया।++}')
  })
})

describe('Hindi keyboards', () => {
  it('InScript writes a letter a key', () => {
    const { e, text } = setup('inscript')
    press(e, 'jec Iju>')
    expect(text()).toBe('राम घरह।')
    press(e, ',')
    press(e, ['"'], { altKey: true })
    expect(text()).toBe('राम घरह।,”')
  })
  it('the typewriter puts the short i and the r where they belong', () => {
    const { e, text } = setup('remington')
    press(e, 'fgUnh /keZ fLFkfr')
    expect(text()).toBe('हिन्दी धर्म स्थिति')
    const g = setup('gail')
    press(g.e, 'vA jkek!')
    expect(g.text()).toContain('आ रा')
  })
  it('writes over the whole text, and with Caps Lock', () => {
    for (const keys of ['remington', 'phonetic'] as const) {
      const { e, text } = setup(keys, 'पुराना पाठ\n\nऔर')
      e.commands.selectAll()
      press(e, keys === 'remington' ? 'fgUnh ' : 'ghar ')
      expect(text()).toBe(keys === 'remington' ? 'हिन्दी' : 'घर')
    }
    const { e, text } = setup('remington')
    press(e, 'fgUnh', { shiftKey: false })
    expect(text()).toBe('हिन्दी')
  })
  it('writes into a suggestion too', () => {
    const { e, text } = setup('remington', 'वह', true)
    press(e, ' fgUnh')
    expect(text()).toBe('वह{++ हिन्दी++}')
  })
})

describe('Kruti Dev pasted', () => {
  const kd = unicodeToKruti('हिंदी में स्थिति')
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  it('is read by its font: a style, a font tag or a Word class, split anywhere', () => {
    const cut = `<span style="font-family:'Kruti Dev 010',serif">${esc(kd.slice(0, 3))}</span><span style="font-family:'Kruti Dev 010'">${esc(kd.slice(3))}</span>`
    const text = (html: string) => cleanPastedHTML(html).replace(/<[^>]+>/g, '')
    expect(text(`<p>One ${cut} two</p>`)).toBe('One हिंदी में स्थिति two')
    expect(text(`<p><font face="Kruti Dev 010">${esc(kd)}</font></p>`)).toBe('हिंदी में स्थिति')
    expect(
      text(
        `<style>p.K{font-family:"Kruti Dev 010";}</style><p class="K">${esc(kd)}</p><p>${esc(kd)}</p>`,
      ),
    ).toBe(`हिंदी में स्थिति${esc(kd)}`)
  })
})
