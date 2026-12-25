import { describe, expect, it } from 'vitest'
import { beatChanges, oldValueLine } from '../src/composables/agentNews'

// What an agent did to a scene's beats, told apart for the drawer: added, reworded, taken out.

describe('beatChanges', () => {
  it('tells added beats from the ones that stayed', () => {
    const c = beatChanges(
      ['Mara lands.', 'She finds the letter.'],
      ['Mara lands.', 'The harbour is empty.', 'She finds the letter.', 'She burns it.'],
    )
    expect([...c.rows]).toEqual([
      [1, { kind: 'added', order: 0 }],
      [3, { kind: 'added', order: 1 }],
    ])
    expect(c.gone.size).toBe(0)
    expect([c.added, c.changed, c.removed]).toEqual([2, 0, 0])
  })

  it('pairs a reworded beat with what it said before', () => {
    const c = beatChanges(
      ['Mara lands.', 'She finds the letter in the desk.'],
      ['Mara lands.', 'She finds the letter under the desk, unopened.'],
    )
    expect([...c.rows]).toEqual([
      [1, { kind: 'changed', was: 'She finds the letter in the desk.', order: 0 }],
    ])
    expect([c.added, c.changed, c.removed]).toEqual([0, 1, 0])
  })

  it('keeps the beats taken out, where they sat', () => {
    const c = beatChanges(
      ['Mara lands.', 'A storm.', 'She leaves.'],
      ['Mara lands.', 'She leaves.'],
    )
    expect(c.rows.size).toBe(0)
    expect([...c.gone]).toEqual([[1, ['A storm.']]])
    expect(c.removed).toBe(1)
    // At the end, after the last row.
    expect([...beatChanges(['One.', 'Two.'], ['One.']).gone]).toEqual([[1, ['Two.']]])
  })

  it('does not pair beats that share nothing: one gone, one added', () => {
    const c = beatChanges(['Mara lands.', 'A storm.'], ['Mara lands.', 'Jonas waits at the gate.'])
    expect([...c.rows]).toEqual([[1, { kind: 'added', order: 0 }]])
    expect([...c.gone]).toEqual([[2, ['A storm.']]])
  })

  it('says a beat put elsewhere moved, not removed and added', () => {
    const c = beatChanges(
      ['One here.', 'Two there.', 'Three more.'],
      ['Two there.', 'Three more.', 'One here.'],
    )
    expect([...c.rows]).toEqual([[2, { kind: 'moved', order: 0 }]])
    expect(c.gone.size).toBe(0)
    expect([c.added, c.changed, c.removed]).toEqual([0, 0, 0])
  })

  it('reads a list kept as text, and a list that was empty', () => {
    expect(beatChanges('- One.\n- Two.', ['One.', 'Two.', 'Three.']).added).toBe(1)
    const c = beatChanges(undefined, ['One.', '', 'Two.'])
    expect([...c.rows.keys()]).toEqual([0, 2])
    expect(c.added).toBe(2)
  })
})

describe('oldValueLine', () => {
  it('gives a short old value on one line, and none for a long one', () => {
    expect(oldValueLine('Draft')).toBe('Draft')
    expect(oldValueLine('[[Mara]]')).toBe('Mara')
    expect(oldValueLine(['storm', 'sea'])).toBe('storm, sea')
    expect(oldValueLine(3)).toBe('3')
    expect(oldValueLine(undefined)).toBe('')
    expect(oldValueLine('a\nb')).toBeNull()
    expect(oldValueLine('x'.repeat(60))).toBeNull()
    expect(oldValueLine(false)).toBeNull()
    expect(oldValueLine({ a: 1 })).toBeNull()
  })
})
