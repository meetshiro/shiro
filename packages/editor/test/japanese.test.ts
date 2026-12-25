// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { proseDefaults } from '@shiro/core'
import type { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import {
  createSceneEditor,
  docToMarkdown,
  editorMarkdown,
  isVertical,
  markdownToDoc,
  plainWithNotes,
  readingsFor,
  rubyTarget,
  sentenceAround,
  setVertical,
  typeText,
} from '../src'
import { ProseHighlights, proseFix, proseResult, setProse } from '../src/prose'

let ed: Editor | null = null
const open = (markdown: string, lang: 'ja' | 'en' = 'ja') => {
  const element = document.createElement('div')
  document.body.append(element)
  return (ed = createSceneEditor({ element, markdown, lang } as never))
}
afterEach(() => {
  ed?.destroy()
  ed = null
})
const trip = (md: string) => docToMarkdown(markdownToDoc(md)).replace(/\n+$/, '')
/** Types as a keyboard does, through the input rules. */
const type = (e: Editor, text: string) => {
  for (const ch of text) {
    const { from, to } = e.state.selection
    const did = e.view.someProp('handleTextInput', (f) =>
      f(e.view, from, to, ch, () => e.state.tr.insertText(ch, from, to)),
    )
    if (!did) e.view.dispatch(e.state.tr.insertText(ch, from, to))
  }
}
const enter = (e: Editor) =>
  e.view.someProp('handleKeyDown', (f) => f(e.view, new KeyboardEvent('keydown', { key: 'Enter' })))
const caret = (e: Editor, pos: number, to = pos) =>
  e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, pos, to)))

describe('readings and dots in Markdown', () => {
  it.each([
    '｜漢字《かんじ》を読む。',
    '《《ここ》》が大事だ。',
    '彼は**｜蒼井《あおい》**と名乗った。',
    '｜東《とう》｜京《きょう》へ行く。',
    '｜一《ひと》｜一《ひと》つ。',
    '《《｜運命《さだめ》の人》》だった。',
    'これは**「重要」**です。',
    '　一行目。',
  ])('keeps %s', (md) => {
    expect(trip(md)).toBe(md)
    expect(trip(trip(md))).toBe(md)
  })

  it('reads the short form and writes the full one', () => {
    expect(trip('漢字《かんじ》を読む。')).toBe('｜漢字《かんじ》を読む。')
    expect(trip('Read |Shiro《しろ》 now.')).toBe('Read ｜Shiro《しろ》 now.')
  })

  it('holds the words alone as text', () => {
    const doc = markdownToDoc('｜漢字《かんじ》と《《点》》')
    expect(doc.content?.[0]?.content).toMatchObject([
      { text: '漢字', marks: [{ type: 'ruby', attrs: { rt: 'かんじ' } }] },
      { text: 'と' },
      { text: '点', marks: [{ type: 'dots' }] },
    ])
  })

  it('leaves titles in 《》 and code alone', () => {
    expect(trip('新聞《朝日》を読む。')).toBe('新聞《朝日》を読む。')
    expect(trip('`｜漢字《かんじ》`')).toBe('`｜漢字《かんじ》`')
  })

  it('joins a broken line without a space', () => {
    expect(trip('長い文を\n折り返す。')).toBe('長い文を折り返す。')
    expect(trip('two\nlines')).toBe('two lines')
  })

  it('keeps one reading when part of its words is bold', () => {
    const e = open('｜漢字《かんじ》です。')
    caret(e, 1, 2)
    e.commands.toggleBold()
    const once = editorMarkdown(e).trim()
    expect(trip(once)).toBe(once)
    expect(once).toContain('《かんじ》')
    expect(once.match(/《/g)).toHaveLength(1)
  })
})

describe('typing', () => {
  it('turns the notation into a reading as it closes', () => {
    const e = open('')
    type(e, '｜漢字《かんじ》を')
    expect(e.state.doc.textContent).toBe('漢字を')
    expect(editorMarkdown(e).trim()).toBe('｜漢字《かんじ》を')
  })

  it('takes the kanji before it, but not for a title', () => {
    const e = open('')
    type(e, 'その漢字《かんじ》')
    expect(editorMarkdown(e).trim()).toBe('その｜漢字《かんじ》')
    e.commands.clearContent()
    type(e, '新聞《朝日》')
    expect(e.state.doc.textContent).toBe('新聞《朝日》')
  })

  it('turns 《《 》》 into dots', () => {
    const e = open('')
    type(e, '《《ここ》》だ')
    expect(e.state.doc.textContent).toBe('ここだ')
    expect(editorMarkdown(e).trim()).toBe('《《ここ》》だ')
  })

  it('doubles ellipses and dashes', () => {
    expect(typeText('そう...', 'ja')).toBe('そう……')
    expect(typeText('そう・・・', 'ja')).toBe('そう……')
    expect(typeText('彼は--', 'ja')).toBe('彼は――')
    expect(typeText('a--b', 'ja')).toBe('a–b')
  })
})

describe('the reading command', () => {
  it('finds the kanji beside the caret, and the words of a reading', () => {
    const e = open('その漢字を｜読《よ》む。')
    caret(e, 4)
    expect(rubyTarget(e.state)).toMatchObject({ text: '漢字', reading: '' })
    e.commands.setRuby('かんじ')
    expect(editorMarkdown(e).trim()).toBe('その｜漢字《かんじ》を｜読《よ》む。')
    caret(e, 4)
    expect(rubyTarget(e.state)).toMatchObject({ text: '漢字', reading: 'かんじ' })
    expect(readingsFor(e.state.doc, '漢字')).toEqual(['かんじ'])
    e.commands.unsetRuby()
    expect(editorMarkdown(e).trim()).toBe('その漢字を｜読《よ》む。')
  })

  it('keeps two neighbours with one reading apart', () => {
    const e = open('一一つ')
    caret(e, 1, 2)
    e.commands.setRuby('ひと')
    caret(e, 2, 3)
    e.commands.setRuby('ひと')
    expect(editorMarkdown(e).trim()).toBe('｜一《ひと》｜一《ひと》つ')
  })
})

describe('the indent', () => {
  it('follows Return, goes for speech, and stays on a blank line', () => {
    const e = open('　朝だ。')
    caret(e, e.state.doc.content.size - 1)
    enter(e)
    type(e, '「おはよう」')
    enter(e)
    enter(e)
    type(e, '雨だった。')
    expect(editorMarkdown(e).replace(/\n+$/, '')).toBe(
      '　朝だ。\n\n「おはよう」\n\n　\n\n　雨だった。',
    )
  })

  it('is written once when the writer types it too', () => {
    const e = open('　朝だ。')
    caret(e, e.state.doc.content.size - 1)
    enter(e)
    type(e, '　雨だ。')
    expect(editorMarkdown(e).trim()).toBe('朝だ。\n\n　雨だ。')
    // A second one, asked for again, stays.
    enter(e)
    type(e, '　　二字下げ')
    expect(e.state.doc.lastChild?.textContent).toBe('　　二字下げ')
  })

  it('stays out of a text that is not indented', () => {
    const e = open('朝だ。')
    caret(e, e.state.doc.content.size - 1)
    enter(e)
    type(e, '雨だ。')
    expect(editorMarkdown(e).trim()).toBe('朝だ。\n\n雨だ。')
  })
})

describe('fixing what the notation check found', () => {
  it('writes one fix or all of them, and undoes them', async () => {
    vi.useFakeTimers()
    const e = (ed = createSceneEditor({
      element: document.createElement('div'),
      markdown: '「行く。」と言った…。\n\n「帰る。」',
      lang: 'ja',
      extensions: [ProseHighlights],
    }))
    const text = () => editorMarkdown(e).trim()
    setProse(e.view, {
      on: true,
      lang: 'ja',
      settings: proseDefaults({ language: 'ja' }),
      show: [],
      focus: null,
    })
    await vi.runAllTimersAsync()
    const was = text()
    const first = proseResult(e.state)!.marks.find(
      (m) => m.rule === 'notation' && m.key === 'closing',
    )!
    expect(proseFix(e.view, 'notation', first)).toBe(1)
    expect(text()).toContain('「行く」')
    expect(text()).toContain('「帰る。」')
    expect(proseFix(e.view, 'notation')).toBeGreaterThan(0)
    expect(text()).toContain('「帰る」')
    expect(text()).toContain('……')
    while (text() !== was && e.commands.undo());
    expect(text()).toBe(was)
    vi.useRealTimers()
  })
})

describe('the rest', () => {
  it('finds Japanese sentences', () => {
    const t = '朝だ。「行く。帰る。」と言った。夜だ。'
    expect(t.slice(...Object.values(sentenceAround(t, 1)))).toBe('朝だ。')
    expect(t.slice(...Object.values(sentenceAround(t, t.length - 1)))).toBe('夜だ。')
  })

  it('copies paragraphs as lines', () => {
    const e = open('　一。\n\n　\n\n　二。')
    e.commands.selectAll()
    expect(plainWithNotes(e.state.selection.content(), 'ja')).toBe('　一。\n\n　二。')
  })

  it('turns figures of two upright in vertical lines only', () => {
    const e = open('12月3日、2024年。')
    expect(e.view.dom.querySelector('.tcy')).toBeNull()
    setVertical(e.view, true)
    expect(isVertical(e.state)).toBe(true)
    expect([...e.view.dom.querySelectorAll('.tcy')].map((x) => x.textContent)).toContain('12')
    expect(e.view.dom.classList.contains('vertical')).toBe(true)
  })
})
