import {
  alignTranslation,
  readLanguageBook,
  readTranslation,
  setGlossaryTerm,
  splitParagraphs,
} from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  HOSTED_MODELS,
  passageGroups,
  readMarked,
  readProvenance,
  ScriptedAdapter,
  suggestGlossary,
  translateInto,
  translationEstimate,
  translationWork,
  type ModelHandle,
} from '../src'
import { makeBook, sceneId } from './helpers'

const model = (adapter: ScriptedAdapter): ModelHandle => ({
  adapter,
  id: 'claude-sonnet-5-5',
  name: 'Claude Sonnet 5.5',
  profile: HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile,
  route: 'key',
})

/** Answers a passage with "FR <original>" under each marker. */
const marked = (req: { messages: { content: { type: string; text?: string }[] }[] }) => {
  const text = req.messages[0]!.content[0]!.text ?? ''
  const part = text.slice(text.lastIndexOf('Translate:') + 'Translate:'.length)
  return part.replace(/^(\[\[\d+\]\])\n(.+)$/gm, (_, m: string, p: string) => `${m}\nFR ${p}`)
}

describe('Translations inside the book', () => {
  it('translates titles, then each scene paragraph by paragraph, into the book', async () => {
    const b = await makeBook()
    const harbour = sceneId(b, 'The Harbour')
    const ch = b.vault.manuscript.children[0]!
    const ad = new ScriptedAdapter([
      {
        text: JSON.stringify({
          titles: {
            project: 'Sel et silence',
            [`f:${ch.id}`]: 'Chapitre 1',
            [`s:${harbour}`]: 'Le port',
          },
          synopses: {},
        }),
      },
      (req) => ({ text: marked(req as never) }),
      (req) => ({ text: marked(req as never) }),
    ])
    const est = await translationEstimate(b, model(ad), 'fr')
    expect(est).toMatchObject({ scenes: 3, costUnit: 'usd' })
    const done = await translateInto(model(ad), b, 'fr')
    expect(done).toMatchObject({ done: 3, total: 3 })
    expect(ad.requests[1]!.system![0]!.text).toContain('from English into French')
    expect(ad.requests[1]!.system![0]!.text).toContain('Keep these names as they are')
    const doc = (await readTranslation(b.vault.fs, 'fr', harbour))!
    expect(doc.title).toBe('Le port')
    expect(doc.paragraphs).toHaveLength(3)
    expect(doc.paragraphs[0]).toBe('FR Mara reached the harbour as the storm broke.')
    expect(alignTranslation(b.vault.bodyOf(harbour), doc).every((r) => r.state === 'ok')).toBe(true)
    expect((await readLanguageBook(b.vault.fs, 'fr')).title).toBe('Sel et silence')
    // An empty scene needs no call; the original's AI report leaves the translation out.
    expect(ad.requests).toHaveLength(3)
    expect(await readProvenance(b.vault)).toHaveLength(0)
    // Titles the model left out are still to do; nothing else.
    const left = await translationWork(b, 'fr')
    expect(left.map((w) => [w.paragraphs.length, w.title])).toEqual([
      [0, true],
      [0, true],
    ])
  })

  it('updates only what changed, and leaves a rewritten paragraph to the writer', async () => {
    const b = await makeBook()
    const harbour = sceneId(b, 'The Harbour')
    const all = new ScriptedAdapter(
      Array.from({ length: 6 }, (_, i) =>
        i === 0
          ? { text: JSON.stringify({ titles: { [`s:${harbour}`]: 'Le port' } }) }
          : (req) => ({ text: marked(req as never) }),
      ),
    )
    await translateInto(model(all), b, 'fr', { scenes: [harbour] })
    // The writer rewrites the translation's second paragraph, then edits the original's first two.
    const fs = b.vault.fs
    const doc = (await readTranslation(fs, 'fr', harbour))!
    doc.paragraphs[1] = 'Elle chercha le bac partout.'
    const { writeTranslation } = await import('@shiro/core')
    await writeTranslation(fs, doc)
    const body = b.vault.bodyOf(harbour)
    const paras = splitParagraphs(body)
    await b.vault.saveScene(
      harbour,
      body
        .replace(paras[0]!.text, 'Mara reached the harbour late.')
        .replace(paras[1]!.text, 'She looked for the ferry.'),
    )
    const rows = alignTranslation(
      b.vault.bodyOf(harbour),
      (await readTranslation(fs, 'fr', harbour))!,
    )
    expect(rows.map((r) => [r.state, r.edited])).toEqual([
      ['changed', false],
      ['changed', true],
      ['ok', false],
    ])
    const more = new ScriptedAdapter([(req) => ({ text: marked(req as never) })])
    await translateInto(model(more), b, 'fr', { scenes: [harbour] })
    expect(more.requests).toHaveLength(1)
    const after = (await readTranslation(fs, 'fr', harbour))!
    expect(after.paragraphs[0]).toBe('FR Mara reached the harbour late.')
    expect(after.paragraphs[1]).toBe('Elle chercha le bac partout.')
    // Update on that paragraph replaces it: the writer asked.
    const one = new ScriptedAdapter([(req) => ({ text: marked(req as never) })])
    await translateInto(model(one), b, 'fr', { scenes: [harbour], only: [1] })
    expect((await readTranslation(fs, 'fr', harbour))!.paragraphs[1]).toBe(
      'FR She looked for the ferry.',
    )
  })

  it('follows the glossary from the World, and suggests what is unset', async () => {
    const b = await makeBook()
    const port = b.world!.find('Port Laurent')!
    await setGlossaryTerm(b.world!, { entry: port.id }, 'fr', 'Port-Laurent')
    const ad = new ScriptedAdapter([
      { text: '{"titles":{},"synopses":{}}' },
      (req) => ({ text: marked(req as never) }),
    ])
    await translateInto(model(ad), b, 'fr', { scenes: [sceneId(b, 'The Wheelhouse')] })
    const sys = ad.requests[1]!.system![0]!.text
    expect(sys).toContain('Port Laurent → Port-Laurent')
    expect(sys).toMatch(/Keep these names as they are: .*Mara Vey/)
    await b.world!.create('item', 'Salt lamp')
    const sug = new ScriptedAdapter([{ text: '{"Salt lamp": "Lampe à sel", "Mara Vey": "x"}' }])
    expect(await suggestGlossary(model(sug), b, 'fr')).toEqual({ 'Salt lamp': 'Lampe à sel' })
  })

  it('falls back to one paragraph at a time when the markers do not come back', async () => {
    expect(readMarked('[[1]]\nUn\n\n[[2]]\nDeux', [1, 2])).toEqual(
      new Map([
        [1, 'Un'],
        [2, 'Deux'],
      ]),
    )
    expect(readMarked('Un\n\nDeux', [1, 2])).toBeNull()
    const para = (n: number) => Array.from({ length: n }, () => 'word').join(' ')
    expect(passageGroups([para(700), para(700), para(100)], [0, 1, 2])).toEqual([[0], [1, 2]])
    expect(passageGroups(['a', 'b', 'c'], [0, 2])).toEqual([[0], [2]])
  })
})
