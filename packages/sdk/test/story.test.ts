import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  checkPackage,
  parseManifest,
  pluginLayers,
  storyFiles,
  type Shiro,
  type StoryCheckInput,
  type UiNode,
} from '../src'
import { testPlugin } from '../src/testing'

// Story data from plugins (docs/analysis section 20): the manifest's new keys, script checks,
// calendar engines and views, through the same host as in the app.
const load = (name: string) => {
  const dir = new URL(`../../../examples/plugins/${name}/`, import.meta.url)
  const read = (f: string) => readFileSync(new URL(f, dir), 'utf8')
  const raw = JSON.parse(read('shiro-plugin.json')) as Record<string, unknown>
  const code = read('main.js')
  const setup = (shiro: Shiro) =>
    new Function('definePlugin', code)((f: (s: Shiro) => void) => f(shiro)) as void
  return { raw, read, setup }
}

const base = {
  id: 'com.example.story',
  name: 'Story',
  version: '1.0.0',
  description: 'x',
  author: 'x',
  repository: 'https://example.com',
  permissions: ['read'],
}

describe('the manifest’s story keys (20.1)', () => {
  it('reads files and declared ids, and says what each needs', () => {
    const ok = parseManifest({
      ...base,
      main: 'main.js',
      contributes: {
        trackers: ['trackers/a.md'],
        storyChecks: [
          'checks/b.md',
          { id: 'c', title: 'C', severity: 'warning' },
          { id: 'd', title: 'D', template: true, params: [{ id: 'fact', type: 'fact' }] },
        ],
        views: ['views/e.json', { id: 'f', title: 'F' }],
        calendars: ['calendars/g.md', { id: 'h', title: 'H' }],
        marks: [{ id: 'red-herring', title: 'Red herring', color: 'ochre' }],
        relations: [{ label: 'nemesis of', type: 'rival', inverse: 'nemesis of' }],
      },
    })
    expect(ok.ok).toBe(true)
    if (!ok.ok) return
    expect(storyFiles(ok.manifest)).toEqual([
      'trackers/a.md',
      'checks/b.md',
      'views/e.json',
      'calendars/g.md',
    ])
    expect(pluginLayers(ok.manifest)).toContain('story')
    const bad = parseManifest({
      ...base,
      permissions: [],
      contributes: { storyChecks: [{ id: 'x', title: 'X' }], views: ['../out.json'] },
    })
    expect(bad.ok).toBe(false)
    if (bad.ok) return
    expect(bad.errors.join('\n')).toMatch(/need "main"/)
    expect(bad.errors.join('\n')).toMatch(/must be a file inside the plugin/)
  })

  it('the example plugins check out', () => {
    for (const name of ['mystery', 'stardate', 'romance']) {
      const { raw, read } = load(name)
      const r = parseManifest(raw)
      expect(r.ok, name).toBe(true)
      if (!r.ok) continue
      const files: Record<string, string> = {}
      for (const f of ['main.js', ...storyFiles(r.manifest)]) files[f] = read(f)
      expect(checkPackage({ manifest: r.manifest, files })).toEqual([])
    }
  })
})

const ctx = (
  facts: StoryCheckInput['facts'],
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
): StoryCheckInput => ({
  scenes: [
    { id: 'S1', title: 'The Quay', book: 'B', chapter: null, index: 0, fields: {} },
    { id: 'S2', title: 'The Reveal', book: 'B', chapter: null, index: 1, fields: {} },
    { id: 'S3', title: 'Low Tide', book: 'B', chapter: null, index: 2, fields: {} },
  ],
  entries: [
    { id: 'JOSS', name: 'Joss', kind: 'character', aliases: [] },
    { id: 'ROUSSE', name: 'Rousse', kind: 'character', aliases: [] },
  ],
  facts,
  changed: { scenes: [], entries: [] },
  params: {},
  language,
})

describe('the Mystery plugin’s reveal-order check', () => {
  it('finds a clue cited before it is planted, and one never planted', async () => {
    const { raw, setup } = load('mystery')
    const t = await testPlugin(raw, setup)
    expect(t.host.registered?.storyChecks).toEqual(['reveal-order'])
    expect(t.host.registered?.views).toEqual(['clue-board'])
    const found = await t.host.runStoryCheck(
      'reveal-order',
      ctx([
        { subject: 'ROUSSE', type: 'clue', value: 'torn glove', scene: 'S3', state: 'kept' },
        { subject: 'ROUSSE', type: 'clue', value: 'Salt on the boots', scene: 'S1', state: 'kept' },
        { subject: 'JOSS', type: 'cites', value: 'Torn glove', scene: 'S2', state: 'kept' },
        { subject: 'JOSS', type: 'cites', value: 'salt on the boots', scene: 'S2', state: 'kept' },
        { subject: 'JOSS', type: 'cites', value: 'a wet ledger', scene: 'S2', state: 'kept' },
      ]),
    )
    expect(found.map((f) => f.message)).toEqual([
      'Joss cites “Torn glove” in The Reveal, before the reader finds it in Low Tide.',
      'Joss cites “a wet ledger” in The Reveal, but the book never shows it to the reader.',
    ])
    expect(found[0]!.passages.map((p) => p.scene)).toEqual(['S2', 'S3'])
  })

  it('drops findings on scenes it was not given', async () => {
    const t = await testPlugin(
      { ...base, main: 'main.js', contributes: { storyChecks: [{ id: 'x', title: 'X' }] } },
      (shiro) =>
        shiro.checks.register('x', () => [
          { key: 'a', message: 'Here', passages: [{ scene: 'S1' }] },
          { key: 'b', message: 'Elsewhere', passages: [{ scene: 'NOPE' }] },
        ]),
    )
    expect((await t.host.runStoryCheck('x', ctx([]))).map((f) => f.key)).toEqual(['a'])
  })

  it('draws the clue board from the facts it reads', async () => {
    const { raw, setup } = load('mystery')
    const t = await testPlugin(raw, setup, {
      scenes: [
        { title: 'The Quay', body: '' },
        { title: 'The Reveal', body: '' },
      ],
      services: {
        facts: async (o) =>
          o.type === 'clue'
            ? [{ subject: 'R', type: 'clue', value: 'torn glove', scene: 'scene-1', state: 'kept' }]
            : [
                {
                  subject: 'J',
                  type: 'cites',
                  value: 'torn glove',
                  scene: 'scene-2',
                  state: 'kept',
                },
              ],
        worldList: async () => [{ id: 'R', name: 'Rousse', kind: 'character' } as never],
      },
    })
    const node = (await t.host.renderView('clue-board')) as Extract<UiNode, { type: 'stack' }>
    const table = node.children[1] as Extract<UiNode, { type: 'table' }>
    expect(table.rows).toEqual([['torn glove', 'Rousse', 'The Quay', 'The Reveal']])
  })
})

describe('a calendar engine (18.1, 20.2)', () => {
  it('reads and writes stardates', async () => {
    const { raw, setup } = load('stardate')
    const t = await testPlugin(raw, setup)
    expect(await t.host.calendarParse('stardate', ['SD 4153.7', 'Day 3'])).toEqual([
      { minutes: 4153 * 1440 + 7 * 144, timed: true },
      null,
    ])
    expect(await t.host.calendarFormat('stardate', [4153 * 1440 + 7 * 144])).toEqual(['SD 4153.7'])
  })
})

describe('shiro.analysis.run (20.2)', () => {
  it('asks Shiro to run one of its analyzers on a scope', async () => {
    const asked: [string, string, string | undefined][] = []
    const t = await testPlugin(
      {
        ...base,
        main: 'main.js',
        actions: ['actions/clues.md'],
        contributes: { commands: [{ id: 'now', title: 'Now' }] },
      },
      (shiro) =>
        shiro.commands.register('now', () => shiro.analysis.run('clues', { scope: 'scene-1' })),
      {
        services: {
          runAnalysis: async (m, id, scope) => void asked.push([m.id, id, scope]),
        },
      },
    )
    await t.host.runCommand('now')
    expect(asked).toEqual([['com.example.story', 'clues', 'scene-1']])
  })
})

describe('the Romance plugin', () => {
  const SETUP = {
    template: 'romance',
    answers: { tropes: 'fake-dating' },
    promises: [
      { slot: 'beat.meet-cute', name: 'Meet cute', at: 10 },
      { slot: 'beat.first-kiss', name: 'First kiss', at: 40 },
      { slot: 'beat.grand-gesture', name: 'Grand gesture', at: 88 },
    ],
    tropes: [
      {
        id: 'fake-dating',
        name: 'Fake dating',
        expect: 'Terms said out loud.',
        cards: [{ slot: 'beat.the-deal', name: 'The deal', at: 14, promise: true }],
      },
    ],
  }
  const rows = [
    ['Meet cute', 'beat.meet-cute', 900, ['The romance']],
    ['The deal', 'beat.the-deal', 20, ['The romance']],
    ['Bakery 1', '', 500, ['The outside plot']],
    ['Bakery 2', '', 500, ['The outside plot']],
    ['Bakery 3', '', 500, ['The outside plot']],
    ['Bakery 4', '', 500, ['The outside plot']],
    ['First kiss', 'beat.first-kiss', 30, ['The romance']],
  ] as const
  const scenes = rows.map(([title, slot, , plotlines], i) => ({
    id: `S${i + 1}`,
    title,
    book: 'B',
    chapter: null,
    index: i,
    fields: { ...(slot ? { slot } : {}), plotlines: [...plotlines] },
  }))
  const services = {
    project: async () => ({
      id: 'p',
      title: 'Sugar Rush',
      type: 'novel',
      language: 'en' as const,
      words: 0,
      scenes: rows.length,
      genre: 'romance',
      plotlines: [
        { name: 'The romance', color: 'vermilion' },
        { name: 'The outside plot', color: 'moss' },
      ],
      setup: SETUP,
    }),
    outline: async () =>
      rows.map(([title, slot, words, plotlines], i) => ({
        id: `S${i + 1}`,
        title,
        chapter: `Chapter ${i + 1}`,
        chapterId: `C${i + 1}`,
        n: i + 1,
        words,
        locked: false,
        ...(slot ? { slot } : {}),
        plotlines: [...plotlines],
        values: { tension: i + 1 },
      })),
    scene: async (id: string) => ({
      id,
      title: 'The deal',
      body: '',
      meta: {
        synopsis: 'They agree to pretend.',
        tips: [
          { text: 'Readers expect: the rules, said out loud.', done: true },
          { text: 'Trap: a deal no sane person would take.' },
          { text: 'Why now?', answer: 'The wedding is on Saturday.' },
        ],
      },
    }),
  }

  it('keeps the reader’s contract: a promise missing, one far from where readers look for it', async () => {
    const { raw, setup } = load('romance')
    const t = await testPlugin(raw, setup, { services })
    expect(t.host.registered?.storyChecks).toEqual(['reader-contract', 'romance-offstage'])
    const ctx = { ...context(), scenes }
    const found = await t.host.runStoryCheck('reader-contract', ctx)
    expect(found.map((f) => f.message)).toEqual([
      '“First kiss” falls 100% of the way in; its readers look for it around 40%.',
      'The book promised its readers “Grand gesture”, around 88% of the way in, and no scene holds it now.',
    ])
    const off = await t.host.runStoryCheck('romance-offstage', ctx)
    expect(off.map((f) => f.message)).toEqual([
      '4 scenes in a row without “The romance”, from Bakery 1 to Bakery 4. Romance readers are waiting for the couple.',
    ])
  })

  it('tells Ask Shiro the next beat to write, the contract and the tropes', async () => {
    const { raw, setup } = load('romance')
    const t = await testPlugin(raw, setup, { services })
    const next = (await t.host.runTool('next-beat', {})) as Record<string, unknown>
    expect(next).toMatchObject({ title: 'The deal', promised: false })
    expect(next.aim).toBe('They agree to pretend.')
    expect(next.guidance).toEqual([
      'Trap: a deal no sane person would take.',
      'Why now? The wedding is on Saturday.',
    ])
    const c = (await t.host.runTool('contract', {})) as { promises: { written: boolean }[] }
    expect(c.promises.map((p) => p.written)).toEqual([true, false, false])
    const tr = (await t.host.runTool('tropes', {})) as {
      tropes: { scenes: { scene: { title: string } | null; written: boolean }[] }[]
    }
    expect(tr.tropes[0]!.scenes[0]).toMatchObject({ scene: { title: 'The deal' }, written: false })
  })

  it('draws the Chemistry chart and the Trope deck', async () => {
    const { raw, setup } = load('romance')
    const t = await testPlugin(raw, setup, {
      services: { ...services, facts: async () => [], worldList: async () => [] },
    })
    const chem = (await t.host.renderView('chemistry')) as Extract<UiNode, { type: 'stack' }>
    expect(chem.type).toBe('stack')
    const deck = JSON.stringify(await t.host.renderView('trope-deck'))
    expect(deck).toContain('Fake dating')
    expect(deck).toContain('to write, Chapter 2')
  })
})

function context(): StoryCheckInput {
  return {
    scenes: [],
    entries: [],
    facts: [],
    changed: { scenes: [], entries: [] },
    params: {},
    language: 'en',
  }
}
