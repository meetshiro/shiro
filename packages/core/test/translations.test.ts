import { describe, expect, it } from 'vitest'
import {
  alignTranslation,
  emptyTranslation,
  paraHash,
  parseTranslation,
  rebuildTranslation,
  removeBookLanguage,
  replaceParagraph,
  sceneProgress,
  serializeTranslation,
  splitParagraphs,
  readTranslation,
  translatedVault,
  type TranslationDoc,
  writeTranslation,
} from '../src/translations'
import { MemoryFs, Vault } from '../src'

const SRC = 'The tide came in.\n\nGulls argued.\n\nShe waited.\n'

function translated(src: string): TranslationDoc {
  const doc = emptyTranslation('s1', 'fr')
  const writes = new Map(
    splitParagraphs(src).map((p, i) => [i, { text: `FR ${p.text}`, ai: true, current: true }]),
  )
  return rebuildTranslation(src, doc, writes)
}

describe('translations', () => {
  it('splits paragraphs and replaces one alone', () => {
    const body = '# Title\n\nOne\nline two\n\n\nThree  \n'
    expect(splitParagraphs(body).map((s) => s.text)).toEqual(['# Title', 'One\nline two', 'Three'])
    expect(replaceParagraph(body, 1, 'Uno')).toBe('# Title\n\nUno\n\n\nThree  \n')
  })

  it('a fresh translation is all new, then all ok once written', () => {
    expect(alignTranslation(SRC, null).map((r) => r.state)).toEqual(['new', 'new', 'new'])
    const doc = translated(SRC)
    const rows = alignTranslation(SRC, doc)
    expect(rows.map((r) => r.state)).toEqual(['ok', 'ok', 'ok'])
    expect(rows.every((r) => r.ai && !r.edited)).toBe(true)
  })

  it('marks a changed original paragraph, a new one and a removed one', () => {
    const doc = translated(SRC)
    const next = 'The tide came in, slowly.\n\nGulls argued.\n\nA bell rang.\n\nShe waited.\n'
    const rows = alignTranslation(next, doc)
    expect(rows.map((r) => r.state)).toEqual(['changed', 'ok', 'new', 'ok'])
    const fewer = 'The tide came in.\n\nShe waited.\n'
    expect(alignTranslation(fewer, doc).map((r) => r.state)).toEqual(['ok', 'removed', 'ok'])
  })

  it('updating, keeping mine and the writer’s edits', () => {
    const doc = translated(SRC)
    const next = 'The tide came in, slowly.\n\nGulls argued.\n\nShe waited.\n'
    // Keep mine: the translation follows the new original without changing.
    const kept = rebuildTranslation(
      next,
      doc,
      new Map([[0, { text: doc.paragraphs[0]!, current: true }]]),
    )
    expect(alignTranslation(next, kept)[0]!.state).toBe('ok')
    // The writer rewrites a paragraph: still ok, now edited.
    const edited = rebuildTranslation(SRC, doc, new Map([[1, { text: 'Les mouettes.' }]]))
    const r = alignTranslation(SRC, edited)[1]!
    expect(r.state).toBe('ok')
    expect(r.edited).toBe(true)
    const p = sceneProgress(SRC, 'Title', edited)
    expect(p).toMatchObject({ total: 3, ok: 3, ai: 2, edited: 1, titleStale: true })
  })

  it('round-trips through its file', () => {
    const doc = { ...translated(SRC), title: 'La marée', titleFrom: paraHash('The tide') }
    const back = parseTranslation(serializeTranslation(doc), 's1', 'fr')
    expect(back).toEqual(doc)
  })
})

describe('taking a language off the book', () => {
  async function book(fs: MemoryFs) {
    const v = await Vault.create(fs, { title: 'T', language: 'en' })
    const s = await v.createScene(v.manuscript.id, 'One', undefined, 'First paragraph.\n')
    await v.saveProject({ bookLanguages: [{ code: 'fr', addedAt: '' }] })
    const doc = { ...emptyTranslation(s.id, 'fr'), paragraphs: ['Des mois de travail.'] }
    await writeTranslation(fs, { ...doc, from: ['x'], ai: [''] })
    return v
  }
  const texts = (fs: MemoryFs, under: string) =>
    [...fs.files.entries()].filter(([p]) => p.startsWith(under)).map(([, f]) => f.text)

  it('puts its translation in the trash', async () => {
    const fs = new MemoryFs()
    await removeBookLanguage(await book(fs), 'fr')
    expect(texts(fs, 'Translations/')).toEqual([])
    expect(texts(fs, '.trash/Translations/').join()).toContain('Des mois de travail.')
  })

  it('never deletes the translation when its folder cannot be moved', async () => {
    // A program holds the folder: it cannot be renamed, its files can.
    class NoFolderMove extends MemoryFs {
      override async rename(from: string, to: string): Promise<void> {
        if (this.dirs.has(from)) throw new Error('EPERM: operation not permitted, rename')
        return super.rename(from, to)
      }
    }
    const fs = new NoFolderMove()
    const v = await book(fs)
    await removeBookLanguage(v, 'fr')
    expect(v.project.bookLanguages).toEqual([])
    expect(texts(fs, 'Translations/')).toEqual([])
    expect(texts(fs, '.trash/Translations/').join()).toContain('Des mois de travail.')
  })

  it('leaves the files in place when nothing can be moved', async () => {
    class NoMove extends MemoryFs {
      override async rename(from: string, to: string): Promise<void> {
        if (from.startsWith('Translations')) throw new Error('EPERM')
        return super.rename(from, to)
      }
    }
    const fs = new NoMove()
    await removeBookLanguage(await book(fs), 'fr')
    expect(texts(fs, 'Translations/fr/').join()).toContain('Des mois de travail.')
  })
})

describe('a paragraph translated before the ones above it', () => {
  const original = 'First paragraph.\n\nSecond paragraph.\n\nThird paragraph.\n'
  async function third() {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'T', language: 'en' })
    const s = await v.createScene(v.manuscript.id, 'One', undefined, original)
    const writes = new Map([[2, { text: 'Troisième paragraphe.' }]])
    await writeTranslation(fs, rebuildTranslation(original, emptyTranslation(s.id, 'fr'), writes))
    return { fs, v, s }
  }

  it('stays beside its original when the file is read again', async () => {
    const { fs, s } = await third()
    const back = (await readTranslation(fs, 'fr', s.id))!
    const rows = alignTranslation(original, back)
    const text = (src: number) => {
      const tr = rows.find((r) => r.src === src)!.tr
      return tr === null ? '' : back.paragraphs[tr]
    }
    expect([text(0), text(1), text(2)]).toEqual(['', '', 'Troisième paragraphe.'])
    expect(rows.map((r) => r.state)).toEqual(['new', 'new', 'ok'])
  })

  it('is exported in its place', async () => {
    const { v, s } = await third()
    const { vault } = await translatedVault(v, 'fr')
    expect(vault.bodyOf(s.id)).toBe(
      'First paragraph.\n\nSecond paragraph.\n\nTroisième paragraphe.\n',
    )
  })

  it('is written the same way again from what was read', async () => {
    const { fs, s } = await third()
    const back = (await readTranslation(fs, 'fr', s.id))!
    expect(parseTranslation(serializeTranslation(back), s.id, 'fr')).toEqual(back)
    expect(back.from).toHaveLength(1)
  })
})
