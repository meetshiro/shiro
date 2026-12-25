import { describe, expect, it } from 'vitest'
import { openTips, plannedScene, tipParts, tipsMeta, tipsOf, tipsText } from '../src'

// The scene's plan (docs/templates/README.md, “The scene's plan”): a template's prompts become the
// scene's tips, its line the scene's aim, and its text keeps only the writer's words.
describe('the scene’s plan', () => {
  it('lifts a template’s prompts into tips, after the ones it has, and leaves its text clean', () => {
    const made = plannedScene('%%? Where are they?%%\n\n## Steps\n\n%%? Who sees whom first?%%\n', {
      tips: [{ text: 'Trap: a meeting that could happen to anyone.' }],
    })
    expect(made.body).toBe('## Steps\n')
    expect(tipsOf(made.meta).map((x) => x.text)).toEqual([
      'Trap: a meeting that could happen to anyone.',
      'Where are they?',
      'Who sees whom first?',
    ])
  })

  it('writes the brief in as the aim, never over one the scene has, and keeps it as made', () => {
    expect(plannedScene('', { brief: 'They meet.' }).meta).toMatchObject({
      synopsis: 'They meet.',
      brief: 'They meet.',
    })
    expect(plannedScene('', { brief: 'They meet.', synopsis: 'Mine.' }).meta.synopsis).toBe('Mine.')
    // A body with no prompts is left as it is.
    expect(plannedScene('Text.\n', {}).body).toBe('Text.\n')
  })

  it('reads tips written as strings or objects, and drops empty ones', () => {
    expect(
      tipsOf({ tips: ['  Why now? ', { text: 'Trap: x', done: true }, { text: '' }, 3, null] }),
    ).toEqual([{ text: 'Why now?' }, { text: 'Trap: x', done: true }])
    expect(tipsMeta([])).toBeUndefined()
  })

  it('splits a tip’s kind from what it says, in either language’s typography', () => {
    expect(tipParts('Readers expect: sparks.')).toEqual({ kind: 'Readers expect', rest: 'sparks.' })
    expect(tipParts('Les lecteurs attendent : des étincelles.')).toEqual({
      kind: 'Les lecteurs attendent',
      rest: 'des étincelles.',
    })
    expect(tipParts('Where are they, and why: both?')).toEqual({
      kind: '',
      rest: 'Where are they, and why: both?',
    })
  })

  it('gives the AI the open tips, a question with the writer’s answer', () => {
    const meta = {
      tips: [
        { text: 'Readers expect: sparks.', done: true },
        { text: 'Trap: anyone could meet like this.' },
        { text: 'Where are they?', answer: 'The bakery.' },
      ],
    }
    expect(openTips(meta)).toHaveLength(2)
    expect(tipsText(meta)).toBe(
      '- Trap: anyone could meet like this.\n- Where are they? The bakery.',
    )
  })
})
