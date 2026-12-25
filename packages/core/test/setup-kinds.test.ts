import { describe, expect, it } from 'vitest'
import {
  answerWords,
  keptPeople,
  listRows,
  listText,
  manyList,
  manyText,
  numberOf,
  peopleOf,
  peopleText,
  type SetupQuestion,
} from '../src'

const q = (p: Partial<SetupQuestion>): SetupQuestion => ({
  id: 'q',
  question: 'Q?',
  type: 'line',
  choices: [],
  default: '',
  ...p,
})

describe('setup kinds', () => {
  it('keeps a many answer a pick a line, once each', () => {
    expect(manyText(['a', ' b ', 'a', ''])).toBe('a\nb')
    expect(manyList('a\n\n b\n')).toEqual(['a', 'b'])
  })

  it('keeps a list a row a line, a row never breaking in two', () => {
    expect(listText(['One', 'Two\nlines', '  '])).toBe('One\nTwo lines')
    expect(listRows('One\n\nTwo')).toEqual(['One', 'Two'])
  })

  it('reads a number out of what was typed', () => {
    expect(numberOf('45,000')).toBe(45000)
    expect(numberOf('')).toBeNull()
  })

  it('reads people back, roles kept to the three, and leaves out the ones untouched or unnamed', () => {
    const a = peopleText([
      { name: 'Maëlle', role: 'lead', line: 'Wants to know why Yann left' },
      { name: 'Anaïg', role: 'supporting', line: '', added: true, why: 'She warns her' },
      { name: 'Per', role: 'mentioned', line: '', out: true },
      { name: ' ', role: 'supporting', line: '' },
    ])
    expect(peopleOf(a)).toHaveLength(4)
    expect(peopleOf('{"x":1}')).toEqual([])
    expect(peopleOf('not json')).toEqual([])
    expect(peopleOf('[{"name":"X","role":"villain"}]')[0]!.role).toBe('supporting')
    expect(keptPeople(a).map((p) => p.name)).toEqual(['Maëlle', 'Anaïg'])
  })

  it('says an answer in words, choices by their label', () => {
    const choices = [
      { id: 'c1', label: 'Losing control' },
      { id: 'c2', label: 'Getting stuck' },
    ]
    expect(answerWords(q({ type: 'many', choices }), 'c2\nBeing fooled')).toBe(
      'Getting stuck\nBeing fooled',
    )
    expect(answerWords(q({ type: 'choice', choices }), 'c1')).toBe('Losing control')
    expect(answerWords(q({ type: 'number', unit: 'words' }), '45000')).toBe('45000 words')
    expect(answerWords(q({ type: 'line', default: 'Shiro’s' }), undefined)).toBe('Shiro’s')
    expect(
      answerWords(
        q({ type: 'people' }),
        peopleText([{ name: 'Yann', role: 'supporting', line: 'Left the island' }]),
      ),
    ).toBe('Yann: Left the island')
  })
})
