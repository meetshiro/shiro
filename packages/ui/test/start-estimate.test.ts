import { HOSTED_MODELS } from '@shiro/ai'
import { describe, expect, it } from 'vitest'
import { startCredits } from '../src/startEstimate'

// Nothing under Start said what it would cost, though Start spends Reading and the steps in one
// run and the three covers right after: a writer on credits learnt it from the credit card.

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const cloud = { id: 'claude-sonnet-5-5', route: 'cloud' as const, profile }

describe('What Start spends', () => {
  it('is said in credits on Shiro Cloud, rounded to ten, and grows with the files and the covers', () => {
    const notes = startCredits({ model: cloud, text: 'A mapmaker finds an island.', files: [] })!
    expect(notes).toBeGreaterThan(0)
    expect(notes % 10).toBe(0)
    const files = startCredits({
      model: cloud,
      text: 'A mapmaker finds an island.',
      files: [{ kind: 'text', size: 200_000 }],
    })!
    expect(files).toBeGreaterThan(notes)
    const covers = startCredits({
      model: cloud,
      text: 'A mapmaker finds an island.',
      files: [],
      picture: 40,
    })!
    expect(covers).toBeGreaterThanOrEqual(notes + 120)
  })

  it('reads no more than the model’s window, however much is given', () => {
    const huge = (size: number) =>
      startCredits({ model: cloud, text: '', files: [{ kind: 'text', size }] })!
    expect(huge(50_000_000)).toBe(huge(100_000_000))
  })

  it('says nothing on a writer’s own key or a model on this computer', () => {
    expect(startCredits({ model: { ...cloud, route: 'key' }, text: 'Notes', files: [] })).toBeNull()
    expect(
      startCredits({ model: { ...cloud, route: 'local' }, text: 'Notes', files: [] }),
    ).toBeNull()
  })
})
