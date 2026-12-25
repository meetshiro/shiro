import { describe, expect, it } from 'vitest'
import { breakLook, ornamentById, TEXT_BREAKS, type ExportStyle } from '../src'

const style = (patch: Partial<ExportStyle> = {}): ExportStyle => ({
  id: 'mine',
  name: 'Mine',
  fonts: { heading: 'EB Garamond', body: 'EB Garamond' },
  opening: 'classic',
  ...patch,
})

describe('the line between scenes', () => {
  it('is the edition’s own text when the style sets nothing', () => {
    expect(breakLook(style(), '* * *')).toEqual({ kind: 'text', text: '* * *' })
    expect(breakLook(undefined, '#')).toEqual({ kind: 'text', text: '#' })
  })

  it('takes the style’s text over the edition’s, a blank line included', () => {
    expect(breakLook(style({ sceneBreak: '⁂' }), '* * *')).toEqual({ kind: 'text', text: '⁂' })
    expect(breakLook(style({ sceneBreak: '' }), '* * *')).toEqual({ kind: 'text', text: '' })
  })

  it('draws the style’s ornament over any text', () => {
    expect(breakLook(style({ ornament: 'fleuron', sceneBreak: '#' }), '* * *')).toEqual({
      kind: 'ornament',
      ornament: ornamentById('fleuron'),
    })
  })

  it('is a picture when the ornament is not one Shiro ships', () => {
    expect(breakLook(style({ ornament: 'assets/vine.png' }), '* * *')).toEqual({
      kind: 'image',
      src: 'assets/vine.png',
    })
  })

  it('offers a blank line among the text marks', () => {
    expect(TEXT_BREAKS).toContain('')
  })
})
