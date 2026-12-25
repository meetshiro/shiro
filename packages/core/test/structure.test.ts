import { describe, expect, it } from 'vitest'
import type { Collection } from '../src'
import {
  dailyTarget,
  mergeDays,
  onTrack,
  readActivity,
  findInVault,
  fold,
  matchesFilter,
  MemoryFs,
  replaceAllInVault,
  replaceIn,
  saveLabels,
  saveStatuses,
  sceneInfo,
  searchVault,
  occurrenceIn,
  foldMapped,
  statusesFor,
  streak,
  forecast,
  labelsFor,
  moveInFilter,
  valueUse,
  addLabels,
  vaultLabels,
  Vault,
  writingDaysBetween,
} from '../src'

const scene = (id: string, body: string, extra = '') =>
  `---\nid: ${id}\ntype: scene\n${extra}---\n\n${body}\n`

async function book() {
  return Vault.open(
    new MemoryFs({
      '.shiro/project.json': JSON.stringify({
        id: 'P',
        title: 'Salt',
        type: 'novel',
        language: 'en',
        schema: 1,
      }),
      'Manuscript/01 Chapter 1/01 Salt Flats.md': scene(
        'A',
        'The flats ran white. Mara walked.',
        'pov: "[[Mara]]"\ncast: ["[[Rousse]]"]\nlocation: "[[Île Basse]]"\nstatus: First draft\nlabel: Main plot\nsynopsis: Mara leaves the island.\n',
      ),
      'Manuscript/01 Chapter 1/02 The Ferry.md': scene(
        'B',
        'Rousse said nothing. The ferry, the ferry.',
        'pov: "[[Rousse]]"\nmentioned: ["[[Mara]]"]\n',
      ),
      'Manuscript/02 Chapter 2/01 Harbour.md': scene('C', 'Élise’s lamp swung over the harbour.'),
      'Notes/Ideas.md': '---\nid: N\ntype: note\n---\n\nA ferry that sinks?\n',
    }),
  )
}

describe('scene metadata', () => {
  it('reads links, cast with the POV first, and place', async () => {
    const v = await book()
    const info = sceneInfo(v.node('A')!)
    expect(info).toMatchObject({
      pov: 'Mara',
      cast: ['Mara', 'Rousse'],
      location: 'Île Basse',
      status: 'First draft',
      label: 'Main plot',
    })
    expect(sceneInfo(v.node('B')!).mentioned).toEqual(['Mara'])
  })

  it('updates front matter without touching the text', async () => {
    const v = await book()
    await v.updateMeta('A', { status: 'Revised', label: undefined })
    const doc = await v.readScene('A')
    expect(doc.data.status).toBe('Revised')
    expect(doc.data.label).toBeUndefined()
    expect(doc.body.trim()).toBe('The flats ran white. Mara walked.')
  })

  it('starts new scenes with the first status in the project language', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, {
      title: 'T',
      type: 'novel',
      language: 'fr',
      starter: { chapter: 'C', scene: 'S' },
    })
    expect(v.scenes()[0]!.meta.status).toBe('À faire')
    expect(statusesFor(v.project)).toContain('Premier jet')
  })
})

describe('labels and statuses', () => {
  it('adds, recolours and reorders labels in project.json', async () => {
    const v = await book()
    const next = [{ name: 'Mystery', color: 'indigo' as const }, ...vaultLabels(v)]
    next[1] = { ...next[1]!, color: 'ochre' }
    expect(await saveLabels(v, next)).toBe(0)
    expect(labelsFor(v.project)).toEqual(next)
    expect(JSON.parse(await v.fs.read('.shiro/project.json')).labels).toEqual(next)
    expect(v.node('A')!.meta.label).toBe('Main plot')
  })

  it('renames a label in every scene and smart collection', async () => {
    const v = await book()
    await v.saveCollections([
      { id: 'c1', name: 'Plot', kind: 'smart', filter: { label: ['Main plot'], pov: ['Mara'] } },
    ])
    const next = vaultLabels(v).map((l) => (l.name === 'Main plot' ? { ...l, name: 'A plot' } : l))
    expect(await saveLabels(v, next, { 'Main plot': 'A plot' })).toBe(1)
    expect(v.node('A')!.meta.label).toBe('A plot')
    expect((await v.readScene('A')).body.trim()).toBe('The flats ran white. Mara walked.')
    expect(await v.readCollections()).toEqual([
      { id: 'c1', name: 'Plot', kind: 'smart', filter: { label: ['A plot'], pov: ['Mara'] } },
    ])
  })

  it('moves the scenes of a deleted status to another, or clears it', async () => {
    const v = await book()
    await v.updateMeta('B', { status: 'First draft' })
    expect(valueUse(v, 'status').get('First draft')).toBe(2)
    expect(await saveStatuses(v, ['To do', 'Revised', 'Final'], { 'First draft': 'Revised' })).toBe(
      2,
    )
    expect(v.node('A')!.meta.status).toBe('Revised')
    expect(v.node('B')!.meta.status).toBe('Revised')
    await saveStatuses(v, ['To do', 'Final'], { Revised: null })
    expect(v.node('A')!.meta.status).toBeUndefined()
    expect(v.project.statuses).toEqual(['To do', 'Final'])
  })

  it('keeps at least one status, and lets a project have no labels', async () => {
    const v = await book()
    await expect(saveStatuses(v, [])).rejects.toThrow()
    await saveLabels(v, [])
    expect(v.project.labels).toEqual([])
    expect(labelsFor(v.project, valueUse(v, 'label'))).toEqual([])
    expect(vaultLabels(v)).toEqual([])
  })

  it('follows moves in a filter', () => {
    const f = { label: ['Subplot', 'Backstory', 'Main plot'], pov: ['Mara'] }
    expect(moveInFilter(f, 'label', { Subplot: 'Main plot', Backstory: null })).toEqual({
      label: ['Main plot'],
      pov: ['Mara'],
    })
    expect(moveInFilter({ label: ['Subplot'] }, 'label', { Subplot: null })).toEqual({
      label: undefined,
    })
  })
})

describe('filters', () => {
  it('match status, label, POV, cast and place', async () => {
    const v = await book()
    const a = v.node('A')!
    const b = v.node('B')!
    expect(matchesFilter(a, { pov: ['Mara'] })).toBe(true)
    expect(matchesFilter(b, { pov: ['Mara'] })).toBe(false)
    expect(matchesFilter(a, { with: ['Mara', 'Rousse'] })).toBe(true)
    expect(matchesFilter(b, { with: ['Mara'] })).toBe(true)
    expect(
      matchesFilter(a, { where: ['Île Basse'], status: ['First draft'], label: ['Main plot'] }),
    ).toBe(true)
    expect(matchesFilter(a, { text: 'ISLAND' })).toBe(true)
  })

  it('collections round-trip through .shiro/collections.json', async () => {
    const v = await book()
    await v.saveCollections([{ id: 'c1', name: 'Mara', kind: 'smart', filter: { pov: ['Mara'] } }])
    expect(await v.readCollections()).toEqual([
      { id: 'c1', name: 'Mara', kind: 'smart', filter: { pov: ['Mara'] } },
    ])
  })
})

describe('search', () => {
  it('ignores case, accents and apostrophe style, titles first', async () => {
    const v = await book()
    expect(fold('Élise’s')).toBe("elise's")
    const hits = searchVault(v, 'ferry')
    expect(hits.map((h) => h.id)).toEqual(['B', 'N'])
    expect(hits[0]!.match).toBe('title')
    const text = searchVault(v, "elise's lamp")[0]!
    expect(text.match).toBe('text')
    expect(text.snippet.slice(text.at, text.at + text.length)).toBe('Élise’s lamp')
  })

  it('shows a hit in the text as it reads, not its Markdown', async () => {
    const body =
      '# Arrival\n\n<u>Mara reached the harbour as the storm broke.</u> Rain came in *sideways* off [[Port Laurent|the port]].'
    const v = await Vault.open(
      new MemoryFs({
        '.shiro/project.json': JSON.stringify({ id: 'P', title: 'Salt', schema: 1 }),
        'Manuscript/01 Chapter 1/01 Harbour.md': scene('A', body),
      }),
    )
    const hit = searchVault(v, 'storm')[0]!
    expect(hit.snippet.trim()).toBe(
      'Arrival Mara reached the harbour as the storm broke. Rain came in sideways off the port.',
    )
    expect(hit.snippet.slice(hit.at, hit.at + hit.length)).toBe('storm')
    // Where it sits in the Markdown is kept, to open the scene on it.
    expect(hit.offset).toBe(body.indexOf('storm'))
    // Cut on both sides, far from either end of a long paragraph.
    const long = `${'Tide. '.repeat(100)}<u>Then the **needle** fell</u>. ${'Salt. '.repeat(100)}`
    const w = await Vault.open(
      new MemoryFs({
        '.shiro/project.json': JSON.stringify({ id: 'P', title: 'Salt', schema: 1 }),
        'Manuscript/01 Chapter 1/01 Harbour.md': scene('A', long),
      }),
    )
    const far = searchVault(w, 'needle')[0]!
    expect(far.snippet).toMatch(/^…[^<*]*Tide\. Then the needle fell\. Salt\.[^<*]*…$/)
    expect(far.snippet.slice(far.at, far.at + far.length)).toBe('needle')
    expect(far.offset).toBe(long.indexOf('needle'))
  })

  it('knows which occurrence a hit is, on the text as it reads', () => {
    // The first "dawn" is a link's address, which the writer never reads.
    const md = '[light](dawn.html) and *Dawn*, then **dawn** again.'
    expect(occurrenceIn(md, 'dawn', md.indexOf('Dawn'))).toBe(0)
    expect(occurrenceIn(md, 'DAWN', md.lastIndexOf('dawn'))).toBe(1)
    expect(occurrenceIn('Élise and elise.', 'elise', 10)).toBe(1)
    expect(foldMapped('“Éa”')).toEqual({ text: '"ea"', map: [0, 1, 2, 3] })
  })

  it('searches 300,000 words in under 300 ms', async () => {
    const files: Record<string, string> = {
      '.shiro/project.json': JSON.stringify({
        id: 'P',
        title: 'Big',
        type: 'novel',
        language: 'en',
        schema: 1,
      }),
    }
    const para =
      'The tide came in over the flats and the lamps along the quay swung on their chains. '.repeat(
        40,
      )
    for (let c = 1; c <= 50; c++)
      for (let s = 1; s <= 10; s++)
        files[
          `Manuscript/${String(c).padStart(2, '0')} Chapter/${String(s).padStart(2, '0')} Scene.md`
        ] = scene(`S${c}-${s}`, `${para}${c === 50 && s === 10 ? ' Needle.' : ''}`)
    const v = await Vault.open(new MemoryFs(files))
    expect(v.words).toBeGreaterThan(300_000)
    const t = performance.now()
    const hits = searchVault(v, 'needle')
    expect(performance.now() - t).toBeLessThan(300)
    expect(hits).toHaveLength(1)
  })
})

describe('find and replace', () => {
  it('finds whole words with case and scope', async () => {
    const v = await book()
    expect(findInVault(v, { query: 'the' }).flatMap((r) => r.matches).length).toBe(4)
    expect(
      findInVault(v, { query: 'the', caseSensitive: true }).flatMap((r) => r.matches).length,
    ).toBe(2)
    expect(findInVault(v, { query: 'ferry', scope: { kind: 'all' } }).map((r) => r.id)).toEqual([
      'B',
      'N',
    ])
    expect(findInVault(v, { query: 'ferry' }).map((r) => r.id)).toEqual(['B'])
    expect(findInVault(v, { query: 'flat', wholeWord: true })).toEqual([])
    expect(findInVault(v, { query: '(', regex: true })).toEqual([])
  })

  it('replaces one match or all of them, with a snapshot first', async () => {
    const v = await book()
    expect(replaceIn('a ferry, a ferry', { query: 'ferry' }, 'boat', { from: 11, to: 16 })).toBe(
      'a ferry, a boat',
    )
    expect(replaceIn('Mara Joss', { query: '(\\w+) (\\w+)', regex: true }, '$2 $1')).toBe(
      'Joss Mara',
    )
    expect(replaceIn('cost', { query: 'cost' }, '$5')).toBe('$5')
    const n = await replaceAllInVault(
      v,
      { query: 'ferry', scope: { kind: 'all' } },
      'boat',
      'Before replace',
    )
    expect(n).toBe(3)
    expect(v.bodyOf('B')).toContain('The boat, the boat.')
    expect((await v.listSnapshots('B'))[0]!.name).toBe('Before replace')
  })
})

describe('goals', () => {
  it('spreads the words left over the writing days left', () => {
    expect(writingDaysBetween('2026-10-26', '2026-11-01', [1, 2, 3, 4, 5])).toBe(5)
    expect(dailyTarget({ target: 10_000, deadline: '2026-10-31' }, 6_000, '2026-10-28')).toBe(1000)
    // Words written today count toward today's target, not against it.
    expect(dailyTarget({ target: 10_000, deadline: '2026-10-31' }, 6_500, '2026-10-28', 500)).toBe(
      1000,
    )
    expect(dailyTarget({ daily: 500 }, 0, '2026-10-28')).toBe(500)
    expect(dailyTarget(undefined, 0, '2026-10-28')).toBe(0)
    expect(dailyTarget({ target: 90_000 }, 0, '2026-10-28')).toBe(0)
  })

  it('keeps the writer’s own words per day over the deadline’s when they chose it', () => {
    const g = { target: 10_000, deadline: '2026-10-31', daily: 400 }
    // A number left from before the deadline was set: the deadline still decides.
    expect(dailyTarget(g, 6_000, '2026-10-28')).toBe(1000)
    expect(dailyTarget({ ...g, ownDaily: true }, 6_000, '2026-10-28')).toBe(400)
    // Chosen but emptied: back to the deadline.
    expect(dailyTarget({ ...g, daily: undefined, ownDaily: true }, 6_000, '2026-10-28')).toBe(1000)
  })

  it('counts a streak ending today or yesterday', () => {
    const days = {
      '2026-10-25': { added: 10, removed: 0 },
      '2026-10-26': { added: 5, removed: 0 },
      '2026-10-27': { added: 1, removed: 0 },
    }
    expect(streak(days, '2026-10-28')).toBe(3)
    expect(streak({ ...days, '2026-10-28': { added: 3, removed: 0 } }, '2026-10-28')).toBe(4)
    expect(streak(days, '2026-10-30')).toBe(0)
  })

  it('lets rest days pass without breaking the streak', () => {
    // 2026-10-24 and 25 are a Saturday and a Sunday; the writer writes Monday to Friday.
    const weekdays = [1, 2, 3, 4, 5]
    const days = {
      '2026-10-22': { added: 10, removed: 0 },
      '2026-10-23': { added: 10, removed: 0 },
      '2026-10-26': { added: 10, removed: 0 },
    }
    expect(streak(days, '2026-10-26')).toBe(1)
    expect(streak(days, '2026-10-26', weekdays)).toBe(3)
    // Words on a rest day count.
    expect(
      streak({ ...days, '2026-10-25': { added: 5, removed: 0 } }, '2026-10-26', weekdays),
    ).toBe(4)
    // A missed writing day still ends it.
    expect(streak(days, '2026-10-28', weekdays)).toBe(0)
    // Sunday with nothing written yet: Saturday rests, Friday counts.
    expect(streak(days, '2026-10-25', weekdays)).toBe(2)
  })
})

describe('home activity', () => {
  it('remembers where the writer stopped', async () => {
    const v = await book()
    await v.saveScene(
      'A',
      'The flats ran white. Mara walked.\n\nShe did not look back. *Not once.*',
    )
    const s = await Vault.readSummary(v.fs)
    expect(s?.last).toEqual({
      id: 'A',
      scene: 'Salt Flats',
      chapter: 'Chapter 1',
      line: 'Not once.',
    })
    const a = await readActivity(v.fs)
    expect(a.summary?.words).toBe(v.words)
  })

  it('merges days and judges deadlines', () => {
    expect(mergeDays([{ d: { added: 1, removed: 0 } }, { d: { added: 2, removed: 1 } }])).toEqual({
      d: { added: 3, removed: 1 },
    })
    const g = { target: 10_000, deadline: '2026-12-31' }
    expect(onTrack(g, 5_000, '2026-01-01', '2026-07-01')).toBe(true)
    expect(onTrack(g, 2_000, '2026-01-01', '2026-07-01')).toBe(false)
  })
})

describe('forecast', () => {
  // Monday 2026-10-26; the writer wrote 500 words a day on the ten weekdays before it.
  const days: Record<string, { added: number; removed: number }> = {}
  for (const d of ['12', '13', '14', '15', '16', '19', '20', '21', '22', '23'])
    days[`2026-10-${d}`] = { added: 600, removed: 100 }
  const weekdays = [1, 2, 3, 4, 5]

  it('needs a target', () => {
    expect(forecast({ daily: 500 }, 0, days, '2026-10-26')).toBeNull()
  })

  it('finds the finish at the pace of the last two weeks, on writing days only', () => {
    const f = forecast(
      { target: 10_000, deadline: '2026-11-13', writingDays: weekdays },
      7_000,
      days,
      '2026-10-26',
    )!
    expect(f.pace).toBe(500)
    // 3,000 words left at 500 a weekday: six weekdays, today included, ends Monday 2 November.
    expect(f.finish).toBe('2026-11-02')
    expect(f.ahead).toBe(11)
    expect(f.plan).toHaveLength(14)
    // 3,000 words over the fifteen weekdays to the deadline.
    expect(f.plan[0]).toEqual({ day: '2026-10-26', rest: false, words: 200 })
    expect(f.plan[5]).toEqual({ day: '2026-10-31', rest: true, words: 0 })
  })

  it('says how late the book will be', () => {
    const f = forecast({ target: 20_000, deadline: '2026-11-06' }, 7_000, days, '2026-10-26')!
    // Every day is a writing day: 5,000 over fourteen days is about 357 a day.
    expect(f.pace).toBe(357)
    expect(f.ahead).toBeLessThan(0)
  })

  it('has no finish at no pace, or once the target is reached', () => {
    expect(forecast({ target: 10_000 }, 7_000, {}, '2026-10-26')!.finish).toBeNull()
    expect(forecast({ target: 5_000 }, 7_000, days, '2026-10-26')!.finish).toBeNull()
  })
})

const smartLabels = (cs: Collection[]) => (cs[0]?.kind === 'smart' ? cs[0].filter.label : 'none')

describe('labels are the writer’s own', () => {
  it('starts a new project, in either language, with no labels', async () => {
    for (const language of ['en', 'fr'] as const) {
      const v = await Vault.create(new MemoryFs(), { title: 'T', type: 'non-fiction', language })
      expect(v.project.labels).toEqual([])
      expect(vaultLabels(v)).toEqual([])
      expect(JSON.parse(await v.fs.read('.shiro/project.json')).labels).toEqual([])
    }
  })

  it('keeps an empty list empty, whatever the scenes use', async () => {
    const v = await book()
    await saveLabels(v, [])
    expect(v.node('A')!.meta.label).toBe('Main plot')
    expect(vaultLabels(v)).toEqual([])
  })

  it('shows an older project only the old default labels its scenes use, with their colours', async () => {
    const v = await book()
    await v.updateMeta('B', { label: 'Backstory' })
    await v.updateMeta('C', { label: 'Mystery' })
    const before = await v.fs.read('.shiro/project.json')
    expect(vaultLabels(v)).toEqual([
      { name: 'Main plot', color: 'moss' },
      { name: 'Backstory', color: 'plum' },
    ])
    // Reading writes nothing; the first edit saves the list as shown.
    expect(await v.fs.read('.shiro/project.json')).toBe(before)
    expect(labelsFor(v.project)).toEqual([])
    await saveLabels(v, [...vaultLabels(v), { name: 'Mystery', color: 'indigo' }])
    expect(
      JSON.parse(await v.fs.read('.shiro/project.json')).labels.map(
        (l: { name: string }) => l.name,
      ),
    ).toEqual(['Main plot', 'Backstory', 'Mystery'])
  })

  it('creates, renames, recolours, reorders and deletes, and scenes and collections follow', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'T',
      type: 'novel',
      language: 'en',
      starter: { chapter: 'C', scene: 'S' },
    })
    const id = v.scenes()[0]!.id
    expect(await addLabels(v, ['Thread', 'thread', 'Essay'])).toEqual([
      { name: 'Thread', color: 'vermilion' },
      { name: 'Essay', color: 'ochre' },
    ])
    await v.updateMeta(id, { label: 'Thread' })
    await v.saveCollections([
      { id: 'c', name: 'T', kind: 'smart', filter: { label: ['Thread', 'Essay'] } },
    ])

    // Rename and recolour.
    expect(
      await saveLabels(
        v,
        [
          { name: 'Line', color: 'indigo' },
          { name: 'Essay', color: 'ochre' },
        ],
        {
          Thread: 'Line',
        },
      ),
    ).toBe(1)
    expect(v.node(id)!.meta.label).toBe('Line')
    expect(smartLabels(await v.readCollections())).toEqual(['Line', 'Essay'])

    // Reorder.
    await saveLabels(v, [
      { name: 'Essay', color: 'ochre' },
      { name: 'Line', color: 'indigo' },
    ])
    expect(vaultLabels(v).map((l) => l.name)).toEqual(['Essay', 'Line'])

    // Delete a label in use: its scenes have none, and filters drop it.
    expect(await saveLabels(v, [{ name: 'Essay', color: 'ochre' }], { Line: null })).toBe(1)
    expect(v.node(id)!.meta.label).toBeUndefined()
    expect(smartLabels(await v.readCollections())).toEqual(['Essay'])
    await saveLabels(v, [], { Essay: null })
    expect(smartLabels(await v.readCollections())).toBeUndefined()
    expect(vaultLabels(v)).toEqual([])
  })
})
