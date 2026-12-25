import type { Entry } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import { entryCoverPrompt, entryPrompt, imageCredits } from '../src'

describe('images', () => {
  it('prices Cloud images in credits', () => {
    expect(imageCredits('fal-ai/flux/schnell', 4)).toBe(12)
    expect(imageCredits('fal-ai/flux-pro/kontext', 4)).toBe(160)
    expect(imageCredits('nope', 4)).toBe(0)
  })

  it('builds a portrait prompt from the entry’s fields', () => {
    const e = {
      id: 'e',
      kind: 'character',
      name: 'Mara Vey',
      path: '',
      aliases: [],
      data: { age: 34, appearance: 'Salt-grey eyes, a scar along the jaw.', role: 'Pilot' },
      body: '',
      include: 'auto',
      relations: [],
      media: [],
    } as unknown as Entry
    expect(entryPrompt(e, 'A harbour town on a cold coast')).toBe(
      'Portrait of Mara Vey, age 34. Salt-grey eyes, a scar along the jaw. Role: Pilot. Setting: A harbour town on a cold coast',
    )
  })

  it('builds a cover prompt: the world around the entry, never a face', () => {
    const entry = (kind: string, data: Record<string, unknown>) =>
      ({ id: 'e', kind, name: 'Mara Vey', data, media: [] }) as unknown as Entry
    expect(
      entryCoverPrompt(entry('character', { role: 'Pilot', wants: 'One clean run home.' })),
    ).toBe(
      'A wide banner of the world of Mara Vey, with no one in close-up. Their role: Pilot. What they want: One clean run home.',
    )
    expect(
      entryCoverPrompt({
        ...entry('place', { place_kind: 'harbour town', description: 'Grey stone quays.' }),
        name: 'Port Laurent',
      }),
    ).toBe('A wide banner of Port Laurent, harbour town. Grey stone quays.')
  })
})
