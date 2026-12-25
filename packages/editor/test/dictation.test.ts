// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import {
  Dictation,
  dictationKey,
  fitDictated,
  insertDictated,
  setHearing,
  snapNames,
  spokenCommands,
  typeAfter,
} from '../src/dictation'
import { createSceneEditor, editorMarkdown } from '../src/editor'
import { NBSP, NNBSP, typographyRules } from '../src/typography'

describe('spoken commands', () => {
  it('turns spoken punctuation and paragraphs into what they say', () => {
    expect(
      spokenCommands('she paused comma then left full stop new paragraph morwen waited', 'en'),
    ).toEqual([
      { kind: 'text', text: 'she paused, then left.' },
      { kind: 'paragraph' },
      { kind: 'text', text: 'Morwen waited' },
    ])
    expect(spokenCommands('is it question mark yes exclamation point', 'en')).toEqual([
      { kind: 'text', text: 'is it? Yes!' },
    ])
  })

  it('eats the punctuation a recogniser put around a command, but keeps a sentence end', () => {
    expect(spokenCommands('She said, comma. then left.', 'en')).toEqual([
      { kind: 'text', text: 'She said, then left.' },
    ])
    expect(spokenCommands('She left. New paragraph.', 'en')).toEqual([
      { kind: 'text', text: 'She left.' },
      { kind: 'paragraph' },
    ])
  })

  it('opens and closes quotes in turn', () => {
    expect(spokenCommands('he said open quote not yet close quote', 'en')).toEqual([
      { kind: 'text', text: 'he said "not yet"' },
    ])
  })

  it('knows French commands, and leaves a bare "point" alone', () => {
    expect(
      spokenCommands(
        "au point de départ virgule elle attendit point d'exclamation à la ligne efface ça",
        'fr',
      ),
    ).toEqual([
      { kind: 'text', text: 'au point de départ, elle attendit!' },
      { kind: 'paragraph' },
      { kind: 'scratch' },
    ])
    expect(spokenCommands('Vraiment point d’interrogation', 'fr')).toEqual([
      { kind: 'text', text: 'Vraiment?' },
    ])
  })

  it('leaves words that only contain a command alone', () => {
    expect(spokenCommands('the commander nodded', 'en')).toEqual([
      { kind: 'text', text: 'the commander nodded' },
    ])
  })
})

describe('snapping names', () => {
  const names = ['Aelith', 'Morwen', 'Kestrel Vale', 'Mara']
  const dictionary = new Set(['she', 'saw', 'at', 'the', 'gate', 'mary', 'and', 'a', 'more'])
  const isWord = (w: string) => dictionary.has(w.toLowerCase())

  it('puts near misses of the book’s names right', () => {
    expect(snapNames('she saw Ailith at the gate', names, isWord)).toBe(
      'she saw Aelith at the gate',
    )
    expect(snapNames('she saw morwen and Kestrel vail', names, isWord)).toBe(
      'she saw Morwen and Kestrel Vale',
    )
  })

  it('joins a name heard as two words', () => {
    expect(snapNames('she saw Ae lith', names, isWord)).toBe('she saw Aelith')
  })

  it('never changes a word the dictionary knows', () => {
    expect(snapNames('she saw Mary and more', names, isWord)).toBe('she saw Mary and more')
  })

  it('without a dictionary, changes only words the recogniser capitalised', () => {
    expect(snapNames('she saw Ailith and ailith', names)).toBe('she saw Aelith and ailith')
  })
})

describe('fitting words into the sentence', () => {
  const isWord = (w: string) => ['the', 'she'].includes(w)

  it('adds a space after a word, none before punctuation or after an opening quote', () => {
    expect(fitDictated('She waited', 'and waited')).toBe(' and waited')
    expect(fitDictated('She waited', ', then left')).toBe(', then left')
    expect(fitDictated('She said “', 'no')).toBe('no')
    expect(fitDictated('', 'she waited')).toBe('She waited')
  })

  it('capitalises a sentence start and lowers a capital mid-sentence', () => {
    expect(fitDictated('It rained.', 'the ferry')).toBe(' The ferry')
    expect(fitDictated('It rained and', 'The ferry', { isWord })).toBe(' the ferry')
    expect(fitDictated('It rained and', 'I left', { isWord })).toBe(' I left')
    expect(fitDictated('Then', 'Morwen came', { isWord, names: ['Morwen'] })).toBe(' Morwen came')
  })
})

describe('typography as if typed', () => {
  it('reaches back into the text before for a French space before "!"', () => {
    const rules = typographyRules('fr')
    expect(typeAfter('Bonjour', ' !', rules)).toEqual({ back: 0, text: `${NNBSP}!` })
    expect(typeAfter('Il dit ', '"non"', rules)).toEqual({ back: 0, text: `«${NBSP}non${NBSP}»` })
  })
})

function editor(markdown: string, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') {
  return createSceneEditor({
    element: document.createElement('div'),
    markdown,
    lang,
    extensions: [Dictation],
  })
}

describe('dictating into the editor', () => {
  const opts = { lang: 'en' as const, typography: true, names: ['Aelith'] }

  it('writes at the caret with spacing, quotes and paragraphs, and returns the range', () => {
    const e = editor('The rain stopped.\n')
    e.commands.setTextSelection(e.state.doc.content.size - 1)
    const r = insertDictated(
      e.view,
      spokenCommands('ailith said open quote not yet close quote new paragraph she left', 'en'),
      { ...opts, isWord: (w) => ['said', 'not', 'yet', 'she', 'left'].includes(w.toLowerCase()) },
    )
    expect(editorMarkdown(e).trim()).toBe('The rain stopped. Aelith said “not yet”\n\nShe left')
    expect(r).not.toBeNull()
    expect(e.state.doc.textBetween(r!.from, r!.to, '\n')).toBe(' Aelith said “not yet”\nShe left')
    expect(e.state.selection.from).toBe(r!.to)
    e.destroy()
  })

  it('is one undo step', () => {
    const e = editor('Hello\n')
    e.commands.setTextSelection(6)
    insertDictated(e.view, spokenCommands('world full stop', 'en'), opts)
    expect(editorMarkdown(e).trim()).toBe('Hello world.')
    e.commands.undo()
    expect(editorMarkdown(e).trim()).toBe('Hello')
    e.destroy()
  })

  it('shows what is still being heard at the caret, outside the text', () => {
    const e = editor('Hello\n')
    e.commands.setTextSelection(6)
    setHearing(e.view, 'wor')
    expect(e.view.dom.querySelector('.dictation-interim')?.textContent).toBe(' wor')
    expect(editorMarkdown(e).trim()).toBe('Hello')
    setHearing(e.view, '')
    expect(dictationKey.getState(e.state)?.decos.find()).toEqual([])
    e.destroy()
  })
})
