import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { HINDI_WORDS } from '@shiro/core/hindi-words'
import { loadModule } from 'hunspell-asm'
import { beforeAll, describe, expect, it } from 'vitest'
import { hindiWord, suggestHindi } from '../src/spell/hindi'

const file = (f: string) =>
  readFile(join(process.cwd(), 'node_modules/@ashukr321/typefix-dictionary-hi', f))
let ok: (w: string) => boolean
let suggest: (w: string) => string[]
beforeAll(async () => {
  const f = await loadModule()
  const h = f.create(
    f.mountBuffer(await file('index.aff'), 'hi.aff'),
    f.mountBuffer(await file('index.dic'), 'hi.dic'),
  )
  ok = (w) => hindiWord(w, (x) => h.spell(x))
  suggest = (w) => suggestHindi(w, (x) => h.suggest(x))
})

describe('Hindi spelling', () => {
  it('knows words in their forms', () => {
    const right =
      'और हिंदी हिन्दी गए गये आँख आंख लड़कियों खिड़कियों दरवाज़े मुस्कुराया चिल्लाई पढ़ूँगा धीरे-धीरे बहुएँ कहानियाँ बोलकर भागते जीतकर बुदबुदाई'
    expect(right.split(' ').filter((w) => !ok(w))).toEqual([])
  })
  it('stops at slips the list lets through, and corrects them', () => {
    for (const [slip, right] of [
      ['नही', 'नहीं'],
      ['मे', 'में'],
      ['लडका', 'लड़का'],
      ['उन्होने', 'उन्होंने'],
      ['कृप्या', 'कृपया'],
    ] as const) {
      expect(ok(slip), slip).toBe(false)
      expect(suggest(slip)[0]).toBe(right)
    }
    expect(ok('किताबब')).toBe(false)
    expect(suggest('किताबब')).toContain('किताब')
  })
  it('knows the words Hindi uses most', () => {
    const words = HINDI_WORDS.split(' ')
    const lost = (n: number) => words.slice(0, n).filter((w) => w.length > 1 && !ok(w))
    expect(lost(1000).length).toBeLessThan(10)
  })
})
