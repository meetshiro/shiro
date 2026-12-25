// @vitest-environment happy-dom
// Work that used to grow with the whole text: the spelling and grammar checks at each pause, Find
// at each key while it holds a query, and a script's layout at each arrow key. Each now looks at
// the paragraphs touched, so its cost is the same in a short scene and in a whole book. The budgets
// are wide for a slow machine, and still well under what one walk of the book costs (measured
// before, for 100,000 words: spelling 50 to 120 ms, grammar 40 to 55, Find 50 to 65, and 12 for an
// arrow key in a hundred script scenes).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSceneEditor } from '../src/editor'
import { Grammar } from '../src/grammar'
import { getSearch, setSearch } from '../src/search'
import { Spellcheck } from '../src/spellcheck'

const para = (i: number) =>
  `Mara walked to the ferry ${i} and the rain came down on the harbour, as it always did in ${i % 10 ? 'spring' : 'sprnig'}. She waited.`

/** The test page's own cost, taken out of the measure (see perf.test.ts). */
function quietObserver(e: ReturnType<typeof createSceneEditor>) {
  const obs = (
    e.view as unknown as { domObserver: { stop(): void; start(): void; observer: unknown } }
  ).domObserver
  obs.stop()
  obs.observer = { observe() {}, disconnect() {}, takeRecords: () => [] }
  obs.start()
}

function book(scenes: number, paras: number, format?: string) {
  return Array.from({ length: scenes }, (_, s) => ({
    id: `s${s}`,
    title: `Scene ${s}`,
    ...(format ? { format } : {}),
    markdown: Array.from({ length: paras }, (_, p) => para(s * paras + p)).join(
      format ? '\n' : '\n\n',
    ),
  }))
}

const median = (times: number[]) => [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)]!
const say = (what: string, ms: number) => process.stderr.write(`${what} ${ms.toFixed(2)} ms\n`)

/** Sizes measured: scenes of 50 paragraphs of 20 words. */
const SIZES = [
  { words: 100_000, scenes: 100 },
  { words: 20_000, scenes: 20 },
]

afterEach(() => {
  vi.useRealTimers()
})

describe('a pause after a key, on a whole book', () => {
  for (const { words, scenes } of SIZES) {
    it(`checks spelling at a pause in ${words} words`, async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      let drawn = 0
      const e = createSceneEditor({
        element: document.createElement('div'),
        markdown: '',
        scenes: book(scenes, 50),
        lang: 'en',
        extensions: [
          Spellcheck.configure({
            checker: {
              check: async (w) => w.filter((x) => x === 'sprnig'),
              suggest: async () => [],
            },
            delay: 400,
            // Asked once for each mark drawn.
            label: () => {
              drawn++
              return 'Misspelled'
            },
          }),
        ],
      })
      quietObserver(e)
      await vi.advanceTimersByTimeAsync(500)
      e.commands.setTextSelection(Math.floor(e.state.doc.content.size / 2))
      const times: number[] = []
      drawn = 0
      for (let i = 0; i < 15; i++) {
        e.view.dispatch(e.state.tr.insertText('x'))
        const t0 = performance.now()
        await vi.advanceTimersByTimeAsync(500)
        times.push(performance.now() - t0)
      }
      say(`spelling pause, ${words} words: median`, median(times))
      // The time is a wide net (other tests run beside this one); the count is the rule. A pause
      // draws the marks of the paragraph typed in, never those of the whole book again.
      expect(median(times)).toBeLessThan(40)
      expect(drawn).toBeLessThan(100)
      // One paragraph in ten has a misspelled word, and each keeps its mark.
      expect(e.view.dom.querySelectorAll('.spell-error').length).toBe(scenes * 5)
      e.destroy()
    }, 120_000)

    it(`checks grammar at a pause in ${words} words`, async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      let drawn = 0
      let sent = 0
      const e = createSceneEditor({
        element: document.createElement('div'),
        markdown: '',
        scenes: book(scenes, 50),
        lang: 'en',
        extensions: [
          Grammar.configure({
            checker: {
              check: async (t: string[]) =>
                t.map((p) => {
                  sent++
                  const i = p.indexOf('sprnig')
                  return i < 0
                    ? []
                    : [
                        {
                          start: i,
                          end: i + 6,
                          rule: 'g/x/y',
                          category: 'grammar' as const,
                          message: 'No.',
                        },
                      ]
                }),
            },
            delay: 600,
            // Asked once for each underline drawn.
            keep: () => {
              drawn++
              return true
            },
          }),
        ],
      })
      quietObserver(e)
      // The first check sends the whole book, a hundred paragraphs at a time.
      for (let i = 0; i < 10; i++) await vi.advanceTimersByTimeAsync(700)
      e.commands.setTextSelection(Math.floor(e.state.doc.content.size / 2))
      const times: number[] = []
      drawn = 0
      sent = 0
      for (let i = 0; i < 15; i++) {
        e.view.dispatch(e.state.tr.insertText('x'))
        const t0 = performance.now()
        await vi.advanceTimersByTimeAsync(700)
        times.push(performance.now() - t0)
      }
      say(`grammar pause, ${words} words: median`, median(times))
      // As for spelling: the counts are the rule. A pause sends the paragraph typed in and draws
      // its underlines, whatever the length of the book.
      expect(median(times)).toBeLessThan(40)
      expect(sent).toBe(15)
      expect(drawn).toBeLessThan(100)
      // Every underline is there, in a book of more paragraphs than answers are remembered for.
      expect(e.view.dom.querySelectorAll('.grammar-issue').length).toBe(scenes * 5)
      e.destroy()
    }, 120_000)

    it(`types while Find holds a query in ${words} words`, () => {
      const e = createSceneEditor({
        element: document.createElement('div'),
        markdown: '',
        scenes: book(scenes, 50),
        lang: 'en',
      })
      quietObserver(e)
      const plain: number[] = []
      e.commands.setTextSelection(Math.floor(e.state.doc.content.size / 2))
      for (let i = 0; i < 20; i++) {
        const t0 = performance.now()
        e.view.dispatch(e.state.tr.insertText('x'))
        plain.push(performance.now() - t0)
      }
      setSearch(e.view, { query: 'sprnig' })
      expect(getSearch(e.state).count).toBe(scenes * 5)
      const first = getSearch(e.state).matches[0]
      const times: number[] = []
      for (let i = 0; i < 20; i++) {
        const t0 = performance.now()
        e.view.dispatch(e.state.tr.insertText('x'))
        times.push(performance.now() - t0)
      }
      say(`key with Find open, ${words} words: median`, median(times))
      say(`  the same key without Find`, median(plain))
      expect(getSearch(e.state).count).toBe(scenes * 5)
      // The time is a wide net (other tests run beside this one); this is the rule. A match in
      // a paragraph the keys did not touch is the one found before, not found again.
      expect(median(times)).toBeLessThan(25)
      expect(getSearch(e.state).matches[0]).toBe(first)
      // A word found everywhere: three times a paragraph, up to the limit of 5,000.
      setSearch(e.view, { query: 'the' })
      const dense: number[] = []
      for (let i = 0; i < 20; i++) {
        const t0 = performance.now()
        e.view.dispatch(e.state.tr.insertText('x'))
        dense.push(performance.now() - t0)
      }
      say(`  with ${getSearch(e.state).count} matches`, median(dense))
      e.commands.setTextSelection(40)
      const top: number[] = []
      for (let i = 0; i < 20; i++) {
        const t0 = performance.now()
        e.view.dispatch(e.state.tr.insertText('x'))
        top.push(performance.now() - t0)
      }
      say(`  with ${getSearch(e.state).count} matches, typing at the top`, median(top))
      expect(median(dense)).toBeLessThan(25)
      expect(median(top)).toBeLessThan(25)
      e.destroy()
    }, 120_000)
  }

  it('moves the caret in a screenplay of a hundred scenes', () => {
    const scene = (s: number) =>
      Array.from(
        { length: 12 },
        (_, i) =>
          `INT. ROOM ${s}-${i} - DAY\n\nMara walks in and waits by the door.\n\nMARA\n(quietly)\nIt was two yesterday.\n\nTHOMAS\nIt is four today.\n`,
      ).join('\n')
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: '',
      scenes: Array.from({ length: 100 }, (_, s) => ({
        id: `s${s}`,
        title: `Scene ${s}`,
        format: 'screenplay',
        markdown: scene(s),
      })),
      lang: 'en',
    })
    quietObserver(e)
    const mid = Math.floor(e.state.doc.content.size / 2)
    e.commands.setTextSelection(mid)
    const within: number[] = []
    for (let i = 0; i < 40; i++) {
      const t0 = performance.now()
      e.commands.setTextSelection(mid + (i % 2))
      within.push(performance.now() - t0)
    }
    // Up and down: each step lands on another line.
    const lines: number[] = []
    e.state.doc.nodesBetween(mid, Math.min(mid + 4000, e.state.doc.content.size), (n, pos) => {
      if (n.isTextblock && pos > mid) lines.push(pos + 1)
    })
    const across: number[] = []
    for (const at of lines.slice(0, 40)) {
      const t0 = performance.now()
      e.commands.setTextSelection(at)
      across.push(performance.now() - t0)
    }
    say(`script, arrow within a line (${e.state.doc.childCount} scenes): median`, median(within))
    say(`script, arrow to another line: median`, median(across))
    // A wide net; that nothing is drawn again for such a move is held in script-caret.test.ts.
    expect(median(within)).toBeLessThan(10)
    expect(median(across)).toBeLessThan(10)
    // Not held to a budget: a key typed in a script still lays out every scene again.
    const typed: number[] = []
    for (let i = 0; i < 20; i++) {
      const t0 = performance.now()
      e.view.dispatch(e.state.tr.insertText('x'))
      typed.push(performance.now() - t0)
    }
    say(`script, a key typed: median`, median(typed))
    e.destroy()
  }, 120_000)
})
