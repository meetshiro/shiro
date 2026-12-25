import { getSchema } from '@tiptap/core'
import { Node } from '@tiptap/pm/model'
import { describe, expect, it } from 'vitest'
import { EditorState } from '@tiptap/pm/state'
import { markdownToDoc, sceneExtensions, wordAt, wordsIn } from '../src'

const schema = getSchema(sceneExtensions({ lang: 'en' }))
const words = (md: string) => wordsIn(Node.fromJSON(schema, markdownToDoc(md))).map((h) => h.word)

describe('spellcheck words', () => {
  it('keeps inner apostrophes and hyphens', () => {
    expect(words('She didn’t say, dit-elle.')).toEqual(['She', 'didn’t', 'say', 'dit-elle'])
  })

  it('skips wikilinks, private notes, citations, URLs and acronyms', () => {
    expect(
      words('See [[Port Laurent]] %%fix thsi%% [@smith2020] https://exmaple.org NASA ok'),
    ).toEqual(['See', 'ok'])
  })

  it('reports positions that cover the word', () => {
    const doc = Node.fromJSON(schema, markdownToDoc('Hello wrold'))
    const hit = wordsIn(doc).find((h) => h.word === 'wrold')!
    expect(doc.textBetween(hit.from, hit.to)).toBe('wrold')
  })

  it('leaves out passages in another real language', () => {
    expect(words('Hello <span lang="fr">bonjour mon ami</span> there')).toEqual(['Hello', 'there'])
  })

  it('keeps passages in an invented language, tagged with its code', () => {
    const doc = Node.fromJSON(
      schema,
      markdownToDoc('She said <span lang="x-salt">Kael sennat, tholl dun iksa</span> softly.'),
    )
    const hits = wordsIn(doc)
    expect(hits.filter((h) => h.lang === 'x-salt').map((h) => h.word)).toEqual([
      'Kael',
      'sennat',
      'tholl',
      'dun',
      'iksa',
    ])
    expect(hits.filter((h) => !h.lang).map((h) => h.word)).toEqual(['She', 'said', 'softly'])
  })
})

describe('wordAt', () => {
  const state = (md: string) =>
    EditorState.create({ doc: Node.fromJSON(schema, markdownToDoc(md)), schema })
  const at = (md: string, needle: string, shift = 0) => {
    const s = state(md)
    let found = -1
    s.doc.descendants((n, p) => {
      if (found < 0 && n.isText && n.text!.includes(needle)) found = p + n.text!.indexOf(needle)
    })
    return wordAt(s, found + shift)
  }

  it('finds the word under the caret, at either edge and inside', () => {
    expect(at('She was happy today.', 'happy')?.word).toBe('happy')
    expect(at('She was happy today.', 'happy', 3)?.word).toBe('happy')
    expect(at('She was happy today.', 'happy', 5)?.word).toBe('happy')
    expect(at('She didn’t go.', 'didn’t', 2)?.word).toBe('didn’t')
  })

  it('covers the word in the document', () => {
    const s = state('A quiet house.')
    const hit = wordAt(s, 5)!
    expect(s.doc.textBetween(hit.from, hit.to)).toBe('quiet')
  })

  it('finds nothing in a wikilink or between words', () => {
    expect(at('See [[Port Laurent]] now', 'Laurent', 2)).toBeNull()
    expect(at('one  two', '  ', 1)).toBeNull()
  })

  it('says the language of a passage marked as another', () => {
    expect(at('He said <span lang="fr">bonjour</span> twice', 'bonjour', 2)?.lang).toBe('fr')
    expect(at('He said hello', 'hello', 2)?.lang).toBeNull()
  })
})
