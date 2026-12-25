// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { createSceneEditor } from '../src/editor'
import {
  dialogueRanges,
  Grammar,
  grammarIssueAt,
  grammarKey,
  ignoreKey,
  inDialogue,
  recheckGrammar,
  refreshGrammar,
  type GrammarChecker,
  type GrammarIssue,
} from '../src/grammar'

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
          replacements: [''],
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
    extensions: [Grammar.configure({ checker, delay: 0, ...o })],
  })
}
const underlined = (e: ReturnType<typeof editor>) =>
  (grammarKey.getState(e.state)?.find() ?? []).map((d) => e.state.doc.textBetween(d.from, d.to))

describe('dialogue', () => {
  it('finds quoted speech, guillemets and dash dialogue', () => {
    const t = 'He said “very well,” and left. ‘Don’t,’ she said. « Oui », dit-il.'
    expect(dialogueRanges(t).map(([a, b]) => t.slice(a, b))).toEqual([
      '“very well,”',
      '‘Don’t,’',
      '« Oui »',
    ])
    expect(dialogueRanges('— Viens, dit-elle.')).toEqual([[0, 18]])
    // Left open: it goes on into the next paragraph.
    expect(dialogueRanges('“And then the')).toEqual([[0, 13]])
    expect(dialogueRanges('A 12" record')).toEqual([])
  })

  it('leaves style alone in dialogue by default, and everything when asked', () => {
    const r: [number, number][] = [[0, 10]]
    const style = { start: 1, end: 4, category: 'style' as const }
    const grammar = { ...style, category: 'grammar' as const }
    expect(inDialogue(style, r, 'grammar')).toBe(true)
    expect(inDialogue(grammar, r, 'grammar')).toBe(false)
    expect(inDialogue(grammar, r, 'none')).toBe(true)
    expect(inDialogue(style, r, 'all')).toBe(false)
  })
})

describe('grammar underlines', () => {
  it('underlines what the checker finds, once per paragraph text', async () => {
    const { checker, seen } = fake()
    const e = editor('It was the the end.\n\nIt was very late.\n\nIt was very late.', checker)
    await vi.waitFor(() => expect(underlined(e)).toEqual([' the', 'very', 'very']))
    // The same text is asked about once.
    expect(seen).toEqual([['It was the the end.', 'It was very late.']])
    const at = e.state.doc.textContent.indexOf('the the') + 6
    const hit = grammarIssueAt(e.state, at)
    expect(hit?.issue.message).toBe('Twice.')
    expect(hit?.text).toBe('It was the the end.')
    e.destroy()
  })

  it('keeps other underlines in a paragraph while it is edited, and checks it again', async () => {
    const { checker, seen } = fake()
    const e = editor('The the very end.', checker)
    await vi.waitFor(() => expect(underlined(e)).toEqual(['very']))
    const end = e.state.doc.content.size - 1
    e.view.dispatch(e.state.tr.insertText(' Yes', end))
    expect(underlined(e)).toEqual(['very'])
    await vi.waitFor(() => expect(seen.length).toBe(2))
    e.destroy()
  })

  it('leaves dialogue as set, and what the writer ignored', async () => {
    const { checker } = fake()
    let mode: 'all' | 'grammar' | 'none' = 'grammar'
    const ignored = new Set<string>()
    const e = editor('“A very the the day,” very much.', checker, {
      dialogue: () => mode,
      keep: (i, text) => !ignored.has(ignoreKey(i, text)),
    })
    await vi.waitFor(() => expect(underlined(e)).toEqual([' the', 'very']))
    mode = 'all'
    refreshGrammar(e.view)
    expect(underlined(e)).toEqual(['very', ' the', 'very'])
    const hit = grammarIssueAt(e.state, 4)!
    ignored.add(ignoreKey(hit.issue, hit.text))
    refreshGrammar(e.view)
    expect(underlined(e)).toEqual([' the', 'very'])
    mode = 'none'
    refreshGrammar(e.view)
    expect(underlined(e)).toEqual(['very'])
    e.destroy()
  })

  it('asks again for everything when told to', async () => {
    const { checker, seen } = fake()
    const e = editor('The the end.', checker)
    await vi.waitFor(() => expect(seen.length).toBe(1))
    recheckGrammar(e.view)
    expect(underlined(e)).toEqual([])
    await vi.waitFor(() => expect(seen).toEqual([['The the end.'], ['The the end.']]))
    e.destroy()
  })
})
