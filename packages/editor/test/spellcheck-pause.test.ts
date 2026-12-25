// @vitest-environment happy-dom
// What the writer sees of the spelling check while typing and at each pause. The check reads only
// the paragraphs touched since the last one; these tests hold what must not change with that.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSceneEditor } from '../src/editor'
import {
  acceptWord,
  recheckSpelling,
  Spellcheck,
  spellcheckKey,
  type SpellChecker,
} from '../src/spellcheck'

const DELAY = 400

/** A checker that knows which words are wrong, and keeps what it was asked. */
function fake(wrong: string[]) {
  const bad = new Set(wrong)
  const asked: string[][] = []
  const checker: SpellChecker = {
    async check(words) {
      asked.push(words)
      return words.filter((w) => bad.has(w))
    },
    suggest: async () => [],
  }
  return { checker, asked, bad }
}

function editor(
  markdown: string,
  checker: SpellChecker | null,
  o: Partial<Parameters<typeof Spellcheck.configure>[0]> = {},
) {
  return createSceneEditor({
    element: document.createElement('div'),
    markdown,
    lang: 'en',
    extensions: [Spellcheck.configure({ checker, delay: DELAY, ...o })],
  })
}
type Ed = ReturnType<typeof editor>

const marked = (e: Ed) =>
  (spellcheckKey.getState(e.state)?.find() ?? []).map((d) => e.state.doc.textBetween(d.from, d.to))
const pause = () => vi.advanceTimersByTimeAsync(DELAY + 1)
/** Types at the caret, a key at a time. */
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
/** The marks a fresh editor draws on the same text, once its first check is done. */
async function fresh(e: Ed, checker: SpellChecker) {
  const other = createSceneEditor({
    element: document.createElement('div'),
    markdown: '',
    lang: 'en',
    extensions: [Spellcheck.configure({ checker, delay: DELAY })],
  })
  other.commands.setContent(e.getJSON())
  await pause()
  const out = marked(other)
  other.destroy()
  return out
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('spelling while typing', () => {
  it('does not mark the word being typed until the pause', async () => {
    const { checker } = fake(['wrold', 'teh'])
    const e = editor('Hello there.', checker)
    await pause()
    expect(marked(e)).toEqual([])
    caretAfter(e, 'Hello')
    type(e, ' wrold')
    expect(marked(e)).toEqual([])
    await vi.advanceTimersByTimeAsync(DELAY - 10)
    expect(marked(e)).toEqual([])
    await vi.advanceTimersByTimeAsync(20)
    expect(marked(e)).toEqual(['wrold'])
    e.destroy()
  })

  it('does not mark a word already known as wrong while the caret is at its end', async () => {
    const { checker } = fake(['wrold'])
    const e = editor('A wrold apart.\n\nSecond.', checker)
    await pause()
    expect(marked(e)).toEqual(['wrold'])
    caretAfter(e, 'Second')
    type(e, ' wrold')
    // Known to be wrong, and still being written: "wrold" may be the start of another word.
    expect(marked(e)).toEqual(['wrold'])
    await pause()
    expect(marked(e)).toEqual(['wrold', 'wrold'])
    e.destroy()
  })

  it('marks a word left behind: at once when it is known, at the pause when it is new', async () => {
    const { checker } = fake(['wrold', 'teh'])
    const e = editor('A wrold apart.\n\nSecond.', checker)
    await pause()
    caretAfter(e, 'Second')
    type(e, ' wrold ')
    expect(marked(e)).toEqual(['wrold', 'wrold'])
    type(e, 'teh now')
    // Never checked yet: nothing says it is wrong before the pause.
    expect(marked(e)).toEqual(['wrold', 'wrold'])
    await pause()
    expect(marked(e)).toEqual(['wrold', 'wrold', 'teh'])
    e.destroy()
  })

  it('keeps the marks of words elsewhere through typing and the pause', async () => {
    const { checker, asked } = fake(['wrold', 'teh', 'sprnig'])
    const e = editor('A wrold apart.\n\nIn teh middle.\n\nLate sprnig rain.', checker)
    await pause()
    expect(marked(e)).toEqual(['wrold', 'teh', 'sprnig'])
    caretAfter(e, 'middle')
    type(e, ' Mara waited')
    expect(marked(e)).toEqual(['wrold', 'teh', 'sprnig'])
    await pause()
    expect(marked(e)).toEqual(['wrold', 'teh', 'sprnig'])
    // Only the new words were asked about.
    expect(asked.at(-1)).toEqual(['Mara', 'waited'])
    e.destroy()
  })

  it('checks the whole text once when the editor opens', async () => {
    const { checker, asked } = fake(['wrold', 'sprnig'])
    const e = editor('A wrold apart.\n\n- one sprnig\n- two\n\n> A wrold again.', checker)
    expect(marked(e)).toEqual([])
    await pause()
    expect(marked(e)).toEqual(['wrold', 'sprnig', 'wrold'])
    expect(asked).toEqual([['wrold', 'apart', 'one', 'sprnig', 'two', 'again']])
    e.destroy()
  })

  it('takes a word accepted out of every place it is marked', async () => {
    const { checker } = fake(['Kael', 'teh'])
    const e = editor('Kael came.\n\nIn teh end Kael left.\n\nKael.', checker)
    await pause()
    expect(marked(e)).toEqual(['Kael', 'teh', 'Kael', 'Kael'])
    acceptWord(e.view, 'Kael')
    expect(marked(e)).toEqual(['teh'])
    // And it stays right: typed again, checked again.
    caretAfter(e, 'came')
    type(e, ' Kael said')
    await pause()
    expect(marked(e)).toEqual(['teh'])
    e.destroy()
  })

  it('checks everything again when told to', async () => {
    const { checker, bad, asked } = fake(['Kael', 'teh'])
    const e = editor('Kael came.\n\nIn teh end.\n\nKael left.', checker)
    await pause()
    expect(marked(e)).toEqual(['Kael', 'teh', 'Kael'])
    // Kael became a name in World: the dictionary knows it now.
    bad.delete('Kael')
    recheckSpelling(e.view)
    await pause()
    expect(marked(e)).toEqual(['teh'])
    expect(asked.at(-1)!.sort()).toEqual(['Kael', 'teh'])
    e.destroy()
  })

  it('leaves another language alone, and reads an invented one from its lexicon', async () => {
    const { checker, asked } = fake(['bonjuor', 'teh', 'sennat', 'zzz'])
    const e = editor(
      'In teh <span lang="fr">bonjuor</span> and <span lang="x-salt">Kael sennat zzz</span>.',
      checker,
      { lexicon: (lang, word) => (lang === 'x-salt' ? word !== 'zzz' : null) },
    )
    await pause()
    expect(marked(e)).toEqual(['teh', 'zzz'])
    expect(asked.flat()).not.toContain('bonjuor')
    expect(asked.flat()).not.toContain('sennat')
    caretAfter(e, 'teh')
    type(e, ' More teh.')
    await pause()
    expect(marked(e)).toEqual(['teh', 'zzz', 'teh'])
    e.destroy()
  })

  it('checks an invented language with no checker at all', async () => {
    const e = editor('Plain wrold <span lang="x-salt">Kael zzz</span>.', null, {
      lexicon: (_lang, word) => word !== 'zzz',
    })
    expect(marked(e)).toEqual(['zzz'])
    caretAfter(e, 'Plain')
    type(e, ' more')
    await pause()
    expect(marked(e)).toEqual(['zzz'])
    e.destroy()
  })

  it('draws what a fresh editor would after edits of every kind', async () => {
    const { checker } = fake(['wrold', 'teh', 'sprnig', 'frist'])
    const e = editor(
      'A wrold apart.\n\nIn teh middle.\n\nLate sprnig rain.\n\n- one teh\n- two',
      checker,
    )
    await pause()
    // Typing, then a paragraph split.
    caretAfter(e, 'middle')
    type(e, ' The frist')
    e.commands.splitBlock()
    type(e, 'Then teh rest')
    await pause()
    expect(marked(e)).toEqual(await fresh(e, checker))
    // Two paragraphs joined, and a word cut in two.
    caretAfter(e, 'Then')
    e.commands.setTextSelection(e.state.selection.from - 'Then teh rest'.length)
    e.commands.joinBackward()
    const at = e.state.doc.textBetween(0, e.state.doc.content.size, '\n\n').indexOf('sprnig')
    expect(at).toBeGreaterThan(0)
    let pos = -1
    e.state.doc.descendants((n, p) => {
      if (n.isText && n.text!.includes('sprnig')) pos = p + n.text!.indexOf('sprnig') + 3
    })
    e.view.dispatch(e.state.tr.insertText(' ', pos))
    await pause()
    expect(marked(e)).toEqual(await fresh(e, checker))
    // A paragraph deleted, and undo.
    let first = { from: 0, to: 0 }
    e.state.doc.descendants((n, p) => {
      if (!first.to && n.isTextblock) first = { from: p, to: p + n.nodeSize }
    })
    e.view.dispatch(e.state.tr.delete(first.from, first.to))
    await pause()
    expect(marked(e)).toEqual(await fresh(e, checker))
    e.commands.undo()
    await pause()
    expect(marked(e)).toEqual(await fresh(e, checker))
    expect(marked(e)).toContain('wrold')
    e.destroy()
  })

  it('checks a text put in from outside, and a long paste', async () => {
    const { checker } = fake(['wrold', 'teh'])
    const e = editor('A wrold apart.', checker)
    await pause()
    e.commands.setContent('<p>All teh new.</p><p>No wrold here.</p><p>Fine.</p>')
    await pause()
    expect(marked(e)).toEqual(['teh', 'wrold'])
    // More paragraphs than the changes kept apart (64): they become one span.
    const tr = e.state.tr
    const p = e.state.schema.nodes.paragraph!
    for (let i = 0; i < 200; i++)
      tr.insert(tr.doc.content.size, p.create(null, e.state.schema.text(`Line ${i} of teh paste.`)))
    e.view.dispatch(tr)
    await pause()
    expect(marked(e).length).toBe(202)
    expect(marked(e)).toEqual(await fresh(e, checker))
    e.destroy()
  })

  it('checks the whole text at the next pause when the checker was not ready', async () => {
    const { checker } = fake(['wrold', 'teh'])
    let ready = false
    const late: SpellChecker = {
      check: (w) => (ready ? checker.check(w) : Promise.reject(new Error('loading'))),
      suggest: async () => [],
    }
    const e = editor('A wrold apart.\n\nIn teh middle.\n\nEnd.', late)
    await pause()
    expect(marked(e)).toEqual([])
    ready = true
    caretAfter(e, 'End')
    type(e, ' Now')
    await pause()
    expect(marked(e)).toEqual(['wrold', 'teh'])
    e.destroy()
  })

  it('keeps the marks as they are while an input method composes', async () => {
    const { checker } = fake(['wrold'])
    const e = editor('A wrold apart.\n\nSecond.', checker)
    await pause()
    caretAfter(e, 'apart')
    e.view.dispatch(e.state.tr.insertText('e').setMeta('composition', 1))
    expect(marked(e)).toEqual(['wrold'])
    await pause()
    expect(marked(e)).toEqual(['wrold'])
    e.destroy()
  })

  it('sends nothing to the view while an input method composes, then checks', async () => {
    const { checker } = fake(['wrold', 'teh'])
    const e = editor('A wrold apart.\n\nSecond.', checker)
    await pause()
    caretAfter(e, 'Second')
    const input = (e.view as unknown as { input: { composing: boolean } }).input
    input.composing = true
    for (const c of ' teh ') e.view.dispatch(e.state.tr.insertText(c).setMeta('composition', 1))
    const during = e.state
    await pause()
    await pause()
    // Not one transaction: the marks, and the text under the input method, are as they were.
    expect(e.state).toBe(during)
    expect(marked(e)).toEqual(['wrold'])
    input.composing = false
    await pause()
    expect(marked(e)).toEqual(['wrold', 'teh'])
    e.destroy()
  })

  it('leaves the word being typed alone when an earlier check comes back late', async () => {
    const { checker } = fake(['wrold', 'teh'])
    let release = () => {}
    let slow = false
    const late: SpellChecker = {
      check: async (w) => {
        if (slow) await new Promise<void>((done) => (release = done))
        return checker.check(w)
      },
      suggest: async () => [],
    }
    const e = editor('A wrold apart.\n\nSecond.', late)
    await pause()
    slow = true
    caretAfter(e, 'Second')
    type(e, ' teh')
    await pause()
    // The check is on its way, and the writer goes on with a word known to be wrong.
    slow = false
    type(e, ' wrold')
    release()
    await vi.advanceTimersByTimeAsync(10)
    expect(marked(e)).toEqual(['wrold'])
    await pause()
    expect(marked(e)).toEqual(['wrold', 'teh', 'wrold'])
    e.destroy()
  })

  it('checks everything again even when an earlier check comes back after the request', async () => {
    const { checker, bad } = fake(['Kael', 'teh'])
    let release = () => {}
    let slow = false
    const late: SpellChecker = {
      check: async (w) => {
        if (slow) await new Promise<void>((done) => (release = done))
        return checker.check(w)
      },
      suggest: async () => [],
    }
    const e = editor('Kael came.\n\nIn teh end.', late)
    await pause()
    slow = true
    caretAfter(e, 'came')
    type(e, ' Later')
    await pause()
    slow = false
    bad.delete('Kael')
    bad.add('end')
    recheckSpelling(e.view)
    release()
    await pause()
    expect(marked(e)).toEqual(['teh'])
    e.destroy()
  })

  it('follows a passage marked as another language, or no longer marked, with the caret elsewhere', async () => {
    const { checker } = fake(['bonjuor', 'amie', 'teh'])
    const e = editor('He said bonjuor amie.\n\nThen bonjuor again.\n\nIn teh end.', checker)
    await pause()
    expect(marked(e)).toEqual(['bonjuor', 'amie', 'bonjuor', 'teh'])
    caretAfter(e, 'end')
    // The first two paragraphs become French: one mark over both.
    let second = 0
    e.state.doc.descendants((n, p) => {
      if (n.isTextblock && n.textContent.startsWith('Then')) second = p + n.nodeSize
    })
    const lang = e.state.schema.marks.lang!
    e.view.dispatch(e.state.tr.addMark(1, second - 1, lang.create({ lang: 'fr' })))
    await pause()
    expect(marked(e)).toEqual(['teh'])
    expect(marked(e)).toEqual(await fresh(e, checker))
    // And plain text again.
    e.view.dispatch(e.state.tr.removeMark(1, second - 1, lang))
    await pause()
    expect(marked(e)).toEqual(['bonjuor', 'amie', 'bonjuor', 'teh'])
    expect(marked(e)).toEqual(await fresh(e, checker))
    e.destroy()
  })
})
