import { describe, expect, it } from 'vitest'
import {
  HOSTED_MODELS,
  proposeSteps,
  proposeStyles,
  readStyleOffer,
  ScriptedAdapter,
  STYLE_OWN,
  STYLE_PAGES,
  styleSkillId,
  styleSkillOf,
  styleStep,
  trimToSentence,
  type ModelHandle,
  type Reading,
  type StyleStepLabels,
} from '../src'

// How it reads (docs/start-with-ai, "How it reads"): the app's last step of Questions, with the
// styles Shiro writes for the book and the first lines in each, turned on as a skill at Make.

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({ adapter, id: 'm', name: 'M', profile })
const reading: Reading = {
  fiction: false,
  genre: 'self-help',
  template: null,
  structure: null,
  words: null,
  found: ['a book on meditation'],
  missing: [],
  answers: {},
  plan: null,
}
const labels: StyleStepLabels = {
  title: 'How it reads',
  description: 'In this style.',
  question: 'How should it read?',
  own: 'Shiro’s own',
  ownLine: 'No style',
  pages: 'Like your pages',
  pagesLine: 'From your pages',
  written: 'Written for this book',
  library: 'From your library',
  shiros: 'Shiro’s skill',
}
const offered = [{ name: 'plain-english', title: 'Plain English', short: 'Short sentences.' }]
const raw = {
  styles: [
    {
      name: 'Warm and plain',
      line: 'A friend who has done it',
      rules: 'Second person. Short sentences.',
      sample: 'Sit down. That’s most of it.',
    },
    { name: 'Gentle guide', line: 'Slow', rules: 'Room to breathe.', sample: 'Find a chair.' },
    { name: 'Third', line: 'Dropped', rules: 'x', sample: 'y' },
    { name: '', line: 'No name', rules: 'x', sample: 'y' },
  ],
  samples: [
    { id: 'own', sample: 'Meditation is attention.' },
    { id: 'skill:plain-english', sample: 'Meditation is attention held on purpose.' },
    { id: 'skill:unknown', sample: 'Not offered.' },
  ],
  style: 'written-2',
  prose: true,
}

describe('the style question', () => {
  it('reads two styles, the samples for what was offered, and the pick', () => {
    const o = readStyleOffer(raw, offered)
    expect(o.written.map((w) => w.id)).toEqual(['style-warm-and-plain', 'style-gentle-guide'])
    expect(o.written[0]!.sample).toBe('Sit down. That’s most of it.')
    expect(o.samples).toEqual({
      own: 'Meditation is attention.',
      'skill:plain-english': 'Meditation is attention held on purpose.',
    })
    expect(o.pick).toBe('style-gentle-guide')
    expect(o.prose).toBe(true)
  })

  it('trims a style a little long at a sentence’s end, never dropping it', () => {
    const rules = `${'Keep sentences short. '.repeat(60)}End here.`.trim()
    const sample = `${'Le lac dort sous la brume, et personne ne vient. '.repeat(6)}`.trim()
    expect(sample.length).toBeGreaterThan(260)
    const o = readStyleOffer(
      { styles: [{ name: 'Long', line: 'Long', rules, sample }], style: 'written-1' },
      [],
    )
    expect(o.written).toHaveLength(1)
    expect(o.written[0]!.rules.length).toBeLessThanOrEqual(1200)
    expect(o.written[0]!.rules).toMatch(/short\.$/)
    expect(o.written[0]!.sample.length).toBeLessThanOrEqual(260)
    expect(o.written[0]!.sample).toMatch(/vient\.$/)
    expect(o.pick).toBe(o.written[0]!.id)
    // No sentence ends early enough: cut at a word.
    expect(trimToSentence('word '.repeat(80), 40)).toMatch(/^(word ){7}word…$/)
  })

  it('reads Shiro’s pick of the second style before any style is left out', () => {
    const o = readStyleOffer(
      {
        styles: [
          { name: '', line: 'Unusable', rules: 'x', sample: 'y' },
          {
            name: 'Gentle guide',
            line: 'Slow',
            rules: 'Room to breathe.',
            sample: 'Find a chair.',
          },
        ],
        style: 'written-2',
      },
      [],
    )
    expect(o.written.map((w) => w.id)).toEqual(['style-gentle-guide'])
    expect(o.pick).toBe('style-gentle-guide')
    // Its pick left out: no pick, never another style in its place.
    expect(
      readStyleOffer({ ...o, styles: raw.styles.slice(0, 1), style: 'written-2' }, []).pick,
    ).toBe('')
  })

  it('offers the writer’s pages first, Shiro’s styles, its own, then the skills', () => {
    const o = readStyleOffer(raw, offered)
    const r = styleStep(o, {
      labels,
      skills: [{ ...offered[0]!, where: 'builtin' }],
      pages: true,
    })
    const q = r.ask[0]!
    expect(r.steps[0]!.id).toBe('style')
    expect(q.into).toBe('style')
    expect(q.choices.map((c) => c.id)).toEqual([
      STYLE_PAGES,
      'style-warm-and-plain',
      'style-gentle-guide',
      STYLE_OWN,
      styleSkillId('plain-english'),
    ])
    expect(q.default).toBe('style-gentle-guide')
    expect(q.choices[4]!.source).toBe('Shiro’s skill')
    expect(q.choices[4]!.sample).toBe('Meditation is attention held on purpose.')
    expect(styleSkillOf(q.choices[4]!.id)).toBe('plain-english')
  })

  it('leaves the pages out when there are too few, and picks the first card without a pick', () => {
    const o = { ...readStyleOffer(raw, offered), pick: '' }
    const q = styleStep(o, { labels, skills: [], pages: false }).ask[0]!
    expect(q.choices[0]!.id).toBe('style-warm-and-plain')
    expect(q.default).toBe('style-warm-and-plain')
  })

  it('asks for the styles in the steps call, and never a style question of its own', async () => {
    const a = new ScriptedAdapter([
      {
        text: JSON.stringify({
          steps: [
            {
              title: 'The reader',
              description: '',
              tip: '',
              questions: [
                {
                  type: 'line',
                  question: 'Who is it for?',
                  why: '',
                  into: 'note',
                  answer: 'Beginners',
                  suggestion: '',
                  choices: [],
                  picked: [],
                  rows: [],
                  unit: '',
                  people: [],
                },
              ],
            },
          ],
          ...raw,
        }),
      },
    ])
    const r = await proposeSteps(handle(a), {
      material: { text: 'A book on meditation', parts: [] },
      reading,
      checklist: { roles: [], facts: [], story: [] },
      language: 'English',
      words: 12000,
      styles: offered,
    })
    expect(r!.style!.written).toHaveLength(2)
    const prompt = JSON.stringify(a.requests[0]!.messages[0]!.content)
    expect(prompt).toContain('never ask about style')
    expect(prompt).toContain('skill:plain-english (Plain English')
  })

  it('writes two others unlike those shown', async () => {
    const a = new ScriptedAdapter([{ text: JSON.stringify({ styles: raw.styles.slice(0, 2) }) }])
    const r = await proposeStyles(handle(a), {
      material: { text: 'A book on meditation', parts: [] },
      reading,
      language: 'English',
      avoid: ['Brisk coach (Direct)'],
    })
    expect(r).toHaveLength(2)
    expect(JSON.stringify(a.requests[0]!.messages[0]!.content)).toContain('Brisk coach (Direct)')
  })
})
