import { describe, expect, it } from 'vitest'
import { findPattern, fold, foldMapped } from '../src'

const finds = (q: string, text: string, o = {}) =>
  [...text.matchAll(findPattern({ query: q, ...o })!)].map((m) => m[0])

describe('searching Hindi', () => {
  it('keeps the vowels, which are marks', () => {
    expect(fold('की')).not.toBe(fold('का'))
    expect(fold('ज़रा आँख')).toBe(fold('जरा आंख'))
    expect(fold('\u095bरा')).toBe(fold('ज़रा'))
    expect(fold('Élise’s')).toBe("elise's")
    expect(fold('が')).not.toBe(fold('か'))
    expect(foldMapped('की').map).toEqual([0, 1])
  })
  it('finds a word however its nukta and nasals are written', () => {
    expect(finds('जरा', 'ज़रा जरा \u095bरा जारा')).toEqual(['ज़रा', 'जरा', '\u095bरा'])
    expect(finds('हिंदी', 'हिन्दी हिंदी हिदी')).toEqual(['हिन्दी', 'हिंदी'])
    expect(finds('हिन्दी', 'हिन्दी हिंदी')).toHaveLength(2)
    expect(finds('आंख', 'आँख आंख')).toHaveLength(2)
    expect(finds('जरा', 'ज़रा जरा', { caseSensitive: true })).toEqual(['जरा'])
  })
  it('ends a whole word after its vowels', () => {
    expect(finds('राम', 'राम रामा रामू', { wholeWord: true })).toEqual(['राम'])
    expect(finds('का', 'का काम मका', { wholeWord: true })).toEqual(['का'])
  })
})
