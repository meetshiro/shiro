import { describe, expect, it } from 'vitest'
import {
  DOT_COLOURS,
  dropSkillQuery,
  skillColour,
  skillInitials,
  skillQuery,
} from '../src/components/shell/skillDots'

describe('# for skills in the message box', () => {
  it('opens on a # that starts the draft or follows a space', () => {
    expect(skillQuery('#')).toBe('')
    expect(skillQuery('#dia')).toBe('dia')
    expect(skillQuery('Tighten this #line')).toBe('line')
    expect(skillQuery('Écris #élégie')).toBe('élégie')
  })

  it('leaves numbers, colours and words with a # inside as text', () => {
    expect(skillQuery('chapter #4')).toBeNull()
    expect(skillQuery('the wall was #ffcc00')).toBe('ffcc00')
    expect(skillQuery('C#')).toBeNull()
    expect(skillQuery('#dia and more')).toBeNull()
    expect(skillQuery('')).toBeNull()
  })

  it('takes the typed #word out once a skill is picked', () => {
    expect(dropSkillQuery('Tighten this #lin')).toBe('Tighten this ')
    expect(dropSkillQuery('#')).toBe('')
    expect(dropSkillQuery('#dia')).toBe('')
  })
})

describe('skill dots', () => {
  it('shows up to two initials, skipping small words', () => {
    expect(skillInitials('Dialogue pass')).toBe('DP')
    expect(skillInitials('Save the Cat')).toBe('SC')
    expect(skillInitials('Goal, conflict, outcome')).toBe('GC')
    expect(skillInitials('Harbour noir')).toBe('HN')
    expect(skillInitials('voice')).toBe('V')
    expect(skillInitials('The')).toBe('T')
  })

  it('gives each skill the same colour every time', () => {
    expect(skillColour('dialogue-pass')).toBe(skillColour('dialogue-pass'))
    for (const n of ['a', 'save-the-cat', 'harbour-noir', 'line-pass'])
      expect(DOT_COLOURS).toContain(skillColour(n))
  })
})
