// @vitest-environment happy-dom
// Typing latency on a whole book in one view: each keystroke must stay cheap however long the
// book is, so plugins that draw over the text must update only what changed.
import { describe, expect, it } from 'vitest'
import { ShiroAi, setAiProposals } from '../src/ai'
import { ShiroComments, setComments } from '../src/comments'
import { createSceneEditor } from '../src/editor'
import { CurrentBlock } from '../src/extensions'
import { Grammar } from '../src/grammar'
import { References } from '../src/references'
import { Spellcheck } from '../src/spellcheck'

const para = (i: number) =>
  `Mara walked to the ferry ${i} and the rain came down on the harbour, as it always did in spring. She waited.`

/**
 * The test page's own cost, taken out of the measure. happy-dom's MutationObserver walks every
 * node under the editor each time it is started or stopped, and ProseMirror does both around
 * every update: nine tenths of a key's time here, which a browser does not spend (there, starting
 * to observe costs nothing). These tests dispatch their changes, so nothing reads the page back.
 * With it in, the budget had to be so wide that a tenfold slowdown in a plugin still passed.
 */
function quietObserver(e: ReturnType<typeof createSceneEditor>) {
  const obs = (
    e.view as unknown as { domObserver: { stop(): void; start(): void; observer: unknown } }
  ).domObserver
  obs.stop()
  obs.observer = { observe() {}, disconnect() {}, takeRecords: () => [] }
  obs.start()
}

function book(scenes: number, paras: number) {
  return Array.from({ length: scenes }, (_, s) => ({
    id: `s${s}`,
    title: `Scene ${s}`,
    markdown: Array.from({ length: paras }, (_, p) => para(s * paras + p)).join('\n\n'),
  }))
}

describe('typing on a whole book', () => {
  it('keeps a keystroke within budget in a 100,000-word continuous view', async () => {
    let described = 0
    let cited = 0
    const scenes = book(100, 50) // 100 scenes × 50 paragraphs × 20 words
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: '',
      scenes,
      lang: 'en',
      extensions: [
        CurrentBlock,
        ShiroAi,
        ShiroComments,
        Spellcheck.configure({
          checker: { check: async () => [], suggest: async () => [] },
          delay: 60_000,
        }),
        Grammar.configure({
          checker: { check: async (t: string[]) => t.map(() => []) },
          delay: 60_000,
        }),
        // As the app sets it up: the citations are always asked for (a novel has none), and
        // the tooltip of a name is counted, since the app translates one for each call.
        References.configure({
          mentions: (text) => {
            const i = text.indexOf('Mara')
            return i < 0 ? [] : [{ from: i, to: i + 4, id: 'mara' }]
          },
          describe: () => {
            described++
            return 'Mara'
          },
          citations: (blocks) => {
            cited += blocks.length
            return []
          },
          onOpen: () => {},
        }),
      ],
    })
    quietObserver(e)
    setComments(e.view, [{ id: 'c', quote: 'She waited.', from: 120, to: 131 }], null)
    setAiProposals(e.view, [
      { id: 'p', old: 'the rain came down', new: 'rain fell', from: 30, to: 48 },
    ])
    const mid = Math.floor(e.state.doc.content.size / 2)
    e.commands.setTextSelection(mid)
    described = 0
    cited = 0
    const times: number[] = []
    for (let i = 0; i < 40; i++) {
      const t0 = performance.now()
      e.view.dispatch(e.state.tr.insertText('x'))
      times.push(performance.now() - t0)
    }
    times.sort((a, b) => a - b)
    const median = times[Math.floor(times.length / 2)]!
    process.stderr.write(`typing median ${median.toFixed(1)} ms\n`)
    // About a millisecond here. Generous for a slow CI machine, and still under what one walk
    // of the whole book per key by a few plugins adds up to.
    expect(median).toBeLessThan(8)
    // A key looks again at the paragraph it is in, never at the 5,000 others.
    expect(described).toBeLessThanOrEqual(40)
    expect(cited).toBe(0)
    e.destroy()
  }, 120_000)
})

describe('pasting a whole book', () => {
  it('pastes 8,000 paragraphs of Markdown in seconds, keeping every word', () => {
    const md = Array.from(
      { length: 8000 },
      (_, i) => `${para(i)} Anna was *smiling* and **certain**.`,
    ).join('\n\n')
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: '',
      lang: 'en',
    })
    const t0 = performance.now()
    ;(e.view as unknown as { pasteText(text: string): boolean }).pasteText(md)
    const ms = performance.now() - t0
    process.stderr.write(`book paste ${ms.toFixed(0)} ms\n`)
    // Each pasted run once took its own step over the whole document: minutes, then out of memory.
    expect(ms).toBeLessThan(8000)
    const words = (s: string) => s.split(/\s+/).filter(Boolean).length
    expect(words(e.state.doc.textBetween(0, e.state.doc.content.size, ' '))).toBe(
      words(md.replace(/[*]/g, '')),
    )
    e.destroy()
  }, 120_000)
})
