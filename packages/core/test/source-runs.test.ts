import { describe, expect, it, vi } from 'vitest'
import { newNames, sourceRuns } from '../src'

// Whose words a proposal is made of (docs/start-with-ai, "The writer's words and Shiro's").

const braindump =
  'Maëlle, seventies, a retired mapmaker in Brittany. She finds his maps of an island that doesn’t exist. Her daughter Gwen thinks she’s losing it.'

const mine = (text: string, material = braindump) =>
  sourceRuns(text, material)
    .filter((r) => r.from === 'writer')
    .map((r) => r.text)

describe('source runs', () => {
  it('marks runs of the writer’s words, and leaves Shiro’s', () => {
    const text = 'A retired mapmaker rows out to find an island that doesn’t exist.'
    expect(mine(text)).toEqual(['A retired mapmaker', 'an island that doesn’t exist'])
    expect(
      sourceRuns(text, braindump)
        .map((r) => r.text)
        .join(''),
    ).toBe(text)
  })

  it('needs two words in a row: one word alone is anyone’s', () => {
    expect(mine('The island waits.')).toEqual([])
  })

  it('reads past case, accents and French elision', () => {
    const fr = 'Maëlle trouve les cartes d’une île qui n’existe pas.'
    expect(mine('MAELLE TROUVE les cartes', fr)).toEqual(['MAELLE TROUVE les cartes'])
    expect(mine('Elle voit une île qui n’existe pas.', fr)).toEqual(['une île qui n’existe pas'])
  })

  it('reads the material’s words once, not again at each keystroke', () => {
    const material = `${braindump} `.repeat(2000)
    sourceRuns('Maëlle, seventies', material)
    const fold = vi.spyOn(String.prototype, 'normalize')
    // The next keystroke, in the same material (a copy of it, as a store gives it again).
    expect(mine('Maëlle, seventies, a', material.slice(0))).toEqual(['Maëlle, seventies, a'])
    expect(fold.mock.calls.length).toBeLessThan(20)
    fold.mockRestore()
  })

  it('does not shade Shiro’s words for two small words the material also has', () => {
    const material =
      'The history of the town is told in the ledgers. It said that the river rose, or a dam broke, and that the mill was lost.'
    expect(
      mine('Most of the time, she thinks that the sea is a door, or a wall.', material),
    ).toEqual([])
    // The writer's own run is still theirs, from its first word that is not small.
    expect(mine('She knew that the river rose at night.', material)).toEqual(['the river rose'])
  })

  it('is all Shiro’s with no material', () => {
    expect(sourceRuns('A line.', '')).toEqual([{ text: 'A line.', from: 'shiro' }])
  })
})

describe('new names', () => {
  it('finds a capitalised word the material and the cast do not have, not a sentence’s first word', () => {
    expect(newNames('Old Per tells her about Yann. Gwen sees fog.', braindump, ['Yann'])).toEqual([
      'Per',
    ])
    expect(newNames('Maëlle and Gwen walk.', braindump)).toEqual([])
  })
})
