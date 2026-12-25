import { describe, expect, it } from 'vitest'
import { builtinTemplates, choicesInBook, type TemplateQuestion, type TextTemplate } from '../src'

// The questions sheet offers only the cast the book has, by name (docs/templates/README.md,
// “Questions when an item is made”).

const questioning = builtinTemplates('en').find(
  (t) => t.kind === 'scene' && t.id === 'questioning',
) as TextTemplate & { ask: TemplateQuestion[] }

describe('a question whose choices name the cast', () => {
  it('offers the cast the book has, under their names, and the choices that name no one', () => {
    const who = questioning.ask.find((q) => q.id === 'who')!
    const shown = choicesInBook(who, { 'cast.suspect-1': 'Ruth', 'cast.culprit': 'Bram' })
    expect(shown.map((c) => c.label)).toEqual(['Ruth', 'Bram', 'A witness'])
  })
})
