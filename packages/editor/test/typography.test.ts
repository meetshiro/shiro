import { describe, expect, it } from 'vitest'
import { NBSP, NNBSP, typeText } from '../src/typography'

describe('English typography', () => {
  it('curls quotes and apostrophes', () => {
    expect(typeText(`"It's late," she said. 'Fine.'`, 'en')).toBe('“It’s late,” she said. ‘Fine.’')
  })
  it('makes ellipses and dashes', () => {
    expect(typeText('Wait... no -- yes --- go', 'en')).toBe('Wait… no – yes — go')
  })
  it('can leave hyphens alone', () => {
    expect(typeText('a -- b', 'en', { dashes: false })).toBe('a -- b')
  })
})

describe('French typography', () => {
  it('inserts non-breaking spaces before : ; ! ?', () => {
    expect(typeText('Quoi ? Vraiment ! Oui ; non : peut-être', 'fr')).toBe(
      `Quoi${NNBSP}? Vraiment${NNBSP}! Oui${NNBSP}; non${NBSP}: peut-être`,
    )
  })
  it('adds the space when the writer typed none', () => {
    expect(typeText('Quoi?! Ici:', 'fr')).toBe(`Quoi${NNBSP}?! Ici${NBSP}:`)
  })
  it('turns quotes into guillemets with non-breaking spaces', () => {
    expect(typeText('Il dit "bonjour" et partit', 'fr')).toBe(
      `Il dit «${NBSP}bonjour${NBSP}» et partit`,
    )
    expect(typeText('<<Viens>>', 'fr')).toBe(`«${NBSP}Viens${NBSP}»`)
  })
  it('uses the apostrophe and the dialogue dash', () => {
    expect(typeText("- L'eau monte.", 'fr')).toBe(`—${NBSP}L’eau monte.`)
  })
  it('leaves times and URLs alone', () => {
    expect(typeText('À 12:30 sur https://meetshiro.com', 'fr')).toBe(
      'À 12:30 sur https://meetshiro.com',
    )
  })
  it('follows France in Belgium and Switzerland', () => {
    expect(typeText('Quoi ?', 'fr', { spelling: 'fr-BE' })).toBe(`Quoi${NNBSP}?`)
    expect(typeText('Quoi?', 'fr', { spelling: 'fr-CH' })).toBe(`Quoi${NNBSP}?`)
  })
})

describe('Quebec French typography', () => {
  const qc = { spelling: 'fr-CA' } as const
  it('keeps ; ! ? against the word, and takes away a plain space before them', () => {
    expect(typeText('Quoi ? Vraiment ! Oui ; non', 'fr', qc)).toBe('Quoi? Vraiment! Oui; non')
    expect(typeText('Quoi?! Ici', 'fr', qc)).toBe('Quoi?! Ici')
  })
  it('leaves a narrow space the writer chose', () => {
    expect(typeText(`Quoi${NNBSP}?`, 'fr', qc)).toBe(`Quoi${NNBSP}?`)
  })
  it('spaces the colon and the guillemets as France does', () => {
    expect(typeText('Il dit : "bonjour"', 'fr', qc)).toBe(`Il dit${NBSP}: «${NBSP}bonjour${NBSP}»`)
    expect(typeText('Ici:', 'fr', qc)).toBe(`Ici${NBSP}:`)
  })
})

describe('leading apostrophes while typing', () => {
  it('turns an opening quote before ’tis, ’em and ’90s into an apostrophe', async () => {
    const { typeText } = await import('../src/typography')
    expect(typeText(`'Tis late, tell 'em. The '90s. Rock 'n' roll.`, 'en')).toBe(
      '’Tis late, tell ’em. The ’90s. Rock ’n’ roll.',
    )
    expect(typeText(`'Hello,' she said.`, 'en')).toBe('‘Hello,’ she said.')
  })
})

describe('autocorrect', () => {
  it('puts slips right, capitalises sentences and fixes two capitals', async () => {
    const { applyRules, autocorrectRules } = await import('../src/typography')
    const rules = autocorrectRules('en', {
      typos: true,
      capitals: true,
      replacements: [['tk', 'to come']],
    })
    const type = (text: string) => {
      let out = ''
      for (const ch of text) {
        out += ch
        const hit = applyRules(out, rules)
        if (hit) out = out.slice(0, hit.from) + hit.text
      }
      return out
    }
    expect(type('teh cat. she ran tk. THis end, e.g. this ')).toBe(
      'The cat. She ran to come. This end, e.g. this ',
    )
  })
})
