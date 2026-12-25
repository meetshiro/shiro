import { describe, expect, it } from 'vitest'
import { odometerPieces } from '../src/odometer'

describe('odometerPieces', () => {
  it('keeps what both share and rolls a number digit by digit from the right', () => {
    expect(odometerPieces('Grade 4, 87 to look at', 'Grade 6, 42 to look at')).toEqual([
      'Grade ',
      { from: '4', to: '6', at: 4 },
      ', ',
      { from: '8', to: '4', at: 1 },
      { from: '7', to: '2', at: 0 },
      ' to look at',
    ])
  })

  it('rolls in the digits a longer number gains', () => {
    expect(odometerPieces('556', '1,204')).toEqual([
      { from: '', to: '1', at: 4 },
      { from: '', to: ',', at: 3 },
      { from: '5', to: '2', at: 2 },
      { from: '5', to: '0', at: 1 },
      { from: '6', to: '4', at: 0 },
    ])
    expect(odometerPieces('65% typed', '81% typed')).toEqual([
      { from: '6', to: '8', at: 1 },
      { from: '5', to: '1', at: 0 },
      '% typed',
    ])
  })

  it('reads French numbers, grouped with a narrow no-break space', () => {
    const pieces = odometerPieces('2 871', '1 204')
    expect(pieces.filter((p) => typeof p !== 'string')).toHaveLength(4)
  })

  it('rolls words whole, keeping only whole words they share', () => {
    expect(odometerPieces('Email 1 — The offer', 'Email 2 — Follow-up')).toEqual([
      'Email ',
      { from: '1 — The offer', to: '2 — Follow-up', at: 0 },
    ])
    expect(odometerPieces('Ending', 'Email')).toEqual([{ from: 'Ending', to: 'Email', at: 0 }])
    expect(odometerPieces('To do', 'Drafting')).toEqual([{ from: 'To do', to: 'Drafting', at: 0 }])
  })

  it('leaves a value that has not changed as it is', () => {
    expect(odometerPieces('556', '556')).toEqual(['556'])
    expect(odometerPieces('', '')).toEqual([])
  })
})

describe('OdometerText', () => {
  const view = async () => {
    const { mount } = await import('@vue/test-utils')
    const { default: OdometerText } = await import('../src/components/base/OdometerText.vue')
    return mount(OdometerText, { props: { text: '556', scope: 'a' } })
  }

  it('rolls a value that changes with the scene, and reads only the value', async () => {
    const w = await view()
    await w.setProps({ text: '1,204', scope: 'b' })
    expect(w.find('[data-testid="odometer-roll"]').exists()).toBe(true)
    expect(w.find('[data-testid="odometer-roll"]').attributes('aria-hidden')).toBe('true')
    expect(w.find('.sr-only').text()).toBe('1,204')
  })

  it('shows a change in the same scene as it is, as the words count up while typing', async () => {
    const w = await view()
    await w.setProps({ text: '557' })
    expect(w.find('[data-testid="odometer-roll"]').exists()).toBe(false)
    expect(w.text()).toBe('557')
  })
})
