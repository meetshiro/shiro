import { compareReports, MemoryFs, pacingMap, Vault, World, type ReportRun } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  estimateReport,
  HOSTED_MODELS,
  manuscriptChapters,
  newReport,
  planReport,
  reportComments,
  runReport,
  ScriptedAdapter,
  type Book,
  type ModelHandle,
  type ReaderPersona,
} from '../src'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter, route?: ModelHandle['route']): ModelHandle => ({
  adapter,
  id: 'claude-sonnet-5-5',
  name: 'Sonnet',
  profile,
  ...(route ? { route } : {}),
})

type Ids = { one: string; two: string; a: string; b: string }
async function book(): Promise<Book & { ids: Ids }> {
  const v = await Vault.create(new MemoryFs(), {
    title: 'Harbour Lights',
    type: 'novel',
    language: 'en',
  })
  const one = await v.createFolder(v.manuscript.id, 'The Slip')
  const two = await v.createFolder(v.manuscript.id, 'Crossing')
  const a = await v.createScene(one.id, 'Mara at the slip')
  const b = await v.createScene(two.id, 'The channel')
  await v.saveScene(
    a.id,
    'Mara said she had never learned to swim. She put the key in her coat and forgot it.',
    {
      synopsis: 'Mara admits she cannot swim.',
    },
  )
  await v.saveScene(
    b.id,
    'She went in at the slip and swam to the second buoy. The horn went three times.',
    {
      synopsis: 'Mara swims the channel.',
    },
  )
  await v.fs.mkdir('World')
  const world = await World.open(v.fs, 'World')
  return { vault: v, world, book: 1, cast: [], ids: { one: one.id, two: two.id, a: a.id, b: b.id } }
}

const reading = (over: Record<string, unknown> = {}) => ({
  summary: 'Something happens.',
  scenes: [{ n: 1, tension: 4, turn: 'she admits it' }],
  setups: [],
  payoffs: [],
  questions: [],
  doubts: [],
  characters: [],
  engagement: 6,
  stop: null,
  comments: [],
  ...over,
})

const letter = (over: Record<string, unknown> = {}) => ({
  premise: 'A pilot looks for her brother.',
  structure: 'Two chapters.',
  pacing: 'Even.',
  arcs: 'Mara changes.',
  setups: 'The key is never used.',
  holes: 'She cannot swim, then swims.',
  stops: 'None.',
  priorities: [{ text: 'Settle whether Mara can swim.', scenes: [1, 2] }],
  unpaid: [],
  plotHoles: [],
  structureNotes: [],
  ...over,
})

const run = (b: Book, readers: ReaderPersona[] = []) =>
  newReport({ kind: 'book' }, readers, { reads: 'm', writes: 'm' })

describe('the manuscript report', () => {
  it('reads each chapter, keeps only quotes that are in the text, and writes the letter', async () => {
    const b = await book()
    const a = new ScriptedAdapter([
      {
        text: JSON.stringify(
          reading({
            setups: [
              { what: 'The key in her coat', quote: 'She put the key in her coat and forgot it.' },
              { what: 'Invented', quote: 'Words that are nowhere.' },
            ],
            comments: [
              {
                quote: 'Mara said she had never learned to swim.',
                note: 'Plant this harder.',
                kind: 'plausibility',
              },
            ],
          }),
        ),
      },
      {
        text: JSON.stringify(
          reading({
            engagement: 3,
            stop: { quote: 'The horn went three times.', why: 'Nothing is at stake.' },
          }),
        ),
      },
      {
        text: JSON.stringify(
          letter({
            plotHoles: [
              {
                message: 'Mara cannot swim, then swims the channel.',
                first: 'Mara said she had never learned to swim.',
                second: 'She went in at the slip and swam to the second buoy.',
              },
            ],
          }),
        ),
      },
      { text: JSON.stringify({ clash: true, why: 'Both cannot hold.' }) },
    ])
    const m = handle(a)
    const saved: ReportRun[] = []
    const out = await runReport({
      book: b,
      reads: m,
      writes: m,
      run: run(b),
      readers: [],
      onProgress: (r) => void saved.push(r),
    })
    expect(out.state).toBe('done')
    expect(out.chapters.map((c) => c.title)).toEqual(['The Slip', 'Crossing'])
    // The invented quote is dropped; the real one is placed in its scene.
    expect(out.chapters[0]!.setups).toEqual([
      {
        what: 'The key in her coat',
        quote: 'She put the key in her coat and forgot it.',
        scene: b.ids.a,
      },
    ])
    expect(out.letter?.premise).toContain('pilot')
    expect(out.letter?.priorities[0]!.scenes).toEqual([b.ids.a, b.ids.b])
    const kinds = out.findings.map((f) => f.kind).sort()
    // The hole was checked against its passages; the key is never paid off; readers stop at the horn.
    expect(kinds).toEqual(['hole', 'setup', 'stop'])
    expect(out.findings.find((f) => f.kind === 'hole')!.checked).toBe(true)
    expect(reportComments(out)).toHaveLength(1)
    expect(saved.length).toBeGreaterThan(2)
    // The chapter's own text is in its prompt, the book's outline around it.
    const first = a.requests[0]!.messages[0]!.content[0] as { text: string }
    expect(first.text).toContain('never learned to swim')
    expect(first.text).toContain('Mara swims the channel.')
    expect(pacingMap(out).map((p) => p.stop)).toEqual([false, true])
  })

  it('drops a plot hole whose passages, read again, do not clash', async () => {
    const b = await book()
    const a = new ScriptedAdapter([
      { text: JSON.stringify(reading()) },
      { text: JSON.stringify(reading()) },
      {
        text: JSON.stringify(
          letter({
            plotHoles: [
              {
                message: 'X',
                first: 'Mara said she had never learned to swim.',
                second: 'The horn went three times.',
              },
            ],
          }),
        ),
      },
      { text: JSON.stringify({ clash: false, why: 'They do not touch.' }) },
    ])
    const out = await runReport({
      book: b,
      reads: handle(a),
      writes: handle(a),
      run: run(b),
      readers: [],
    })
    expect(out.findings.filter((f) => f.kind === 'hole')).toEqual([])
  })

  it('keeps the readings of unchanged chapters from the last run, and compares on what changed', async () => {
    const b = await book()
    const once = handle(
      new ScriptedAdapter([
        { text: JSON.stringify(reading()) },
        {
          text: JSON.stringify(
            reading({ engagement: 3, stop: { quote: 'The horn went three times.', why: 'Flat.' } }),
          ),
        },
        { text: JSON.stringify(letter()) },
      ]),
    )
    const first = await runReport({ book: b, reads: once, writes: once, run: run(b), readers: [] })
    expect(first.state).toBe('done')
    // Only the second chapter changes.
    await b.vault.saveScene(
      b.ids.b,
      'She took the boat to the second buoy, and the horn stopped her heart.',
    )
    const plan = planReport(b, { kind: 'book' }, [], [first])
    expect(plan.toRead.map((c) => c.id)).toEqual([b.ids.two])
    expect(plan.reuse.has(b.ids.one)).toBe(true)
    const a = new ScriptedAdapter([
      { text: JSON.stringify(reading({ engagement: 7 })) },
      { text: JSON.stringify(letter()) },
    ])
    const second = await runReport({
      book: b,
      reads: handle(a),
      writes: handle(a),
      run: run(b),
      readers: [],
      previous: [first],
    })
    expect(second.reused).toBe(1)
    expect(a.requests).toHaveLength(2)
    const cmp = compareReports(first, second)
    expect(cmp.chapters.map((c) => c.changed)).toEqual([false, true])
    expect(cmp.chapters[1]!.engagement).toEqual([3, 7])
    expect(cmp.fixed.map((f) => f.kind)).toContain('stop')
  })

  it('estimates before it runs, and pauses at the spending limit with what it read kept', async () => {
    const b = await book()
    const cloud = handle(new ScriptedAdapter([]), 'cloud')
    const plan = planReport(b, { kind: 'book' }, [], [])
    const e = estimateReport(plan, [], cloud, cloud)
    expect(e.unit).toBe('credits')
    expect(e.cost).toBeGreaterThan(0)
    expect(e.toRead).toBe(2)
    const local = handle(new ScriptedAdapter([]), 'local')
    expect(estimateReport(plan, [], local, local).cost).toBeNull()

    const a = new ScriptedAdapter([{ text: JSON.stringify(reading()) }])
    const r = newReport(
      { kind: 'book' },
      [],
      { reads: 'm', writes: 'm' },
      { estimate: e, limit: 0.0001 },
    )
    const m = handle(a, 'cloud')
    const paused = await runReport({ book: b, reads: m, writes: m, run: r, readers: [] })
    expect(paused.state).toBe('paused')
    expect(paused.chapters).toHaveLength(1)
    expect(paused.todo).toEqual([b.ids.two])
  })

  it('lets reader personas react in their own voice, as beta readers do', async () => {
    const b = await book()
    const readers: ReaderPersona[] = [
      { id: 'emotional', name: 'Emotional reader', brief: 'I read for feeling.' },
    ]
    const a = new ScriptedAdapter([
      {
        text: JSON.stringify(
          reading({
            readers: [
              {
                id: 'emotional',
                engagement: 8,
                goOn: 'yes',
                stop: null,
                signals: ['loved', 'nonsense'],
                comments: [
                  {
                    quote: 'She put the key in her coat and forgot it.',
                    note: 'I worried about that key.',
                  },
                ],
              },
            ],
          }),
        ),
      },
      {
        text: JSON.stringify(
          reading({
            readers: [
              {
                id: 'emotional',
                engagement: 2,
                goOn: 'no',
                stop: null,
                signals: ['slow'],
                comments: [],
              },
            ],
          }),
        ),
      },
      { text: JSON.stringify(letter()) },
    ])
    const out = await runReport({
      book: b,
      reads: handle(a),
      writes: handle(a),
      run: run(b, readers),
      readers,
    })
    expect(out.chapters[0]!.readers?.emotional).toMatchObject({
      engagement: 8,
      goOn: 'yes',
      signals: { loved: 1 },
    })
    expect(reportComments(out).find((c) => c.reader === 'emotional')?.note).toBe(
      'I worried about that key.',
    )
    expect(pacingMap(out)[1]!.readersStop).toEqual(['emotional'])
    const schema = JSON.stringify(a.requests[0]!.schema)
    expect(schema).toContain('emotional')
    // A reading made with other readers is read again.
    expect(planReport(b, { kind: 'book' }, [], [out]).toRead).toHaveLength(2)
  })

  it('covers a range of chapters, and leaves hidden scenes out', async () => {
    const b = await book()
    expect(
      manuscriptChapters(b, { kind: 'chapters', ids: [b.ids.two] }).map((c) => c.title),
    ).toEqual(['Crossing'])
    await b.vault.updateMeta(b.ids.a, { ai: 'never' })
    const all = manuscriptChapters(b, { kind: 'book' })
    expect(all.flatMap((c) => c.scenes.map((s) => s.id))).not.toContain(b.ids.a)
  })
})

describe('the report for agents', () => {
  it('saves runs privately, lists them newest first, and reads a run as text', async () => {
    const { saveReport, listReports, REPORTS_DIR } = await import('@shiro/core')
    const { reportText } = await import('../src')
    const b = await book()
    const a = new ScriptedAdapter([
      {
        text: JSON.stringify(
          reading({ stop: { quote: 'She put the key in her coat and forgot it.', why: 'Slow.' } }),
        ),
      },
      { text: JSON.stringify(reading()) },
      { text: JSON.stringify(letter()) },
    ])
    const r = await runReport({
      book: b,
      reads: handle(a),
      writes: handle(a),
      run: run(b),
      readers: [],
    })
    await saveReport(b.vault.fs, r)
    const older = { ...r, id: 'r-old', at: '2026-01-01T00:00:00.000Z' }
    await saveReport(b.vault.fs, older)
    expect(REPORTS_DIR.startsWith('.shiro/private/')).toBe(true)
    const runs = await listReports(b.vault.fs)
    expect(runs.map((x) => x.id)).toEqual([r.id, 'r-old'])
    const text = reportText(b, r)
    expect(text).toContain('## premise')
    expect(text).toContain('Settle whether Mara can swim.')
    expect(text).toContain('1. Mara at the slip')
    expect(reportText(b, r, 'findings')).not.toContain('## premise')
  })
})

describe('reader personas', () => {
  it('ships four readers in every language, and keeps the writer’s own as Markdown', async () => {
    const {
      builtinReaders,
      parseReader,
      readerFile,
      readerId,
      projectReaders,
      saveProjectReader,
      removeProjectReader,
    } = await import('../src')
    for (const l of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const) {
      const r = builtinReaders(l)
      expect(r.map((x) => x.id)).toEqual(['emotional', 'structure', 'plausibility', 'genre'])
      expect(r.every((x) => x.name && x.brief.length > 40)).toBe(true)
    }
    expect(builtinReaders('en', 'mystery').find((r) => r.id === 'genre')!.name).toContain('mystery')
    const mine = {
      id: readerId('Harbour pilot', []),
      name: 'Harbour pilot',
      brief: 'I have taken boats in for thirty years.',
      signals: ['plot' as const],
    }
    expect(mine.id).toBe('harbour-pilot')
    expect(readerId('Genre', [])).toBe('genre-2')
    expect(parseReader(mine.id, readerFile(mine))).toEqual(mine)
    expect(parseReader('x', '---\nname: \n---\n')).toBeNull()
    const b = await book()
    await saveProjectReader(b.vault.fs, mine)
    expect(await projectReaders(b.vault.fs)).toEqual([mine])
    await removeProjectReader(b.vault.fs, mine.id)
    expect(await projectReaders(b.vault.fs)).toEqual([])
  })
})

describe('Shiro’s answers to a pass, and the passes a report suggests', () => {
  it('answers each scene check with a quote from the scene, and never ticks it', async () => {
    const { passFromTemplate, savePasses, readVerdicts, saveVerdicts, scenePass, passesOf } =
      await import('@shiro/core')
    const { checkSceneInPass, sceneHash, passCheckEstimate } = await import('../src')
    const b = await book()
    await savePasses(b.vault, [passFromTemplate('scene', 'en')])
    const pass = passesOf(b.vault.project)[0]!
    const a = new ScriptedAdapter([
      {
        text: JSON.stringify({
          checks: [
            {
              n: 1,
              verdict: 'not-yet',
              quote: 'Mara said she had never learned to swim.',
              why: 'No goal.',
            },
            { n: 4, verdict: 'holds', quote: 'Invented words.', why: 'She admits it.' },
            { n: 9, verdict: 'holds', quote: '', why: 'No such check.' },
          ],
        }),
      },
    ])
    const r = await checkSceneInPass(handle(a), b, b.ids.a, pass)
    expect(r.verdicts.checks[pass.checklist[0]!]).toEqual({
      verdict: 'not-yet',
      quote: 'Mara said she had never learned to swim.',
      why: 'No goal.',
    })
    // A quote not in the scene is dropped; the answer stays.
    expect(r.verdicts.checks[pass.checklist[3]!]!.quote).toBe('')
    expect(Object.keys(r.verdicts.checks)).toHaveLength(2)
    expect(r.verdicts.hash).toBe(sceneHash(b, b.ids.a))
    await saveVerdicts(b.vault.fs, pass.id, b.ids.a, r.verdicts)
    expect((await readVerdicts(b.vault.fs, pass.id))[b.ids.a]?.hash).toBe(r.verdicts.hash)
    expect(scenePass(b.vault.node(b.ids.a)!, pass.id).checks).toEqual([])
    await b.vault.saveScene(b.ids.a, 'She swam after all.')
    expect(sceneHash(b, b.ids.a)).not.toBe(r.verdicts.hash)
    expect(passCheckEstimate(b, b.ids.a, pass, handle(a, 'cloud')).cost).toBeGreaterThan(0)
  })

  it('suggests passes in the order editors work, each on the scenes its findings are about', async () => {
    const { suggestPasses } = await import('@shiro/core')
    const f = (kind: string, scene: string) => ({
      id: `${kind}:${scene}`,
      kind: kind as never,
      message: kind,
      passages: [{ scene }],
      severity: 'high' as const,
    })
    const run = { findings: [f('stop', 'c'), f('hole', 'a'), f('doubt', 'b'), f('setup', 'd')] }
    expect(suggestPasses(run).map((s) => [s.template, s.scenes])).toEqual([
      ['structure', ['a', 'd']],
      ['character', ['b']],
      ['scene', ['c']],
    ])
    expect(suggestPasses(run, 'pace').map((s) => s.template)).toEqual([
      'structure',
      'character',
      'pace',
    ])
    expect(suggestPasses(run, 'fair-play').map((s) => s.template)).toEqual([
      'structure',
      'fair-play',
      'character',
      'scene',
    ])
  })
})

describe('the report tool', () => {
  it('opens Read the book for the writer, and never runs a report itself', async () => {
    const { REPORT_TOOLS } = await import('../src')
    const tool = REPORT_TOOLS[0]
    const b = await book()
    const opened: unknown[] = []
    const ctx = {
      book: { ...b, hooks: { openReport: (s: unknown) => (opened.push(s), true) } },
      mode: 'auto',
    } as never
    const r = await tool.run({ action: 'start', chapters: ['Crossing'] } as never, ctx)
    expect(r.content).toContain('Nothing runs until they start it')
    expect(opened).toEqual([{ kind: 'chapters', ids: [b.ids.two] }])
    const none = await tool.run({ action: 'start' } as never, { book: b, mode: 'auto' } as never)
    expect(none.content).toContain('Only the writer can start a report')
  })
})
