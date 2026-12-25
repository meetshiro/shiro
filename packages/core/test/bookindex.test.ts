import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createTypstCompiler, initOptions, loadFonts } from '@myriaddreamin/typst.ts'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  bookFor,
  buildBook,
  chapterOpening,
  indexKeys,
  indexTargets,
  MemoryFs,
  parseBody,
  parseIndexMark,
  plain,
  presetSettings,
  toTypst,
  Vault,
  World,
  type Book,
  type CompileSettings,
  type IndexGroup,
} from '../src'

/** A short non-fiction book: two chapters, marked terms, and People and Ideas in Research. */
async function historyVault() {
  const fs = new MemoryFs()
  const v = await Vault.create(fs, { title: 'Night', type: 'non-fiction', language: 'en' })
  const c1 = await v.createFolder(v.manuscript.id, 'Sleep')
  const a = await v.createScene(c1.id, 'First sleep')
  await v.saveScene(
    a.id,
    [
      'People once slept in two parts.%%index: Segmented sleep%% Charles Darwin never mentions it.',
      '',
      '%%index: Sleep > first sleep; Biphasic sleep -> Segmented sleep%%',
      '',
      'The first sleep began at dusk, said [[A. Roger Ekirch|the historian]].[^1]',
      '',
      '[^1]: Darwin again, in a note.%%index: Notes > on sleep%%',
    ].join('\n'),
  )
  const c2 = await v.createFolder(v.manuscript.id, 'Waking')
  const b = await v.createScene(c2.id, 'The watch')
  await v.saveScene(
    b.id,
    'Between the two, people prayed.%%index: Sleep > the watch%% Natural selection had no part in it. {--%%index: Deleted%%--}',
  )
  const w = await World.open(fs, 'Research')
  await w.create('character', 'Charles Darwin', { aliases: ['Darwin'], index: 'Darwin, Charles' })
  await w.create('character', 'A. Roger Ekirch', { aliases: ['Ekirch'] })
  await w.create('character', 'Nobody Named', { index: false })
  await w.create('idea', 'Natural selection')
  return { v, w }
}

const print = (over: Partial<CompileSettings> = {}): CompileSettings => ({
  ...presetSettings('kdp-paperback', 'en'),
  ...over,
})

const terms = (groups: IndexGroup[]) =>
  groups.flatMap((g) =>
    g.entries.map(
      (e) =>
        `${g.letter}|${plain(e.term)}${e.key ? '' : ' (no pages)'}${e.see.length ? ` see ${e.see.map(plain).join('; ')}` : ''}${e.subs.length ? ` [${e.subs.map((x) => plain(x.term)).join(', ')}]` : ''}`,
    ),
  )

const indexOf = (book: Book) => book.sections.find((s) => s.kind === 'index')

describe('index marks', () => {
  it('reads terms, subentries, cross-references and several terms in one mark', () => {
    expect(
      parseIndexMark('Darwin, Charles; Evolution > natural selection ; Darwinism -> Evolution'),
    ).toEqual([
      { term: 'Darwin, Charles' },
      { term: 'Evolution', sub: 'natural selection' },
      { term: 'Darwinism', see: 'Evolution' },
    ])
    expect(parseIndexMark(' ; ')).toEqual([])
  })

  it('stays a private note when there is no index to build', () => {
    const blocks = parseBody('Before.%%index: Term%% After.', { noteCount: 0, notes: [] })
    expect(blocks).toEqual([{ t: 'p', runs: [{ text: 'Before. After.' }] }])
  })

  it('becomes an empty run where the mark was, and a lone mark joins the next paragraph', () => {
    const marks: string[] = []
    const ctx = {
      noteCount: 0,
      notes: [],
      index: { mark: (t: string) => (marks.push(t), [`k${marks.length}`]) },
    }
    const blocks = parseBody('%%index: Alone%%\n\nOne.%%index: Here%% Two.', ctx)
    expect(marks).toEqual(['Alone', 'Here'])
    expect(blocks).toEqual([
      {
        t: 'p',
        runs: [
          { text: '', index: 'k1' },
          { text: 'One.' },
          { text: '', index: 'k2' },
          { text: ' Two.' },
        ],
      },
    ])
  })

  it('keeps a drop cap when a mark comes first', () => {
    const o = chapterOpening([{ text: '', index: 'k1' }, { text: 'Night fell over the harbour.' }])
    expect(o.initial).toBe('N')
    expect(o.lead[0]).toEqual({ text: '', index: 'k1' })
  })
})

describe('the index of a print book', () => {
  it('lists marked terms by letter, with subentries and cross-references', async () => {
    const { v } = await historyVault()
    const book = buildBook({ vault: v, settings: print(), publish: {} })
    const index = indexOf(book)!
    expect(index.role).toBe('back')
    expect(index.title).toBe('Index')
    expect(terms(index.index!)).toEqual([
      'B|Biphasic sleep (no pages) see Segmented sleep',
      'N|Notes (no pages) [on sleep]',
      'S|Segmented sleep',
      'S|Sleep (no pages) [first sleep, the watch]',
    ])
    // A mark in a note's text leaves nothing behind in it.
    const note = index && book.sections.find((x) => x.kind === 'chapter')!.notes[0]!
    expect(plain(note.runs)).toBe('Darwin again, in a note.')
    expect(note.runs.some((r) => r.index)).toBe(true)
    // Listed in the contents, after the chapters.
    const toc = book.sections.find((s) => s.kind === 'toc')!
    expect(toc.blocks.map((b) => (b.t === 'p' ? plain(b.runs) : ''))).toContain('Index')
  })

  it('leaves the index out of other formats, and when it is switched off', async () => {
    const { v } = await historyVault()
    for (const settings of [
      presetSettings('kdp-ebook', 'en'),
      { ...presetSettings('kdp-paperback', 'en'), format: 'docx' as const },
      print({ index: false }),
    ]) {
      const book = buildBook({ vault: v, settings, publish: {} })
      expect(indexOf(book)).toBeUndefined()
      expect(book.sections.some((s) => indexKeys(s.blocks).size)).toBe(false)
    }
  })

  it('takes People and Ideas from Research wherever the text names them, when asked', async () => {
    const { v, w } = await historyVault()
    const targets = indexTargets(w)
    expect(targets.map((t) => t.name).sort()).toEqual([
      'A. Roger Ekirch',
      'Charles Darwin',
      'Natural selection',
    ])
    const off = bookFor({ vault: v, world: w, settings: print(), publish: {}, series: null })
    expect(terms(indexOf(off)!.index!)).not.toContain('D|Darwin, Charles')
    const book = bookFor({
      vault: v,
      world: w,
      settings: print({ indexEntries: true }),
      publish: {},
      series: null,
    })
    expect(terms(indexOf(book)!.index!)).toEqual([
      // Through the wikilink, though the text says "the historian".
      'A|A. Roger Ekirch',
      'B|Biphasic sleep (no pages) see Segmented sleep',
      // Under its `index` heading, named in the text and in a note.
      'D|Darwin, Charles',
      // An idea, whatever its case in the text.
      'N|Natural selection',
      'N|Notes (no pages) [on sleep]',
      'S|Segmented sleep',
      'S|Sleep (no pages) [first sleep, the watch]',
    ])
    // The name splits its run without changing the text.
    const first = book.sections.find((s) => s.kind === 'chapter')!
    const p = first.blocks[0]!
    expect(p.t === 'p' && plain(p.runs)).toBe(
      'People once slept in two parts. Charles Darwin never mentions it.',
    )
    expect(first.notes[0]!.runs.some((r) => r.index)).toBe(true)
  })

  it('sorts in the book’s language, accents filed under their letter', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'Nuit', type: 'non-fiction', language: 'fr' })
    const c = await v.createFolder(v.manuscript.id, 'Un')
    const s = await v.createScene(c.id, 'Un')
    await v.saveScene(s.id, 'Texte.%%index: Évolution; eau; Zola; 1789; *Encyclopédie*%%')
    const book = buildBook({
      vault: v,
      settings: presetSettings('kdp-paperback', 'fr'),
      publish: {},
    })
    const index = indexOf(book)!
    expect(index.title).toBe('Index')
    expect(terms(index.index!)).toEqual([
      '|1789',
      'E|eau',
      'E|Encyclopédie',
      'E|Évolution',
      'Z|Zola',
    ])
    expect(index.index![1]!.entries[1]!.term).toEqual([{ text: 'Encyclopédie', em: true }])
  })
})

const require = createRequire(import.meta.url)
const compiler = createTypstCompiler()

beforeAll(async () => {
  const wasm = readFileSync(
    require.resolve('@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm'),
  )
  const font = (f: string) => readFileSync(require.resolve(`@expo-google-fonts/eb-garamond/${f}`))
  await compiler.init({
    getModule: () => wasm,
    beforeBuild: [
      initOptions.disableDefaultFontAssets(),
      loadFonts(
        [
          font('400Regular/EBGaramond_400Regular.ttf'),
          font('400Regular_Italic/EBGaramond_400Regular_Italic.ttf'),
          font('600SemiBold/EBGaramond_600SemiBold.ttf'),
        ],
        { assets: false },
      ),
    ],
  })
}, 30000)

describe('the index in the print PDF', () => {
  it('sets the page each mark falls on, as the page is numbered', async () => {
    const { v, w } = await historyVault()
    const s = print({ indexEntries: true })
    const book = bookFor({ vault: v, world: w, settings: s, publish: {}, series: null })
    const source = toTypst(book, s, 30)
    expect(source).toContain('#metadata("t1")<index-mark>')
    expect(source).toContain('columns(2, gutter: 1.5em)')
    // What the index reads: each mark's key and the number printed on its page.
    const probe = `${source}\n#context [#metadata(query(<index-mark>).map(m => (m.value, counter(page).at(m.location()).first()))) <probe>]\n`
    compiler.resetShadow()
    compiler.addSource('/main.typ', probe)
    const r = await compiler.compile({ mainFilePath: '/main.typ', format: 1, diagnostics: 'full' })
    expect(r.diagnostics ?? []).toEqual([])
    expect(r.result).toBeTruthy()
    const [found] = (await compiler.runWithWorld({ mainFilePath: '/main.typ' }, async (world) => {
      await world.compile()
      return world.query({ selector: '<probe>', field: 'value' })
    })) as [[string, number][]]
    const keys = new Map(found!.map(([k, p]) => [k, p]))
    // Chapter one starts the numbering at 1; chapter two opens on a later right-hand page.
    const index = indexOf(book)!.index!
    const key = (name: string) =>
      index.flatMap((g) => g.entries).find((e) => plain(e.term) === name)!.key!
    const sleep = index.flatMap((g) => g.entries).find((e) => plain(e.term) === 'Sleep')!
    expect(keys.get(key('Segmented sleep'))).toBe(1)
    expect(keys.get(sleep.subs[0]!.key)).toBe(1)
    expect(keys.get(sleep.subs[1]!.key)).toBeGreaterThanOrEqual(3)
    // The name in the footnote counts too.
    expect(found!.filter(([k]) => k === key('Darwin, Charles')).length).toBe(2)
  }, 30000)
})
