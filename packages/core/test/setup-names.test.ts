import { describe, expect, it } from 'vitest'
import { builtinTemplates, fillSetupNames, setupNames, type BookTemplate } from '../src'

// Setup screens call a character with no name yet by its role (docs/templates/README.md,
// “Setup screens”): "The loss of the mentor", never "The loss of Mentor", its placeholder name.
const fantasy = (lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') =>
  builtinTemplates(lang).find((t) => t.kind === 'book' && t.id === 'fantasy') as BookTemplate

describe('a character with no name yet, on the setup screens', () => {
  it('goes by its role, a capital where a sentence starts', () => {
    const names = setupNames(fantasy('en'))
    expect(fillSetupNames('The loss of {{cast.mentor}}', names)).toBe('The loss of the mentor')
    expect(fillSetupNames('{{cast.mentor}} is gone. {{cast.lead}} goes on.', names)).toBe(
      'The mentor is gone. The hero goes on.',
    )
  })

  it('goes by its name once it has one', () => {
    const names = setupNames(fantasy('en'), { mentor: 'Orrin' })
    expect(fillSetupNames('The loss of {{cast.mentor}}', names)).toBe('The loss of Orrin')
  })

  it('reads as French does: "du mentor", "au mentor", "sans le mentor"', () => {
    const names = setupNames(fantasy('fr'))
    expect(fillSetupNames('La perte de {{cast.mentor}}', names, 'fr')).toBe('La perte du mentor')
    expect(fillSetupNames('Ce qui arrive à {{cast.mentor}}', names, 'fr')).toBe(
      'Ce qui arrive au mentor',
    )
    expect(fillSetupNames('Sans {{cast.mentor}}', names, 'fr')).toBe('Sans le mentor')
    expect(fillSetupNames('{{cast.mentor}} part.', names, 'fr')).toBe('Le mentor part.')
  })

  it('has a role for every name question of every built-in template, in both languages', () => {
    const missing = (['en', 'fr'] as const).flatMap((lang) =>
      (builtinTemplates(lang).filter((t) => t.kind === 'book') as BookTemplate[]).flatMap((t) =>
        t.ask
          .filter((q) => q.type === 'name' && q.into?.startsWith('cast.') && !q.called)
          .map((q) => `${lang} ${t.id} ${q.id}`),
      ),
    )
    expect(missing).toEqual([])
  })
})
