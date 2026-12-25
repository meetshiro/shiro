import { describe, expect, it } from 'vitest'
import {
  formatStoryTime,
  MemoryFs,
  moveBeat,
  parseDuration,
  parseStoryTime,
  plotGrid,
  savePlotlines,
  chronology,
  gapOf,
  seriesChronology,
  setBeat,
  setStoryTime,
  shiftStoryTime,
  storyTimeBetween,
  timeline,
  Vault,
} from '../src'

const scene = (id: string, extra = '') => `---\nid: ${id}\ntype: scene\n${extra}---\n\nText.\n`

async function book(language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') {
  return Vault.open(
    new MemoryFs({
      '.shiro/project.json': JSON.stringify({
        id: 'P',
        title: 'Salt',
        type: 'novel',
        language,
        schema: 1,
      }),
      'Manuscript/01 One/01 Flats.md': scene(
        'A',
        'pov: "[[Mara]]"\ncast: ["[[Rousse]]"]\nlocation: "[[Harbour]]"\nstory_time: 1912-04-14 22:00\nduration: 2h\nplotlines: [Main plot]\nbeats:\n  Main plot: The storm cuts the island off.\n',
      ),
      'Manuscript/01 One/02 Ferry.md': scene(
        'B',
        'pov: "[[Rousse]]"\nlocation: "[[Lighthouse]]"\nstory_time: 1912-04-14 23:00\n',
      ),
      'Manuscript/02 Two/01 Dawn.md': scene('C', 'pov: "[[Mara]]"\nstory_time: 1912-04-16\n'),
      'Manuscript/02 Two/02 Later.md': scene('D', 'story_time: Day 4\n'),
      'Manuscript/02 Two/03 Loose.md': scene('E'),
    }),
  )
}

describe('plot grid', () => {
  it('lays out plotlines against scenes and flags idle scenes', async () => {
    const v = await book()
    const g = plotGrid(v)
    expect(g.plotlines.map((p) => p.name)).toEqual(['Main plot'])
    expect(g.scenes.map((s) => [s.id, s.chapter, s.n])).toEqual([
      ['A', 'One', 1],
      ['B', 'One', 2],
      ['C', 'Two', 3],
      ['D', 'Two', 4],
      ['E', 'Two', 5],
    ])
    expect(g.scenes[0]!.beats).toEqual({ 'Main plot': 'The storm cuts the island off.' })
    expect(g.idle).toEqual(['B', 'C', 'D', 'E'])
  })

  it('writes, moves and removes beats in front matter', async () => {
    const v = await book()
    await setBeat(v, 'B', "Mara's arc", 'She lies to Rousse.')
    expect(v.node('B')!.meta.plotlines).toEqual(["Mara's arc"])
    expect(plotGrid(v).plotlines.map((p) => p.name)).toEqual(['Main plot', "Mara's arc"])

    await moveBeat(v, 'Main plot', 'A', 'C')
    expect(v.node('A')!.meta.plotlines).toBeUndefined()
    expect(v.node('A')!.meta.plot_beats).toBeUndefined()
    expect(v.node('A')!.meta.beats).toBeUndefined()
    expect(v.node('C')!.meta.plot_beats).toEqual({ 'Main plot': 'The storm cuts the island off.' })
    await expect(moveBeat(v, "Mara's arc", 'B', 'B')).resolves.toBeUndefined()

    await setBeat(v, 'D', 'Main plot', '')
    expect(v.node('D')!.meta.plotlines).toEqual(['Main plot'])
    expect(v.node('D')!.meta.plot_beats).toBeUndefined()
    await expect(moveBeat(v, 'Main plot', 'C', 'D')).resolves.toBeUndefined()
    expect(v.node('D')!.meta.plot_beats).toEqual({ 'Main plot': 'The storm cuts the island off.' })
  })

  it("keeps a scene's own list of beats beside its plotline beats", async () => {
    const v = await book()
    await v.updateMeta('B', { beats: ['She lands', 'She lies'] })
    await setBeat(v, 'B', 'Main plot', 'The lie holds.')
    expect(v.node('B')!.meta.beats).toEqual(['She lands', 'She lies'])
    expect(v.node('B')!.meta.plot_beats).toEqual({ 'Main plot': 'The lie holds.' })
    expect(plotGrid(v).scenes[1]!.beats).toEqual({ 'Main plot': 'The lie holds.' })
  })

  it('renames a plotline in every scene', async () => {
    const v = await book()
    await savePlotlines(v, [{ name: 'Storm', color: 'indigo' }], { 'Main plot': 'Storm' })
    expect(v.project.plotlines).toEqual([{ name: 'Storm', color: 'indigo' }])
    expect(v.node('A')!.meta.plot_beats).toEqual({ Storm: 'The storm cuts the island off.' })
  })
})

describe('story time', () => {
  it('reads dates, times and story days', () => {
    expect(parseStoryTime('1912-04-14')).toMatchObject({ kind: 'date', timed: false })
    expect(parseStoryTime('1912-04-14 23:40')!.start - parseStoryTime('1912-04-14')!.start).toBe(
      23 * 60 + 40,
    )
    expect(parseStoryTime('Day 3 08:00')).toEqual({
      kind: 'day',
      start: 2 * 1440 + 480,
      timed: true,
    })
    expect(parseStoryTime('Jour 2')).toEqual({ kind: 'day', start: 1440, timed: false })
    expect(parseStoryTime('1912-02-31')).toBeNull()
    expect(parseStoryTime('next spring')).toBeNull()
    expect(parseStoryTime('Day 2, night')).toEqual({
      kind: 'day',
      start: 1440 + 1320,
      timed: true,
      part: 'night',
    })
    expect(parseStoryTime('Jour 1, aube')!.start).toBe(360)
    expect(parseStoryTime('Day 2, teatime')).toBeNull()
    expect(formatStoryTime({ ...parseStoryTime('Day 2, night')!, start: 2 * 1440 + 1320 })).toBe(
      'Day 3, night',
    )
    expect(formatStoryTime(parseStoryTime('0800-12-25 06:05')!)).toBe('0800-12-25 06:05')
    expect(formatStoryTime(parseStoryTime('Day 3 08:00')!, 'fr')).toBe('Jour 3 08:00')
    expect(formatStoryTime(parseStoryTime('Day 3 08:00')!, 'hi')).toBe('दिन 3 08:00')
    expect(formatStoryTime(parseStoryTime('Day 3 08:00')!, 'ja')).toBe('3日目 08:00')
    expect(parseStoryTime('दिन 2, रात')!.start).toBe(1440 + 1320)
    expect(parseStoryTime('2日目の夜')).toEqual({
      kind: 'day',
      start: 1440 + 1320,
      timed: true,
      part: '夜',
    })
    expect(formatStoryTime(parseStoryTime('3日目の朝')!, 'ja')).toBe('3日目の朝')
    expect([
      parseDuration('45m'),
      parseDuration('1,5h'),
      parseDuration('2 days'),
      parseDuration('x'),
    ]).toEqual([45, 90, 2880, null])
  })

  it('places scenes in lanes, keeps the rest unplaced, and flags a character in two places', async () => {
    const v = await book()
    const t = timeline(v, 'pov', 'No POV')
    expect(t.kind).toBe('date')
    expect(t.lanes.map((l) => [l.name, l.blocks.map((b) => b.id)])).toEqual([
      ['Mara', ['A', 'C']],
      ['Rousse', ['B']],
    ])
    expect(t.unplaced.map((u) => u.id)).toEqual(['D', 'E'])
    // Rousse is at the harbour with Mara until midnight, and at the lighthouse from 23:00.
    expect(t.overlaps).toEqual([{ character: 'Rousse', a: 'A', b: 'B' }])

    const byPlot = timeline(v, 'plotline', 'No plotline')
    expect(byPlot.lanes.map((l) => l.name)).toEqual(['Main plot', 'No plotline'])
  })

  it('puts scenes in story order, a column per moment, the undated after their neighbours', async () => {
    const v = await book()
    const c = chronology(v, 'pov', 'No POV')
    expect(c.kind).toBe('date')
    expect(c.dated).toBe(3)
    // A (22:00) and B (23:00) on the 14th, C on the 16th; D is in story days and E has no time,
    // so both follow C, the scene before them that has one.
    expect(c.columns.map((x) => [x.day, x.at, x.gap])).toEqual([
      ['1912-04-14', '22:00', null],
      [null, '23:00', 60],
      ['1912-04-16', null, 25 * 60],
      [null, null, null],
      [null, null, null],
    ])
    expect(c.lanes.map((l) => [l.name, l.blocks.map((b) => [b.id, b.column, b.placed])])).toEqual([
      [
        'Mara',
        [
          ['A', 0, false],
          ['C', 2, false],
        ],
      ],
      ['Rousse', [['B', 1, false]]],
      [
        'No POV',
        [
          ['D', 3, true],
          ['E', 4, true],
        ],
      ],
    ])
    // D's story day is not on the book's dates: it says so, and is placed like E.
    expect(c.lanes[2]!.blocks.map((b) => b.other)).toEqual(['Day 4', null])
    expect(c.path).toEqual(['A', 'B', 'C', 'D', 'E'])
    expect(c.jumps).toEqual([])
    expect(c.overlaps).toEqual([{ character: 'Rousse', a: 'A', b: 'B' }])
    expect(chronology(v, 'label', 'No label').lanes.map((l) => l.name)).toEqual(['No label'])
    expect(chronology(v, 'plotline', 'No plotline').lanes.map((l) => l.name)).toEqual([
      'Main plot',
      'No plotline',
    ])
  })

  it('keeps a flashback one column away and marks where the reading goes back in time', async () => {
    const v = await Vault.open(
      new MemoryFs({
        '.shiro/project.json': JSON.stringify({ id: 'P', title: 'T', type: 'novel', schema: 1 }),
        'Manuscript/01.md': scene('A', 'label: Now\nstory_time: Day 7300, dawn\n'),
        'Manuscript/02.md': scene('B', 'label: Then\nstory_time: Day 1\nframe: Flashback\n'),
        'Manuscript/03.md': scene('C', 'label: Then\n'),
        'Manuscript/04.md': scene('D', 'label: Now\nstory_time: Day 7300, night\n'),
        'Manuscript/05.md': scene('E', 'story_time: Day 2\n'),
        'Manuscript/06.md': scene('F', 'story_time: Day 2, dusk\n'),
        'Manuscript/07.md': scene('G', 'story_time: Day 2\n'),
      }),
    )
    const c = chronology(v, 'label', 'No label')
    expect(c.kind).toBe('day')
    // B, then C placed after it, then E and G the next day and F at dusk, then twenty years on,
    // A and D.
    expect(c.columns.map((x) => [x.day, x.at])).toEqual([
      ['Day 1', null],
      [null, null],
      ['Day 2', null],
      [null, 'dusk'],
      ['Day 7300', 'dawn'],
      [null, 'night'],
    ])
    expect(gapOf(c.columns[4]!.gap!)).toEqual({ unit: 'year', n: 20 })
    expect(gapOf(c.columns[5]!.gap!)).toEqual({ unit: 'hour', n: 16 })
    expect(c.lanes.map((l) => [l.name, l.blocks.map((b) => b.id)])).toEqual([
      ['Now', ['A', 'D']],
      ['Then', ['B', 'C']],
      ['No label', ['E', 'G', 'F']],
    ])
    // G, on Day 2 with no time, comes after F at dusk that day: it does not go back.
    expect(c.jumps).toEqual([
      { from: 'A', to: 'B', framed: true },
      { from: 'D', to: 'E', framed: false },
    ])
    const flags = c.lanes.flatMap((l) =>
      l.blocks.filter((b) => b.frame).map((b) => [b.id, b.frame]),
    )
    expect(flags).toEqual([['B', 'flashback']])
    // With B filtered out, C keeps its place before Day 2: story order is worked out over all.
    const shown = chronology(v, 'label', 'No label', (id) => id !== 'B')
    expect(shown.columns.map((x) => [x.day, x.gap === null])).toEqual([
      [null, true],
      ['Day 2', true],
      [null, false],
      ['Day 7300', false],
      [null, false],
    ])
    expect(shown.path).toEqual(['A', 'C', 'D', 'E', 'F', 'G'])
    // Put in a column, a scene takes its time, written as the column writes it.
    expect(await setStoryTime(v, 'C', c.columns[4]!.time!)).toBe('Day 7300, dawn')
    expect(chronology(v, 'label', 'No label').lanes[1]!.blocks.map((b) => b.placed)).toEqual([
      false,
      false,
    ])
  })

  it('a flash-forward explains the way back from it, and only that', async () => {
    const read = async (...scenes: [id: string, meta: string][]) => {
      const v = await Vault.open(
        new MemoryFs({
          '.shiro/project.json': JSON.stringify({ id: 'P', title: 'T', type: 'novel', schema: 1 }),
          ...Object.fromEntries(
            scenes.map(([id, m], i) => [`Manuscript/0${i + 1}.md`, scene(id, m)]),
          ),
        }),
      )
      return chronology(v, 'label', 'No label')
    }
    // The book opens on a flash-forward: read first, set last. Coming back to Day 1 is its doing.
    const opening = await read(
      ['A', 'story_time: Day 9\nframe: flash-forward\n'],
      ['B', 'story_time: Day 1\n'],
      ['C', 'story_time: Day 2\n'],
    )
    expect(opening.jumps).toEqual([{ from: 'A', to: 'B', framed: true }])
    expect(opening.lanes[0]!.blocks.map((b) => [b.id, b.frame])).toEqual([
      ['B', null],
      ['C', null],
      ['A', 'flash-forward'],
    ])
    // Typed by hand, in French.
    const french = await read(
      ['A', 'story_time: Day 9\nframe: Saut en avant\n'],
      ['B', 'story_time: Day 1\n'],
    )
    expect(french.jumps).toEqual([{ from: 'A', to: 'B', framed: true }])
    // With no frame, the same book goes back.
    const bare = await read(['A', 'story_time: Day 9\n'], ['B', 'story_time: Day 1\n'])
    expect(bare.jumps).toEqual([{ from: 'A', to: 'B', framed: false }])
    // In the middle of the book, the story picks up after the flash-forward where it left off.
    const middle = await read(
      ['A', 'story_time: Day 5\n'],
      ['B', 'story_time: Day 9\nframe: flash-forward\n'],
      ['C', 'story_time: Day 6\n'],
    )
    expect(middle.jumps).toEqual([{ from: 'B', to: 'C', framed: true }])
    // But a scene set before the one the flash-forward left from does go back, from that one.
    const behind = await read(
      ['A', 'story_time: Day 5\n'],
      ['B', 'story_time: Day 9\nframe: flash-forward\n'],
      ['C', 'story_time: Day 2\n'],
    )
    expect(behind.jumps).toEqual([{ from: 'A', to: 'C', framed: false }])
    // A dream says nothing about time.
    const dream = await read(
      ['A', 'story_time: Day 9\nframe: dream\n'],
      ['B', 'story_time: Day 1\n'],
    )
    expect(dream.jumps).toEqual([{ from: 'A', to: 'B', framed: false }])
    expect(dream.lanes[0]!.blocks.map((b) => b.frame)).toEqual([null, null])
  })

  it('offers the moment halfway between two columns', () => {
    const at = (s: string) => parseStoryTime(s)!
    const mid = (a: string, b: string) => formatStoryTime(storyTimeBetween(at(a), at(b)))
    expect(mid('Day 1, dawn', 'Day 1, noon')).toBe('Day 1 09:00')
    expect(mid('Day 1', 'Day 9')).toBe('Day 5')
    expect(mid('1912-04-14 22:00', '1912-04-14 23:00')).toBe('1912-04-14 22:30')
    expect(mid('1912-04-14', '1912-04-15')).toBe('1912-04-14 12:00')
  })

  it('writes gaps in the largest unit that fits', () => {
    expect(gapOf(45)).toEqual({ unit: 'minute', n: 45 })
    expect(gapOf(180)).toEqual({ unit: 'hour', n: 3 })
    expect(gapOf(3 * 1440)).toEqual({ unit: 'day', n: 3 })
    expect(gapOf(90 * 1440)).toEqual({ unit: 'month', n: 3 })
    expect(gapOf(5 * 365 * 1440)).toEqual({ unit: 'year', n: 5 })
  })

  it('lines up the books of a series dated on a calendar, and not those in story days', async () => {
    const one = await book()
    const zero = await Vault.open(
      new MemoryFs({
        '.shiro/project.json': JSON.stringify({
          id: 'Q',
          title: 'Before',
          type: 'novella',
          schema: 1,
        }),
        'Manuscript/01 Old.md': scene('Z', 'story_time: 1911-06-01\n'),
        'Manuscript/02 Same night.md': scene(
          'Y',
          'pov: "[[Rousse]]"\nlocation: "[[Quay]]"\nstory_time: 1912-04-14 23:30\n',
        ),
        'Manuscript/03 Undated.md': scene('X'),
      }),
    )
    const t = seriesChronology([
      { book: 1, title: 'Salt', vault: one },
      { book: 2, title: 'Before', vault: zero },
    ])
    expect(t.kind).toBe('date')
    expect(t.lanes.map((l) => [l.name, l.book, l.blocks.map((b) => [b.id, b.column])])).toEqual([
      [
        'Salt',
        1,
        [
          ['A', 1],
          ['B', 2],
          ['C', 4],
        ],
      ],
      [
        'Before',
        2,
        [
          ['Z', 0],
          ['Y', 3],
        ],
      ],
    ])
    // Rousse, in book 2 at the quay, is with Mara at the harbour in book 1.
    expect(t.overlaps).toContainEqual({ character: 'Rousse', a: 'A', b: 'Y' })

    const days = await Vault.open(
      new MemoryFs({
        '.shiro/project.json': JSON.stringify({ id: 'R', title: 'D', type: 'novel', schema: 1 }),
        'Manuscript/01.md': scene('M', 'story_time: Day 1\n'),
        'Manuscript/02.md': scene('N', 'story_time: Day 2\n'),
      }),
    )
    const other = await Vault.open(
      new MemoryFs({
        '.shiro/project.json': JSON.stringify({ id: 'S', title: 'E', type: 'novel', schema: 1 }),
        'Manuscript/01.md': scene('O', 'story_time: Day 1\n'),
      }),
    )
    expect(
      seriesChronology([
        { book: 1, title: 'D', vault: days },
        { book: 2, title: 'E', vault: other },
      ]).kind,
    ).toBeNull()
  })

  it('moves a scene in time, keeping its form', async () => {
    const v = await book()
    expect(await shiftStoryTime(v, 'B', 70)).toBe('1912-04-15 00:15')
    expect(await shiftStoryTime(v, 'C', -1440)).toBe('1912-04-15')
    expect(await shiftStoryTime(v, 'D', 1440 * 2)).toBe('Day 6')
    expect(await shiftStoryTime(v, 'E', 60)).toBeNull()
    await v.updateMeta('E', { story_time: 'Day 1, dusk' })
    expect(await shiftStoryTime(v, 'E', 1440)).toBe('Day 2, dusk')
    expect(await shiftStoryTime(v, 'E', 60)).toBe('Day 2 20:00')
  })
})
