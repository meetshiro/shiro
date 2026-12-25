import { describe, expect, it } from 'vitest'
import {
  BUILTIN_CHECKS,
  buildStoryData,
  continuityFindings,
  findingId,
  MemoryFs,
  parseCheck,
  readFindings,
  runChecks,
  trackersIn,
  Vault,
  World,
  type StoryEntry,
} from '../src'

const scene = (id: string, meta: string, body = 'Text.') =>
  `---\nid: ${id}\ntype: scene\n${meta}---\n\n${body}\n`

async function vault(id: string, scenes: Record<string, string>) {
  return Vault.open(
    new MemoryFs({
      '.shiro/project.json': JSON.stringify({ id, title: id, type: 'novel', language: 'en' }),
      ...scenes,
    }),
  )
}

async function world() {
  const w = await World.open(new MemoryFs(), 'World')
  await w.create('character', 'Mara Vey', { aliases: ['Mara'], age: { 1: 27, 2: 25 } })
  await w.create('character', 'Elin', { life: { 1: 'alive', 2: 'dead' } })
  await w.create('character', 'Oren', {
    life: [{ value: 'alive' }, { value: 'dead', from: 'C2' }],
  })
  return w
}
const entries = (w: World): StoryEntry[] =>
  w.list().map((e) => ({ id: e.id, name: e.name, kind: e.kind, aliases: e.aliases, data: e.data }))

describe('today’s continuity checks as templates', () => {
  it('keep today’s finding ids, so dismissals in continuity.json still hold', async () => {
    const w = await world()
    const one = await vault('B1', {
      'Manuscript/01 One/01 A.md': scene(
        'A1',
        'pov: "[[Mara]]"\nlocation: "[[Harbour]]"\nstory_time: Day 3, dusk\n',
      ),
      'Manuscript/01 One/02 B.md': scene(
        'A2',
        'cast: ["[[Mara Vey]]"]\nlocation: "[[Inn]]"\nstory_time: Day 3, dusk\n',
      ),
    })
    const two = await vault('B2', {
      'Manuscript/01 One/01 A.md': scene('B1S', 'cast: ["[[Elin]]"]\n'),
    })
    const three = await vault('B3', {
      'Manuscript/01 One/01 A.md': scene('C1S', 'cast: ["[[Elin]]"]\n'),
    })
    const d = buildStoryData({
      books: [{ vault: one }, { vault: two }, { vault: three }],
      entries: entries(w),
      types: [],
    })
    const found = runChecks(d, BUILTIN_CHECKS)
    const old = [
      ...continuityFindings(one.scenes(), w, 1),
      ...continuityFindings(three.scenes(), w, 3),
    ].map((f) => f.id)
    for (const id of old) expect(found.map((f) => f.id)).toContain(id)
    expect(found.find((f) => f.check === 'one-place')?.message).toBe(
      'Mara Vey is in Harbour and in Inn at Day 3, dusk.',
    )
    expect(found.find((f) => f.check === 'only-up')?.message).toBe(
      'Mara Vey is 27 in book 1 and 25 in book 2.',
    )
    // Elin dies in book 2: on stage in book 3 is found, in book 2 is not.
    const deaths = found.filter((f) => f.check === 'not-after-death')
    expect(deaths.map((f) => f.passages[0]!.scene)).toEqual(['C1S'])
    // French, with the project's language.
    expect(
      runChecks(d, BUILTIN_CHECKS, { lang: 'fr' }).find((f) => f.check === 'one-place')?.message,
    ).toBe('Mara Vey est à Harbour et à Inn à Day 3, dusk.')
  })

  it('a death from a scene: on stage after that scene, in story order', async () => {
    const w = await world()
    const v = await vault('B1', {
      'Manuscript/01 One/01 A.md': scene('C1', 'cast: ["[[Oren]]"]\n'),
      'Manuscript/01 One/02 B.md': scene('C2', 'cast: ["[[Oren]]"]\n'),
      'Manuscript/01 One/03 C.md': scene('C3', 'cast: ["[[Oren]]"]\n'),
    })
    const d = buildStoryData({ books: [{ vault: v }], entries: entries(w), types: [] })
    const f = runChecks(d, BUILTIN_CHECKS).filter((x) => x.check === 'not-after-death')
    expect(f.map((x) => x.passages.map((p) => p.scene))).toEqual([['C3']])
    // Turned off in this project, it finds nothing; its severity can change.
    expect(
      runChecks(d, BUILTIN_CHECKS, { prefs: { 'not-after-death': { on: false } } }).filter(
        (x) => x.check === 'not-after-death',
      ),
    ).toEqual([])
    expect(
      runChecks(d, BUILTIN_CHECKS, { prefs: { 'not-after-death': { severity: 'note' } } }).find(
        (x) => x.check === 'not-after-death',
      )?.severity,
    ).toBe('note')
  })

  it('reads continuity.json once into findings.json, dismissals and AI findings by id', async () => {
    const fs = new MemoryFs({
      '.shiro/continuity.json': JSON.stringify({
        dismissed: ['abc'],
        found: [
          {
            id: 't1',
            kind: 'text',
            message: 'The door was red.',
            passages: [{ scene: 'S', title: 'S' }],
          },
        ],
      }),
    })
    const r = await readFindings(fs)
    expect(r.moved).toBe(true)
    expect(Object.keys(r.file.dismissed)).toEqual(['abc'])
    expect(r.file.results['continuity-text']!.findings[0]).toMatchObject({
      id: 't1',
      check: 'continuity-text',
      by: 'ai',
    })
  })
})

describe('query checks and the other templates', () => {
  async function data() {
    const w = await world()
    await w.create('character', 'Rook', { mana: [{ value: 5 }, { value: -2, from: 'D2' }] })
    const v = await vault('B1', {
      'Manuscript/01 One/01 A.md': scene(
        'D1',
        'status: Final\npov: "[[Mara]]"\nstory_time: Day 2\n',
      ),
      'Manuscript/01 One/02 B.md': scene(
        'D2',
        'status: Final\ncast: ["[[Mara]]", "[[Oren]]"]\nstory_time: Day 1\n',
      ),
    })
    return buildStoryData({ books: [{ vault: v }], entries: entries(w), types: [] })
  }

  it('for a query, expect a condition of each item, with the message from its paths', async () => {
    const d = await data()
    const check = parseCheck(
      {
        id: 'final-has-pov',
        kind: 'check',
        title: 'Final scenes have a POV',
        severity: 'warning',
        for: 'scenes where status = "Final"',
        expect: 'pov is not empty',
        message: '{{title}} is marked Final but has no POV.',
      },
      { d },
    )!
    const f = runChecks(d, [check])
    expect(f).toHaveLength(1)
    expect(f[0]).toMatchObject({
      check: 'final-has-pov',
      message: 'B is marked Final but has no POV.',
      passages: [{ scene: 'D2' }],
    })
    expect(f[0]!.id).toBe(findingId('final-has-pov', 'D2'))
    const count = parseCheck(
      {
        id: 'few',
        title: 'At most one Final scene',
        for: 'scenes where status = "Final"',
        expect: 'count <= 1',
      },
      { d },
    )!
    expect(runChecks(d, [count])).toHaveLength(1)
  })

  it('within, time-forward, apart and at-most', async () => {
    const d = await data()
    const checks = [
      parseCheck({ id: 'mana', template: 'within', fact: 'mana', min: 0 })!,
      parseCheck({ id: 'forward', template: 'time-forward' })!,
      parseCheck({ id: 'apart', template: 'apart', a: 'Mara', b: 'Oren' })!,
      parseCheck({ id: 'pov', template: 'at-most', query: 'scenes show list pov', n: 0 })!,
    ]
    const f = runChecks(d, checks)
    expect(f.find((x) => x.check === 'mana')?.message).toBe('Rook’s mana is -2, below 0.')
    expect(f.find((x) => x.check === 'forward')?.passages.map((p) => p.scene)).toEqual(['D1', 'D2'])
    expect(f.find((x) => x.check === 'apart')?.passages.map((p) => p.scene)).toEqual(['D2'])
    expect(f.filter((x) => x.check === 'pov')).toHaveLength(1)
  })

  it('time-forward leaves out every frame that exempts time, and still reads around it', async () => {
    const forward = parseCheck({ id: 'forward', template: 'time-forward' })!
    const found = async (...scenes: [id: string, meta: string][]) => {
      const files = Object.fromEntries(
        scenes.map(([id, meta], i) => [`Manuscript/01 One/0${i + 1} ${id}.md`, scene(id, meta)]),
      )
      const d = buildStoryData({
        books: [{ vault: await vault('B1', files) }],
        entries: [],
        types: [],
      })
      return runChecks(d, [forward]).map((x) => x.passages.map((p) => p.scene))
    }
    // No frame: the book opens on Day 9, then goes back to Day 1.
    expect(await found(['A', 'story_time: Day 9\n'], ['B', 'story_time: Day 1\n'])).toEqual([
      ['A', 'B'],
    ])
    // The opening is a flash-forward: read early, set late, and the story starts after it.
    expect(
      await found(
        ['A', 'story_time: Day 9\nframe: flash-forward\n'],
        ['B', 'story_time: Day 1\n'],
        ['C', 'story_time: Day 2\n'],
      ),
    ).toEqual([])
    // A flashback still clears it, as picked in the panel or typed by hand in French.
    for (const frame of ['flashback', 'Flash back', 'Retour en arrière'])
      expect(
        await found(
          ['A', 'story_time: Day 9\n'],
          ['B', `story_time: Day 1\nframe: ${frame}\n`],
          ['C', 'story_time: Day 10\n'],
        ),
      ).toEqual([])
    // A frame clears its own scene only: the story around a flash-forward is still read in
    // order, from the scene before it to the scene after it.
    expect(
      await found(
        ['A', 'story_time: Day 5\n'],
        ['B', 'story_time: Day 9\nframe: flash-forward\n'],
        ['C', 'story_time: Day 2\n'],
      ),
    ).toEqual([['A', 'C']])
    // A frame that says nothing about time (a dream) clears nothing here.
    expect(
      await found(['A', 'story_time: Day 9\n'], ['B', 'story_time: Day 1\nframe: dream\n']),
    ).toEqual([['A', 'B']])
  })
})

describe('trackersIn', () => {
  it('lists the trackers among action files, by their id, with a file name as a fallback', () => {
    const files = {
      'mana.md': '---\nid: mana\nkind: tracker\ntitle: Mana\ntitle_fr: Mana noire\n---\n',
      'wounds.md': '---\nkind: tracker\ntitle: Wounds\n---\n',
      'rule.md': '---\nid: rule\nkind: check\ntitle: A check\n---\n',
      'broken.md': '---\n: : :\n---\n',
    }
    expect(trackersIn(files)).toEqual([
      { id: 'mana', title: 'Mana', titleFr: 'Mana noire' },
      { id: 'wounds', title: 'Wounds' },
    ])
  })
})

describe('the built-in checks on a long book with a large cast', () => {
  /** `count` characters and as many scenes, each scene with a POV and three more in its cast. */
  async function story(count: number, firstNamesOnly: boolean) {
    const name = (i: number) =>
      firstNamesOnly ? `First${i % count}` : `First${i % count} Last${i % count}`
    const scenes: Record<string, string> = {}
    for (let i = 0; i < count; i++) {
      const cast = [1, 2, 3].map((k) => `"[[${name(i + k)}]]"`).join(', ')
      scenes[`Manuscript/01 A/${String(i + 1).padStart(4, '0')} s${i}.md`] = scene(
        `S${i}`,
        `pov: "[[${name(i)}]]"\ncast: [${cast}]\n`,
      )
    }
    const entries: StoryEntry[] = Array.from({ length: count }, (_, i) => ({
      id: `e${i}`,
      name: `First${i} Last${i}`,
      kind: 'character',
      aliases: [`The ${i}`],
      data: i === 0 ? { born: '1900-01-01' } : {},
    }))
    return buildStoryData({ books: [{ vault: await vault('Salt', scenes) }], entries, types: [] })
  }
  const timed = (run: () => unknown) => {
    const t0 = performance.now()
    run()
    return performance.now() - t0
  }

  // Before, 150 characters in 150 scenes took 4.6 s, and 100 named by first name 91 s, on every
  // change. Both now take a few milliseconds; the bound leaves room for a busy machine.
  it('run in well under a second', async () => {
    const d = await story(150, false)
    expect(timed(() => runChecks(d, BUILTIN_CHECKS))).toBeLessThan(1500)
  })

  it('run as fast when scenes name their cast by first name', async () => {
    const d = await story(100, true)
    expect(timed(() => runChecks(d, BUILTIN_CHECKS))).toBeLessThan(1500)
  })
})
