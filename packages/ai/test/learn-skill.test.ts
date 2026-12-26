import { parseStructure } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  checkSkill,
  estimateLearn,
  hasErrors,
  HOSTED_MODELS,
  learnParts,
  learnSkill,
  ScriptedAdapter,
  serializeSkill,
  structureFile,
  applySkillChanges,
  skillChanges,
  skillRules,
  type ModelHandle,
} from '../src'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({ adapter, id: 'm', name: 'M', profile })

const para = (i: number) =>
  `She walked to the dock. The rope was wet. He said nothing at all. The gulls turned over the water ${i}.`
const text = (n: number) => Array.from({ length: n }, (_, i) => para(i)).join('\n\n')

const voice = {
  summary: 'Clipped, physical, past tense.',
  diction: ['Plain words.'],
  rhythm: ['Most sentences under eight words.'],
  pov_tense: ['Close third, past tense.'],
  dialogue: ['Few tags.'],
  imagery: ['Weather and rope.'],
  never: ['Never explain a feeling.'],
  banned: ['delve'],
  short: 'Short plain sentences.',
  excerpts: [{ quote: 'She walked to the dock. The rope was wet.', shows: 'Rhythm.' }],
}

describe('learnParts', () => {
  it('keeps a short text whole and cuts a long one between paragraphs', () => {
    expect(learnParts(text(10))).toHaveLength(1)
    const parts = learnParts(text(1000), 2000)
    expect(parts.length).toBeGreaterThan(5)
    expect(parts.every((p) => p.startsWith('She walked'))).toBe(true)
  })
})

describe('estimateLearn', () => {
  it('counts the parts read before the skill is written', () => {
    const m = handle(new ScriptedAdapter([]))
    expect(estimateLearn(text(10), m).parts).toBe(1)
    const e = estimateLearn(text(2000), m)
    expect(e.parts).toBeGreaterThan(1)
    expect(e.words).toBeGreaterThan(30_000)
    expect(e.minutes).toBeGreaterThan(0)
  })
})

describe('learnSkill', () => {
  it('learns the writer’s own voice from a short text in one call', async () => {
    const ad = new ScriptedAdapter([{ text: JSON.stringify(voice) }])
    const r = (await learnSkill({
      model: handle(ad),
      text: text(40),
      what: 'voice',
      source: 'The Tidewater',
      own: true,
      lang: 'en',
    }))!
    expect(ad.requests).toHaveLength(1)
    expect(r.skill.kind).toBe('voice')
    expect(r.skill.name).toBe('the-tidewater-voice')
    expect(r.skill.title).toBe('The Tidewater: voice')
    expect(r.skill.fingerprint).toBeTruthy()
  })

  it('reads a whole book part by part, then measures every word', async () => {
    const parts = learnParts(text(3000)).length
    expect(parts).toBeGreaterThan(1)
    const ad = new ScriptedAdapter([
      ...Array.from({ length: parts }, (_, k) => ({
        text: JSON.stringify({ notes: [`Part ${k + 1}: short sentences.`] }),
      })),
      { text: JSON.stringify(voice) },
    ])
    const seen: number[] = []
    const r = (await learnSkill({
      model: handle(ad),
      text: text(3000),
      what: 'voice',
      source: 'The Tidewater',
      own: true,
      lang: 'en',
      onPart: (done) => seen.push(done),
    }))!
    expect(ad.requests).toHaveLength(parts + 1)
    expect(seen.at(-1)).toBe(parts)
    expect(r.skill.fingerprint!.words).toBeGreaterThan(50_000)
    const last = JSON.stringify(ad.requests.at(-1)!.messages)
    expect(last).toContain('Notes from reading the whole text')
    expect(last).toContain(`Part ${parts}: short sentences.`)
  })

  it('makes a style, not a voice, from someone else’s text', async () => {
    const ad = new ScriptedAdapter([{ text: JSON.stringify(voice) }])
    const r = (await learnSkill({
      model: handle(ad),
      text: text(40),
      what: 'voice',
      source: 'Noir excerpt',
      own: false,
      lang: 'en',
    }))!
    expect(r.skill.kind).toBe('style')
    expect(r.skill.title).toBe('Style of Noir excerpt')
    expect(r.skill.fingerprint).toBeUndefined()
    expect(r.skill.description).toMatch(/^Use when the writer asks to write in the style/)
    expect(hasErrors(checkSkill({ 'SKILL.md': serializeSkill(r.skill) }))).toBe(false)
  })

  it.each(['hi', 'ja'] as const)('names a style in the language of the book: %s', async (lang) => {
    const ad = new ScriptedAdapter([{ text: JSON.stringify(voice) }])
    const r = (await learnSkill({
      model: handle(ad),
      text: text(40),
      what: 'voice',
      source: 'Noir',
      own: false,
      lang,
    }))!
    const [title, description] =
      lang === 'hi'
        ? [r.skill.titleHi, r.skill.descriptionHi]
        : [r.skill.titleJa, r.skill.descriptionJa]
    expect(title).toBe(r.skill.title)
    expect(description).toBe(r.skill.description)
  })

  it('learns a book structure the Structure settings can read', async () => {
    const ad = new ScriptedAdapter([
      {
        text: JSON.stringify({
          scope: 'book',
          name: 'Hero’s journey',
          by: 'Joseph Campbell',
          summary: 'Twelve stages from the ordinary world and back.',
          parts: [
            { name: 'Departure', to: 25 },
            { name: 'Initiation', to: 75 },
            { name: 'Return', to: 90 },
          ],
          beats: [
            { name: 'Ordinary world', at: 0, text: 'Show the hero at home.' },
            { name: 'Ordeal · test', at: 50, text: 'The worst test.' },
            { name: 'Call to adventure', at: 10, text: 'Something calls.' },
            { name: 'Return with the elixir', at: 95, text: 'Home, changed.' },
          ],
        }),
      },
    ])
    const r = (await learnSkill({
      model: handle(ad),
      text: 'Notes on the hero’s journey…',
      what: 'structure',
      source: 'Hero notes.pdf',
      own: false,
      lang: 'en',
    }))!
    expect(r.structure?.kind).toBe('book')
    const file = r.skill.files!['structure.md']!
    const s = parseStructure(file, 'heros-journey').structure!
    expect(s.kind === 'book' && s.beats.map((b) => b.name)).toEqual([
      'Ordinary world',
      'Call to adventure',
      'Ordeal - test',
      'Return with the elixir',
    ])
    expect(s.kind === 'book' && s.parts.at(-1)!.to).toBe(100)
    expect(r.skill.kind).toBe('craft')
    expect(r.skill.body).toContain('Twelve stages')
    expect(
      hasErrors(checkSkill({ 'SKILL.md': serializeSkill(r.skill), 'structure.md': file })),
    ).toBe(false)
  })

  it('turns a text into a checklist, and follows the writer’s own words for other', async () => {
    const ad = new ScriptedAdapter([
      {
        text: JSON.stringify({
          title: 'Line edit checks',
          description: 'Use when checking a scene for line-level problems.',
          kind: 'reference',
          summary: 'Checks from an editor’s notes.',
          sections: [{ heading: 'Words', items: ['No filter words (saw, felt).'] }],
          short: 'No filter words.',
        }),
      },
      {
        text: JSON.stringify({
          title: 'Chapter turns',
          description: 'Use when ending a chapter.',
          kind: 'task',
          summary: 'Each chapter ends on a turn.',
          sections: [{ heading: '', items: ['End on a reversal.'] }],
          short: 'End on a reversal.',
        }),
      },
    ])
    const m = handle(ad)
    const a = (await learnSkill({
      model: m,
      text: text(5),
      what: 'checklist',
      source: 'Editor notes',
      own: false,
      lang: 'en',
    }))!
    expect(a.skill.kind).toBe('craft')
    expect(a.skill.body).toContain('## Words\n\n- No filter words (saw, felt).')
    const b = (await learnSkill({
      model: m,
      text: text(5),
      what: 'other',
      other: 'the way each chapter ends',
      source: 'The Tidewater',
      own: true,
      lang: 'en',
    }))!
    expect(b.skill.kind).toBe('task')
    expect(JSON.stringify(ad.requests[1]!.messages)).toContain('the way each chapter ends')
  })
})

describe('structureFile', () => {
  it('writes a scene structure with its beats in order', () => {
    const f = structureFile(
      {
        scope: 'scene',
        name: 'Goal, conflict, outcome',
        by: '',
        summary: '',
        parts: [],
        beats: [
          { name: 'Goal', at: 0, text: 'What they want.' },
          { name: 'Conflict', at: 50, text: 'What stops them.' },
        ],
      },
      'en',
    )!
    const s = parseStructure(f.text, f.id).structure!
    expect(s.kind).toBe('scene')
    expect(s.kind === 'scene' && s.slots.map((x) => x.name)).toEqual(['Goal', 'Conflict'])
  })
})

describe('adding to a skill', () => {
  const body = [
    'Clipped and physical.',
    '',
    '## Dialogue',
    '',
    '- Only "said".',
    '- Few tags.',
    '',
    '## Never',
    '',
    '- Never explain a feeling.',
  ].join('\n')

  it('reads the rules by section', () => {
    expect(skillRules(body)).toEqual([
      { section: 'Dialogue', line: 'Only "said".' },
      { section: 'Dialogue', line: 'Few tags.' },
      { section: 'Never', line: 'Never explain a feeling.' },
    ])
  })

  it('keeps only changes that name rules the skill has, and applies the accepted ones', async () => {
    const ad = new ScriptedAdapter([
      {
        text: JSON.stringify({
          changes: [
            {
              op: 'add',
              section: 'Dialogue',
              from: '',
              to: 'Dialect in the dock scenes.',
              why: 'Part 3.',
            },
            {
              op: 'change',
              section: 'Dialogue',
              from: 'Few tags.',
              to: 'No tags past the first line.',
              why: '',
            },
            { op: 'remove', section: '', from: 'A rule the skill never had.', to: '', why: '' },
            { op: 'add', section: 'Imagery', from: '', to: 'Weather first.', why: '' },
            { op: 'add', section: 'Dialogue', from: '', to: 'Few tags.', why: 'Already there.' },
          ],
        }),
      },
    ])
    const { changes } = await skillChanges({
      model: handle(ad),
      skill: { name: 'voice', title: 'Voice', body },
      found: { body: 'New notes' },
      source: 'Chapter 3',
      lang: 'en',
    })
    expect(changes.map((c) => c.op)).toEqual(['add', 'change', 'add'])
    const out = applySkillChanges(body, changes)
    expect(out).toContain('- Few tags.'.replace('Few tags.', 'No tags past the first line.'))
    expect(out).not.toContain('- Few tags.')
    expect(out).toContain(
      '- No tags past the first line.\n- Dialect in the dock scenes.\n\n## Never',
    )
    expect(out.trimEnd().endsWith('## Imagery\n\n- Weather first.')).toBe(true)
    expect(
      applySkillChanges(body, [
        { op: 'remove', section: 'Never', line: 'Never explain a feeling.', why: '' },
      ]),
    ).not.toContain('explain')
  })
})
