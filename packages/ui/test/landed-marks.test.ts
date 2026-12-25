import { afterEach, describe, expect, it } from 'vitest'
import {
  AGENT_LANDED_MS,
  PLAY_STEP_MS,
  keepLanded,
  keptLanded,
  landedParts,
  playSteps,
} from '../src/stores/landedMarks'
import { agentPlayMs } from '../src/stores/shiro'

// An outside agent's edit in the editor (findings B2-1 to B2-3): a whole scene written lands as a
// mark a paragraph, its marks outlive a reload of the app, and a long scene plays in steps that
// fit the time it has.

const scene = Array.from({ length: 140 }, (_, i) =>
  i % 7 === 6 ? `“Line ${i}?” she asked.\n\n` : `Sentence ${i} of the scene goes here. `,
).join('')

afterEach(() => sessionStorage.clear())

describe('an agent’s edit as the editor marks it', () => {
  it('lands a whole scene written as one change a paragraph, found in order', () => {
    const md = 'First line.\n\nSecond line.\n\nThird line.'
    const parts = landedParts('s4', '', md, 1000, 'Claude')
    expect(parts.map((p) => p.new)).toEqual(['First line.', 'Second line.', 'Third line.'])
    expect(new Set(parts.map((p) => p.group)).size).toBe(1)
    expect(parts.every((p) => p.by === 'Claude' && p.old === '' && p.scene === 's4')).toBe(true)
    // One sentence changed: one change, as before.
    const one = landedParts('s4', 'Old.', 'New.', 1000, 'Claude')
    expect(one).toEqual([{ scene: 's4', old: 'Old.', new: 'New.', at: 1000, by: 'Claude' }])
  })

  it('keeps an agent’s changes for the session, washed once, and drops old ones', () => {
    const now = Date.now()
    keepLanded('book', [
      ...landedParts('s4', '', 'One.\n\nTwo.', now, 'Claude'),
      { scene: 's1', old: '', new: 'Shiro’s own.', at: now },
      { scene: 's2', old: '', new: 'Too old.', at: now - AGENT_LANDED_MS - 1, by: 'Claude' },
    ])
    const back = keptLanded('book')
    expect(back.map((l) => l.new)).toEqual(['One.', 'Two.'])
    expect(back.every((l) => l.seen && l.by === 'Claude' && l.group)).toBe(true)
    expect(keptLanded('another')).toEqual([])
  })
})

describe('an agent’s long scene played in', () => {
  it('plays in steps that fit its time, the last one the whole text', () => {
    const ms = agentPlayMs(scene) * 0.85
    const steps = playSteps(scene, ms)
    expect(steps.at(-1)).toBe(scene)
    // Every step at least PLAY_STEP_MS: the words are all in before they land.
    expect(ms / steps.length).toBeGreaterThanOrEqual(PLAY_STEP_MS)
    // Each step grows the text.
    for (let i = 1; i < steps.length; i++)
      expect(steps[i]!.length).toBeGreaterThan(steps[i - 1]!.length)
    // A short edit: a sentence a step.
    expect(playSteps('One. Two. Three.', 3000)).toEqual(['One. ', 'One. Two. ', 'One. Two. Three.'])
  })

  it('gives a long scene longer than six seconds, never more than eighteen', () => {
    expect(agentPlayMs('One.')).toBe(1200)
    expect(agentPlayMs(scene)).toBeGreaterThan(6000)
    expect(agentPlayMs(scene.repeat(5))).toBe(18_000)
  })
})
