import { describe, expect, it } from 'vitest'
import { proofHindi, tidyDevanagari, hindiVariantCounts } from '../src/hindi/proof'
import { matras, metreOf, verseLine, verseSyllables } from '../src/hindi/verse'

const fixed = (t: string) => {
  let out = t
  for (const h of proofHindi(t).reverse())
    if (h.fix !== undefined) out = out.slice(0, h.from) + h.fix + out.slice(h.to)
  return out
}

describe('the checks of a Hindi text', () => {
  it('put the danda and its spaces right', () => {
    expect(fixed('वह चला गया | फिर लौटा ।कोई नहीं था।।')).toBe('वह चला गया। फिर लौटा। कोई नहीं था॥')
    expect(fixed('वह गया। वह आया। वह सोया.')).toBe('वह गया। वह आया। वह सोया।')
    // A book that ends its sentences with a full stop keeps doing so; डॉ. is an abbreviation.
    expect(fixed('वह गया. वह आया.')).toBe('वह गया. वह आया.')
    expect(fixed('डॉ. शर्मा आए। वे बैठे।')).toBe('डॉ. शर्मा आए। वे बैठे।')
  })
  it('tell a visarga from a colon', () => {
    expect(fixed('अत: उसे दु:ख हुआ। प्राय: वह कहताः चलो।')).toContain('अतः उसे दुःख हुआ। प्रायः')
    expect(fixed('उसने कहाः “चलो।”')).toBe('उसने कहा: “चलो।”')
    expect(fixed('अंत: सब ठीक')).toBe('अंत: सब ठीक')
  })
  it('correct the common slips and leave right words alone', () => {
    expect(fixed('घर मे कोई नही था। लडका पढता रहा।')).toBe('घर में कोई नहीं था। लड़का पढ़ता रहा।')
    expect(fixed('उसने कहा की वह आएगा क्योंकी बारिश है।')).toBe(
      'उसने कहा कि वह आएगा क्योंकि बारिश है।',
    )
    const right =
      'राम की किताब मेज़ पर थी। उसने कहा कि माँ की याद आती है। मैंने उसकी बात सुनी और उसके लिए चाय बनाई। वह काम कर रहा था।'
    expect(proofHindi(right)).toEqual([])
  })
  it('join endings to their pronoun and कर to its verb, outside speech', () => {
    expect(fixed('उस ने देखा और उस के लिए मुझ से पूछा। वह देख कर हँसा।')).toBe(
      'उसने देखा और उसके लिए मुझसे पूछा। वह देखकर हँसा।',
    )
    expect(fixed('“उस ने देखा,” वह बोला।')).toBe('“उस ने देखा,” वह बोला।')
  })
  it('put letters typed in the wrong order back', () => {
    expect(tidyDevanagari('अाज मेंं काेई')).toBe('आज में कोई')
    expect(tidyDevanagari('\u095b\u0930\u093e')).toBe('\u091c\u093c\u0930\u093e')
    expect(proofHindi('अाज')[0]).toMatchObject({ kind: 'letters', fix: 'आज' })
    expect(proofHindi('\u095bरूर')).toEqual([])
  })
  it('hold a word to the spelling the book uses most', () => {
    expect(fixed('वे गए। वह गये। सब गए।')).toBe('वे गए। वह गए। सब गए।')
    expect(fixed('हिन्दी, हिन्दी और हिंदी।')).toBe('हिन्दी, हिन्दी और हिन्दी।')
    expect(fixed('वहाँ और वहां, वहाँ।')).toBe('वहाँ और वहाँ, वहाँ।')
    // Two words, not two spellings.
    expect(proofHindi('राज और राज़, हंस और हँस, सजा और सज़ा।')).toEqual([])
    const book = hindiVariantCounts('नयी नयी नयी')
    expect(proofHindi('एक नई बात।', book)[0]).toMatchObject({ rule: 'variant', fix: 'नयी' })
  })
})

describe('mātrās', () => {
  it('weigh syllables as prosody does', () => {
    const n = (w: string) => matras(w)
    expect([n('कमल'), n('राम'), n('हँस'), n('हंस'), n('अभ्यास'), n('अंश')]).toEqual([
      3, 3, 2, 3, 5, 3,
    ])
    expect([n('तुम्हारा'), n('कन्हैया'), n('सत्य'), n('धर्म'), n('प्रेम'), n('दुःख')]).toEqual([
      5, 5, 3, 3, 3, 3,
    ])
    expect(verseSyllables('विद्यार्थी').map((s) => s.weight)).toEqual([2, 2, 2])
  })
  it('know a doha and a chaupai', () => {
    const doha = ['बुरा जो देखन मैं चला, बुरा न मिलिया कोय।', 'जो दिल खोजा आपना, मुझसे बुरा न कोय॥']
    expect(matras('जो दिल खोजा आपना')).toBe(13)
    expect(matras('मुझसे बुरा न कोय')).toBe(11)
    expect(metreOf([doha[1]!, doha[1]!])).toBe('doha')
    expect(metreOf(['मंगल भवन अमंगल हारी', 'द्रवहु सुदसरथ अजिर बिहारी'])).toBe('chaupai')
    expect(metreOf(['वह गया', 'फिर लौट आया था कल'])).toBeNull()
  })
})

it('measures a line as its poet reads it', () => {
  const line = verseLine('मेरे राम')
  expect(line.matras).toBe(7)
  expect(line.ends).toEqual([4, 7])
  // मे read short.
  expect(verseLine('मेरे राम', new Set([0])).matras).toBe(6)
})
