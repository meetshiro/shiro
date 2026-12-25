import { describe, expect, it } from 'vitest'
import { curveHint, curveTitle } from '../src/components/home/curveWords'
import { createShiroI18n } from '../src/i18n'

// The setup curve's title and hint (SetupCurve.vue) say what this template's writer is looking at.

const words = (locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') => {
  const i18n = createShiroI18n(locale)
  const t = (key: string, values?: Record<string, unknown>) =>
    i18n.global.t(key, values ?? {}) as string
  return { t, plural: (key: string, n: number) => i18n.global.t(key, n) as string }
}

describe('the setup curve’s hint', () => {
  it('names the two cards there are to drag, joined with or, in English', () => {
    const { t } = words('en')
    expect(curveHint(['First kiss', 'First night'], 'en', t)).toBe(
      'Drag “First kiss” or “First night” along the book, or use the arrow keys.',
    )
    expect(curveHint(['First kiss'], 'en', t)).toBe(
      'Drag “First kiss” along the book, or use the arrow keys.',
    )
    expect(curveHint([], 'en', t)).toBeNull()
  })

  it('names them in guillemets, joined with ou, in French', () => {
    const { t } = words('fr')
    expect(curveHint(['Premier baiser', 'Première nuit'], 'fr', t)).toBe(
      'Faites glisser « Premier baiser » ou « Première nuit » le long du livre, ou utilisez les flèches.',
    )
    expect(curveHint(['Premier baiser'], 'fr', t)).toBe(
      'Faites glisser « Premier baiser » le long du livre, ou utilisez les flèches.',
    )
    expect(curveHint([], 'fr', t)).toBeNull()
  })

  it('puts back one card or several', () => {
    const en = words('en')
    const fr = words('fr')
    const key = 'home.create.setup.curve.reset'
    expect([en.plural(key, 1), en.plural(key, 2)]).toEqual(['Put it back', 'Put them back'])
    expect([fr.plural(key, 1), fr.plural(key, 2)]).toEqual([
      'Remettre en place',
      'Les remettre en place',
    ])
  })
})

describe('the setup curve’s title', () => {
  const line = { question: 'dread', label: 'Dread', rises: ['first-wrong'] }

  it('is the line’s own when it has one', () => {
    const { t } = words('en')
    expect(curveTitle({ ...line, title: 'Where the heat lands' }, true, t)).toBe(
      'Where the heat lands',
    )
    expect(curveTitle({ ...line, title: 'Where the heat lands' }, false, t)).toBe(
      'Where the heat lands',
    )
  })

  it('is made from the label while the line is drawn, else the tension’s alone', () => {
    const en = words('en').t
    const fr = words('fr').t
    expect(curveTitle(line, true, en)).toBe('Dread and tension across the book')
    expect(curveTitle({ ...line, label: 'Effroi' }, true, fr)).toBe(
      'Effroi et tension au fil du livre',
    )
    expect(curveTitle(line, false, en)).toBe('How the tension runs')
    expect(curveTitle(null, false, en)).toBe('How the tension runs')
    expect(curveTitle(null, false, fr)).toBe('Comment monte la tension')
  })
})
