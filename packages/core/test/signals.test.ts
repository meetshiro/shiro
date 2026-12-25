import { describe, expect, it } from 'vitest'
import {
  boardGaps,
  fieldMeta,
  matchesField,
  missingStoryFields,
  openingLine,
  openingParagraphs,
  parseShift,
  parseStoryTime,
  plainLine,
  readValue,
  sceneShift,
  sceneTension,
  shiftText,
  splitPoint,
  timeSteps,
  turnOf,
  type SceneFieldDef,
} from '../src'

const SHIFT: SceneFieldDef = { key: 'shift', name: 'Value shift', type: 'shift' }
const TENSION: SceneFieldDef = { key: 'tension', name: 'Tension', type: 'rating' }
const DEFS = [TENSION, SHIFT]
const scene = (id: string, meta: Record<string, unknown> = {}) => ({ id, meta })

describe('value shift', () => {
  it('reads what a writer types by hand', () => {
    expect(parseShift('Trust: + → -')).toEqual({ value: 'Trust', from: '+', to: '-' })
    expect(parseShift('Trust + to -')).toEqual({ value: 'Trust', from: '+', to: '-' })
    expect(parseShift('Control +/-')).toEqual({ value: 'Control', from: '+', to: '-' })
    expect(parseShift('Vie : − à +')).toEqual({ value: 'Vie', from: '-', to: '+' })
    expect(parseShift('+-')).toEqual({ value: '', from: '+', to: '-' })
    expect(parseShift({ value: 'Love', from: '-', to: '-' })).toEqual({
      value: 'Love',
      from: '-',
      to: '-',
    })
  })

  it('reads nothing without a charge on both sides', () => {
    expect(parseShift('Trust')).toBeNull()
    expect(parseShift('Trust +')).toBeNull()
    expect(parseShift(7)).toBeNull()
    expect(parseShift('')).toBeNull()
  })

  it('writes one form and tells how it turns', () => {
    expect(shiftText({ value: 'Trust', from: '+', to: '-' })).toBe('Trust: + → -')
    expect(shiftText({ value: '', from: '-', to: '+' })).toBe('- → +')
    expect(turnOf({ from: '-', to: '+' })).toBe('up')
    expect(turnOf({ from: '+', to: '-' })).toBe('down')
    expect(turnOf({ from: '+', to: '+' })).toBe('flat')
  })

  it('is a field type like the others', () => {
    expect(readValue(SHIFT, 'Trust + to -')).toBe('Trust: + → -')
    expect(readValue(SHIFT, 'Trust')).toBeNull()
    expect(fieldMeta(SHIFT, 'Control -/+')).toBe('Control: - → +')
    expect(fieldMeta(SHIFT, '')).toBeUndefined()
  })

  it('filters by how a scene turns and by its value', () => {
    const down = scene('a', { shift: 'Trust: + → -' })
    expect(matchesField(down, SHIFT, { any: ['down'] })).toBe(true)
    expect(matchesField(down, SHIFT, { any: ['up', 'flat'] })).toBe(false)
    expect(matchesField(down, SHIFT, { text: 'trust' })).toBe(true)
    expect(matchesField(down, SHIFT, { text: 'love' })).toBe(false)
    expect(matchesField(scene('b'), SHIFT, { any: ['down'] })).toBe(false)
  })
})

describe('story fields', () => {
  it('reads tension and shift from the project’s fields', () => {
    const s = scene('a', { tension: 8, shift: 'Hope: + → -' })
    expect(sceneTension(s, DEFS)).toBe(8)
    expect(sceneShift(s, DEFS)).toEqual({ value: 'Hope', from: '+', to: '-' })
    expect(sceneTension(s, [SHIFT])).toBeNull()
    expect(sceneTension(scene('b', { tension: 'high' }), DEFS)).toBeNull()
  })

  it('adds only the story fields a project lacks', () => {
    const names = { tension: 'Tension', shift: 'Value shift' }
    expect(missingStoryFields([], names).map((f) => [f.key, f.type, f.card])).toEqual([
      ['tension', 'rating', true],
      ['shift', 'shift', true],
    ])
    expect(missingStoryFields(DEFS, names)).toEqual([])
    // A text field already called tension keeps its key; shift finds a free one.
    const taken: SceneFieldDef[] = [
      { key: 'tension', name: 'Tension', type: 'text' },
      { key: 'shift', name: 'Shift', type: 'text' },
    ]
    expect(missingStoryFields(taken, names).map((f) => f.key)).toEqual(['shift_2'])
  })
})

describe('the text', () => {
  it('finds the opening line under headings and marks', () => {
    expect(openingLine('# Night one\n\n***\n\nThe *door* was open. She went in.')).toBe(
      'The door was open.',
    )
    expect(openingLine('%% note %%\n\n[[Cherry|She]] waited.')).toBe('She waited.')
    expect(openingLine('')).toBe('')
    const long = `${'word '.repeat(60)}end`
    expect(openingLine(long).length).toBeLessThanOrEqual(161)
    expect(openingLine(long).endsWith('…')).toBe(true)
  })

  it('finds the opening paragraphs for a peek', () => {
    expect(
      openingParagraphs('# Night one\n\nThe *door*\nwas open.\n\n***\n\n%% note %%\nShe went in.'),
    ).toEqual(['The door was open.', 'She went in.'])
    expect(openingParagraphs('')).toEqual([])
    const long = openingParagraphs(`First.\n\n${'word '.repeat(200)}end`, 100)
    expect(long).toHaveLength(2)
    expect(long[1]!.endsWith('…')).toBe(true)
    expect(long.join('').length).toBeLessThanOrEqual(101)
    expect(openingParagraphs('One.\n\nTwo.\n\nThree.', 8)).toEqual(['One.', 'Two.'])
  })

  it('reads the opening line as the text reads, past comments and suggestions', () => {
    // A comment on a passage, as an import or an editor leaves it: the words stay, the note goes.
    expect(
      openingLine(
        'The {==lamps==}{>>Which lamps? The street or the lighthouse?<<} went out at ten. Mara lay awake.',
      ),
    ).toBe('The lamps went out at ten.')
    // A comment alone on its line is not the opening; suggestions read as what they propose.
    expect(
      openingLine(
        '{>>Start later?<<}\n\n{--It was a dark night. --}{++The sea ++}{~~rose~>climbed~~} to the wall.',
      ),
    ).toBe('The sea climbed to the wall.')
    // A comment that runs over two lines.
    expect(openingLine('The lamps{>>Which?\nThe street ones?<<} went out at ten.')).toBe(
      'The lamps went out at ten.',
    )
    expect(plainLine('{==Night==}{>>Rename?<<} *two*')).toBe('Night two')
    expect(splitPoint('One.\n\n## Night {>>rename?<<}Two\n\nShe came back.')?.title).toBe(
      'Night Two',
    )
  })

  it('finds where a scene falls in two', () => {
    const p = splitPoint('Night one ends.\n\n## Night Two\n\nShe came back.\n')
    expect(p).toEqual({
      head: 'Night one ends.\n\n',
      tail: '\nShe came back.\n',
      title: 'Night Two',
    })
    expect(splitPoint('First.\n\n* * *\n\nSecond.')?.title).toBeNull()
    // A heading at the top, or a break at the end, leaves one scene.
    expect(splitPoint('# Title\n\nOnly this.')).toBeNull()
    expect(splitPoint('Only this.\n\n***\n')).toBeNull()
  })
})

describe('story time', () => {
  it('counts what passes before each scene', () => {
    const t = ['Day 1 08:00', null, 'Day 1 20:00', 'Day 4', 'Day 2'].map((s) => parseStoryTime(s))
    expect(timeSteps(t)).toEqual([null, null, 720, 3 * 1440 - 1200, -2 * 1440])
  })
})

describe('gaps', () => {
  it('notices a main character away for a long stretch', () => {
    const scenes = Array.from({ length: 14 }, (_, i) =>
      scene(`s${i}`, { cast: i < 3 || i > 10 ? ['[[Cherry]]', '[[Marc]]'] : ['[[Marc]]'] }),
    )
    const gaps = boardGaps(scenes, DEFS)
    const away = gaps.find((g) => g.kind === 'away')
    expect(away).toMatchObject({ who: 'Cherry', after: 's2' })
    expect(away?.scenes).toEqual(['s3', 's4', 's5', 's6', 's7', 's8', 's9', 's10'])
    expect(gaps.some((g) => g.kind === 'away' && g.who === 'Marc')).toBe(false)
  })

  it('reads nothing into scenes with no cast', () => {
    const scenes = Array.from({ length: 14 }, (_, i) =>
      scene(`s${i}`, i < 3 || i > 10 ? { cast: ['[[Cherry]]'] } : {}),
    )
    expect(boardGaps(scenes, DEFS).filter((g) => g.kind === 'away')).toEqual([])
  })

  it('notices a point of view left out', () => {
    const pov = ['A', 'B', 'A', 'B', 'A', 'A', 'A', 'A', 'A', 'B']
    const gaps = boardGaps(
      pov.map((p, i) => scene(`s${i}`, { pov: `[[${p}]]` })),
      DEFS,
    )
    expect(gaps.filter((g) => g.kind === 'pov')).toEqual([
      { kind: 'pov', who: 'B', scenes: ['s4', 's5', 's6', 's7', 's8'], after: 's3' },
    ])
  })

  it('notices flat and still stretches', () => {
    const scenes = [
      scene('a', { tension: 2, shift: 'Hope: + → +' }),
      scene('b', { tension: 3, shift: 'Hope: + → +' }),
      scene('c', { tension: 1, shift: 'Hope: - → -' }),
      scene('d', { tension: 9, shift: 'Hope: - → +' }),
      scene('e'),
    ]
    expect(boardGaps(scenes, DEFS)).toEqual([
      { kind: 'flat', scenes: ['a', 'b', 'c'] },
      { kind: 'still', scenes: ['a', 'b', 'c'] },
    ])
    // Without the fields, no stretch is read.
    expect(boardGaps(scenes, [])).toEqual([])
  })
})
