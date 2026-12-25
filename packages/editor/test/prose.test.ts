// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { analyzeProse, type ProseReport } from '@shiro/core'
import { createSceneEditor } from '../src/editor'
import {
  ProseHighlights,
  proseKey,
  proseResult,
  proseSource,
  proseStep,
  setProse,
  proseCurrent,
  type ProseResult,
} from '../src/prose'
import { PROSE_DEFAULTS } from '@shiro/core'

function editor(markdown: string, onReport = (_r: ProseResult | null) => {}) {
  return createSceneEditor({
    element: document.createElement('div'),
    markdown,
    lang: 'en',
    extensions: [ProseHighlights.configure({ onReport, describe: (m) => `rule:${m.rule}` })],
  })
}
const text = (ed: ReturnType<typeof editor>, r: { from: number; to: number }) =>
  ed.state.doc.textBetween(r.from, r.to)
const on = { on: true, lang: 'en' as const, settings: PROSE_DEFAULTS, show: [], focus: null }

afterEach(() => vi.useRealTimers())

describe('prose source', () => {
  it('reads paragraphs as lines, without headings or private notes, mapped to the document', async () => {
    const ed = editor('# Chapter\n\nShe ran%%check%% home.\n\nThe tide rose.')
    const { text: t, at } = proseSource(ed.state.doc)
    expect(t).toBe('She ran home.\nThe tide rose.')
    const home = t.indexOf('home')
    expect(ed.state.doc.textBetween(at[home]!, at[home + 3]! + 1)).toBe('home')
  })
})

describe('prose highlights', () => {
  it('runs when turned on, highlights the checks shown, and reports', async () => {
    vi.useFakeTimers()
    const reports: (ProseResult | null)[] = []
    const ed = editor('She walked %%a note%%slowly. The letter was written by Tom.', (r) =>
      reports.push(r),
    )
    setProse(ed.view, { ...on, show: ['adverb'] })
    await vi.runAllTimersAsync()
    const r = proseResult(ed.state)!
    expect(reports.at(-1)).toBe(r)
    expect(r.marks.filter((m) => m.rule === 'adverb').map((m) => text(ed, m))).toEqual(['slowly'])
    expect(r.marks.filter((m) => m.rule === 'passive').map((m) => text(ed, m))).toEqual([
      'was written',
    ])
    const marked = [...ed.view.dom.querySelectorAll('.prose-mark')]
    expect(marked.map((e) => [e.textContent, e.getAttribute('title')])).toEqual([
      ['slowly', 'rule:adverb'],
    ])
    setProse(ed.view, { on: false })
    expect(ed.view.dom.querySelector('.prose-mark')).toBeNull()
    expect(reports.at(-1)).toBeNull()
    ed.destroy()
  })

  it('keeps highlights on the words while typing, and runs again once typing stops', async () => {
    vi.useFakeTimers()
    const ed = editor('She walked slowly.')
    setProse(ed.view, { ...on, show: ['adverb'] })
    await vi.runAllTimersAsync()
    ed.commands.insertContentAt(1, 'Then ')
    const r = proseResult(ed.state)!
    expect(text(ed, r.marks[0]!)).toBe('slowly')
    ed.commands.insertContentAt(ed.state.doc.content.size - 1, ' She smiled sadly')
    await vi.runAllTimersAsync()
    expect(proseResult(ed.state)!.marks.map((m) => text(ed, m))).toEqual(['slowly', 'sadly'])
    ed.destroy()
  })

  it('follows a long run of typing without a report, and still finds each word', async () => {
    vi.useFakeTimers()
    const ed = editor('She walked slowly.\n\nHe spoke sadly.')
    setProse(ed.view, { ...on, show: ['adverb'] })
    await vi.runAllTimersAsync()
    // 150 keys with no pause: the ranges are moved in batches, never on each key.
    for (let i = 0; i < 150; i++) ed.view.dispatch(ed.state.tr.insertText('x', 1))
    expect(proseResult(ed.state)!.marks.map((m) => text(ed, m))).toEqual(['slowly', 'sadly'])
    expect(proseStep(ed.view, 'adverb', 1)!.mark).toMatchObject({ rule: 'adverb' })
    expect(text(ed, proseCurrent(ed.state)!)).toBe('slowly')
    expect([...ed.view.dom.querySelectorAll('.prose-adverb')].map((e) => e.textContent)).toEqual([
      'slowly',
      'sadly',
    ])
    ed.destroy()
  })

  it('keeps the highlights that stand when a report comes again', async () => {
    vi.useFakeTimers()
    const ed = editor('She walked slowly.\n\nHe spoke sadly.')
    setProse(ed.view, { ...on, show: ['adverb'] })
    await vi.runAllTimersAsync()
    const drawn = () => proseKey.getState(ed.state)!.decos.find()
    // The set keeps one child set per paragraph (ProseMirror's own layout): a paragraph whose
    // child is the same object is one the editor has nothing to compare or draw for.
    const child = (i: number) =>
      (proseKey.getState(ed.state)!.decos as unknown as { children: unknown[] }).children[i * 3 + 2]
    const first = child(0)
    const second = child(1)
    // Typing in the second paragraph, then the report again: the first is left as it was.
    ed.commands.insertContentAt(ed.state.doc.content.size - 1, ' She smiled quietly')
    await vi.runAllTimersAsync()
    expect(drawn().map((d) => text(ed, d))).toEqual(['slowly', 'sadly', 'quietly'])
    expect(child(0)).toBe(first)
    expect(child(1)).not.toBe(second)
    // A finding that went away takes its highlight with it.
    const at = drawn()[1]!
    ed.view.dispatch(ed.state.tr.insertText('gone', at.from, at.to))
    await vi.runAllTimersAsync()
    expect(drawn().map((d) => text(ed, d))).toEqual(['slowly', 'quietly'])
    expect(child(0)).toBe(first)
    ed.destroy()
  })

  it('fades all but dialogue, or all but one check', async () => {
    vi.useFakeTimers()
    const ed = editor('“Come quickly,” she said. He walked slowly.')
    setProse(ed.view, { ...on, focus: 'dialogue' })
    await vi.runAllTimersAsync()
    expect(ed.view.dom.classList.contains('prose-focus')).toBe(true)
    expect([...ed.view.dom.querySelectorAll('.prose-keep')].map((e) => e.textContent)).toEqual([
      '“Come quickly,”',
    ])
    setProse(ed.view, { focus: 'adverb' })
    expect([...ed.view.dom.querySelectorAll('.prose-keep')].map((e) => e.textContent)).toEqual([
      'quickly',
      'slowly',
    ])
    setProse(ed.view, { focus: 'narration' })
    expect(ed.view.dom.classList.contains('prose-focus')).toBe(false)
    expect(ed.view.dom.querySelector('.prose-fade')?.textContent).toBe('“Come quickly,”')
    ed.destroy()
  })

  it('steps through one check’s findings, and goes round at the end', async () => {
    vi.useFakeTimers()
    const ed = editor('He ran quickly. She ran slowly. They ran sadly.')
    setProse(ed.view, { ...on, show: ['adverb'] })
    await vi.runAllTimersAsync()
    const words = [1, 1, 1, 1].map(() => {
      const s = proseStep(ed.view, 'adverb', 1)!
      return `${text(ed, s.mark)} ${s.index + 1}/${s.total}`
    })
    expect(words).toEqual(['quickly 1/3', 'slowly 2/3', 'sadly 3/3', 'quickly 1/3'])
    expect(text(ed, proseStep(ed.view, 'adverb', -1)!.mark)).toBe('sadly')
    expect(ed.view.dom.querySelector('.prose-current')?.textContent).toBe('sadly')
    expect(proseStep(ed.view, 'cliche', 1)).toBeNull()
    ed.destroy()
  })

  it('drops an answer that comes after the text changed, and takes the next one', async () => {
    const answers: ((r: ProseReport) => void)[] = []
    const texts: string[] = []
    const ed = createSceneEditor({
      element: document.createElement('div'),
      markdown: 'She walked slowly.',
      lang: 'en',
      extensions: [
        ProseHighlights.configure({
          analyze: (text) => {
            texts.push(text)
            return new Promise((resolve) => answers.push(resolve))
          },
        }),
      ],
    })
    vi.useFakeTimers()
    setProse(ed.view, { ...on, show: ['adverb'] })
    await vi.runAllTimersAsync()
    ed.commands.insertContentAt(1, 'Then ')
    answers[0]!(analyzeProse(texts[0]!, { lang: 'en' }))
    await vi.runAllTimersAsync()
    expect(proseResult(ed.state)).toBeNull()
    answers[1]!(analyzeProse(texts[1]!, { lang: 'en' }))
    await vi.runAllTimersAsync()
    expect(proseResult(ed.state)!.marks.map((m) => text(ed, m))).toEqual(['slowly'])
    ed.destroy()
  })

  it('remembers the finding clicked, for Ignore here', async () => {
    vi.useFakeTimers()
    const ed = editor('He ran quickly. She ran slowly.')
    setProse(ed.view, { ...on, show: ['adverb'] })
    await vi.runAllTimersAsync()
    proseStep(ed.view, 'adverb', 1)
    expect(proseCurrent(ed.state)?.text).toBe('quickly')
    ed.destroy()
  })
})
