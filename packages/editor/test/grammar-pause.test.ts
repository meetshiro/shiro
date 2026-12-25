// @vitest-environment happy-dom
// What the writer sees of the grammar check at each pause. The check reads only the paragraphs
// touched since the last one; these tests hold what must not change with that.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSceneEditor } from '../src/editor'
import {
  Grammar,
  grammarIssueAt,
  grammarKey,
  ignoreKey,
  recheckGrammar,
  refreshGrammar,
  type GrammarChecker,
  type GrammarIssue,
} from '../src/grammar'

const DELAY = 600

/** A checker that flags every "the the" (grammar) and every "very" (style). */
function fake() {
  const seen: string[][] = []
  const checker: GrammarChecker = {
    async check(paragraphs) {
      seen.push(paragraphs)
      return paragraphs.map((p) => [
        ...[...p.matchAll(/the the/g)].map((m): GrammarIssue => ({
          start: m.index + 3,
          end: m.index + 7,
          rule: 'g/grammar/repeated-word',
          category: 'grammar',
          message: 'Twice.',
        })),
        ...[...p.matchAll(/very/g)].map((m): GrammarIssue => ({
          start: m.index,
          end: m.index + 4,
          rule: 'g/grammar/intensifiers',
          category: 'style',
          message: 'Very.',
        })),
      ])
    },
  }
  return { checker, seen }
}

function editor(
  markdown: string,
  checker: GrammarChecker,
  o: Partial<Parameters<typeof Grammar.configure>[0]> = {},
) {
  return createSceneEditor({
    element: document.createElement('div'),
    markdown,
    lang: 'en',
    extensions: [Grammar.configure({ checker, delay: DELAY, ...o })],
  })
}
type Ed = ReturnType<typeof editor>

const underlined = (e: Ed) =>
  (grammarKey.getState(e.state)?.find() ?? []).map((d) => e.state.doc.textBetween(d.from, d.to))
const pause = () => vi.advanceTimersByTimeAsync(DELAY + 1)
const type = (e: Ed, text: string) => {
  for (const c of text) e.view.dispatch(e.state.tr.insertText(c))
}
/** Puts the caret at the end of the paragraph that holds `needle`. */
const caretAfter = (e: Ed, needle: string) => {
  let at = -1
  e.state.doc.descendants((n, pos) => {
    if (at < 0 && n.isTextblock && n.textContent.includes(needle)) at = pos + n.nodeSize - 1
  })
  e.commands.setTextSelection(at)
}
/** The underlines a fresh editor draws on the same text, once its first check is done. */
async function fresh(e: Ed) {
  const other = editor('', fake().checker)
  other.commands.setContent(e.getJSON())
  await pause()
  const out = underlined(other)
  other.destroy()
  return out
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('grammar at a pause', () => {
  it('checks the whole text once when the editor opens, then only what was typed in', async () => {
    const { checker, seen } = fake()
    const e = editor('It was the the end.\n\nA very late hour.\n\n- one very long\n- two', checker)
    expect(underlined(e)).toEqual([])
    await pause()
    expect(underlined(e)).toEqual([' the', 'very', 'very'])
    expect(seen).toEqual([['It was the the end.', 'A very late hour.', 'one very long', 'two']])
    caretAfter(e, 'late')
    type(e, ' So very late.')
    // The paragraph being edited keeps its underline, and the others theirs.
    expect(underlined(e)).toEqual([' the', 'very', 'very'])
    await pause()
    expect(underlined(e)).toEqual([' the', 'very', 'very', 'very'])
    expect(seen.at(-1)).toEqual(['A very late hour. So very late.'])
    e.destroy()
  })

  it('draws what a fresh editor would after edits of every kind', async () => {
    const { checker } = fake()
    const e = editor(
      'It was the the end.\n\nA very late hour.\n\nNothing here.\n\n- one very long\n- two',
      checker,
    )
    await pause()
    caretAfter(e, 'late')
    type(e, ' The the')
    e.commands.splitBlock()
    type(e, 'Then very little')
    await pause()
    expect(underlined(e)).toEqual(await fresh(e))
    caretAfter(e, 'Then')
    e.commands.setTextSelection(e.state.selection.from - 'Then very little'.length)
    e.commands.joinBackward()
    await pause()
    expect(underlined(e)).toEqual(await fresh(e))
    let first = { from: 0, to: 0 }
    e.state.doc.descendants((n, p) => {
      if (!first.to && n.isTextblock) first = { from: p, to: p + n.nodeSize }
    })
    e.view.dispatch(e.state.tr.delete(first.from, first.to))
    await pause()
    expect(underlined(e)).toEqual(await fresh(e))
    e.commands.undo()
    await pause()
    expect(underlined(e)).toEqual(await fresh(e))
    expect(underlined(e)).toContain(' the')
    e.destroy()
  })

  it('draws again everywhere when the writer ignores an issue or changes a setting', async () => {
    const { checker } = fake()
    let mode: 'all' | 'grammar' | 'none' = 'grammar'
    const ignored = new Set<string>()
    const e = editor(
      'A very late hour.\n\n“So very late,” she said.\n\nVery much the the end.',
      checker,
      {
        dialogue: () => mode,
        keep: (i, text) => !ignored.has(ignoreKey(i, text)),
      },
    )
    await pause()
    expect(underlined(e)).toEqual(['very', ' the'])
    // Typing in one paragraph, a pause, then settings that touch the others.
    caretAfter(e, 'hour')
    type(e, ' Yes.')
    await pause()
    mode = 'all'
    refreshGrammar(e.view)
    expect(underlined(e)).toEqual(['very', 'very', ' the'])
    const hit = grammarIssueAt(e.state, e.state.doc.content.size - 6)!
    ignored.add(ignoreKey(hit.issue, hit.text))
    refreshGrammar(e.view)
    expect(underlined(e)).toEqual(['very', 'very'])
    await pause()
    expect(underlined(e)).toEqual(['very', 'very'])
    e.destroy()
  })

  it('asks again for everything when told to', async () => {
    const { checker, seen } = fake()
    const e = editor('The the end.\n\nA very late hour.', checker)
    await pause()
    caretAfter(e, 'hour')
    type(e, ' Yes.')
    await pause()
    recheckGrammar(e.view)
    expect(underlined(e)).toEqual([])
    await pause()
    expect(seen.at(-1)).toEqual(['The the end.', 'A very late hour. Yes.'])
    expect(underlined(e)).toEqual(['very'])
    e.destroy()
  })

  it('checks a text put in from outside, and a long paste', async () => {
    const { checker } = fake()
    const e = editor('A very late hour.', checker)
    await pause()
    e.commands.setContent('<p>All the the new.</p><p>Not very.</p><p>Fine.</p>')
    await pause()
    expect(underlined(e)).toEqual([' the', 'very'])
    const tr = e.state.tr
    const p = e.state.schema.nodes.paragraph!
    for (let i = 0; i < 200; i++)
      tr.insert(tr.doc.content.size, p.create(null, e.state.schema.text(`Line ${i} is very long.`)))
    e.view.dispatch(tr)
    await pause()
    await pause()
    expect(underlined(e).length).toBe(202)
    expect(underlined(e)).toEqual(await fresh(e))
    e.destroy()
  })

  it('checks the whole text at the next pause when the checker was not ready', async () => {
    const { checker } = fake()
    let ready = false
    const late: GrammarChecker = {
      check: (p) => (ready ? checker.check(p) : Promise.reject(new Error('loading'))),
    }
    const e = editor('A very late hour.\n\nIt was the the end.\n\nEnd.', late)
    await pause()
    expect(underlined(e)).toEqual([])
    ready = true
    caretAfter(e, 'End')
    type(e, ' Now')
    await pause()
    expect(underlined(e)).toEqual(['very', ' the'])
    e.destroy()
  })

  it('keeps the underlines as they are while an input method composes', async () => {
    const { checker } = fake()
    const e = editor('A very late hour.\n\nSecond.', checker)
    await pause()
    caretAfter(e, 'hour')
    e.view.dispatch(e.state.tr.insertText('e').setMeta('composition', 1))
    expect(underlined(e)).toEqual(['very'])
    await pause()
    expect(underlined(e)).toEqual(['very'])
    e.destroy()
  })

  it('sends nothing to the view while an input method composes, then checks', async () => {
    const { checker } = fake()
    const e = editor('A very late hour.\n\nSecond.', checker)
    await pause()
    caretAfter(e, 'Second')
    const input = (e.view as unknown as { input: { composing: boolean } }).input
    input.composing = true
    for (const c of ' very ') e.view.dispatch(e.state.tr.insertText(c).setMeta('composition', 1))
    const during = e.state
    await pause()
    await pause()
    expect(e.state).toBe(during)
    expect(underlined(e)).toEqual(['very'])
    input.composing = false
    await pause()
    expect(underlined(e)).toEqual(['very', 'very'])
    e.destroy()
  })

  it('asks again for everything even when an earlier check comes back after the request', async () => {
    const { checker } = fake()
    let release = () => {}
    let slow = false
    let strict = false
    const late: GrammarChecker = {
      check: async (p) => {
        if (slow) await new Promise<void>((done) => (release = done))
        const found = await checker.check(p)
        return strict ? found : found.map((f) => f.filter((i) => i.category === 'grammar'))
      },
    }
    const e = editor('A very late hour.\n\nIt was the the end.', late)
    await pause()
    expect(underlined(e)).toEqual([' the'])
    slow = true
    caretAfter(e, 'end')
    type(e, ' Yes.')
    await pause()
    // Another checker is chosen while the first answer is on its way.
    slow = false
    strict = true
    recheckGrammar(e.view)
    release()
    await pause()
    expect(underlined(e)).toEqual(['very', ' the'])
    e.destroy()
  })

  it('underlines a book of more paragraphs than it remembers, and asks about each once', async () => {
    const { checker, seen } = fake()
    let style = true
    const e = editor(
      Array.from({ length: 4100 }, (_, i) => `Line ${i} is very long.`).join('\n\n'),
      checker,
      { keep: (i) => style || i.category !== 'style' },
    )
    for (let i = 0; i < 6; i++) await pause()
    expect(underlined(e).length).toBe(4100)
    const first = seen.length
    // A pause after typing asks about the paragraph typed in, not about those forgotten.
    caretAfter(e, 'Line 4000 ')
    type(e, ' So very.')
    await pause()
    expect(seen.length).toBe(first + 1)
    expect(seen.at(-1)).toEqual(['Line 4000 is very long. So very.'])
    expect(underlined(e).length).toBe(4101)
    // A rule turned off, then on again: the forgotten paragraphs are asked about once more.
    style = false
    refreshGrammar(e.view)
    expect(underlined(e).length).toBe(0)
    for (let i = 0; i < 6; i++) await pause()
    style = true
    refreshGrammar(e.view)
    for (let i = 0; i < 6; i++) await pause()
    expect(underlined(e).length).toBe(4101)
    e.destroy()
  }, 60_000)
})
