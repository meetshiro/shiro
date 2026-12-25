import { describe, expect, it } from 'vitest'
import {
  guessLegacy,
  inscript,
  keyboardChart,
  legacyFont,
  legacyToUnicode,
  remington,
  unicodeToKruti,
} from '../src'

const TEXT = `राम घर में किताब पढ़ रहा था। उसकी माँ ने कहा, “तुम कब तक पढ़ोगे?” वह मुस्कुराया और चिट्ठी लेकर बाहर निकल गया। धर्म, कर्म, प्रेम और शक्ति की बातें सब करते हैं; क्षमा और ज्ञान की कोई नहीं। विद्यार्थी, पूर्णिमा, स्त्री, कृष्ण, दृष्टि, श्रीमान, उन्हें, ख़ुशी, ज़मीन, लड़का, वर्षों, निर्मित, आर्थिक, डॉक्टर, रुपया, रूप, बुद्धि, अतः।`

describe('Hindi in the fonts before Unicode', () => {
  it('reads what Kruti Dev holds', () => {
    expect(legacyToUnicode('jke ?kj esa gSA')).toBe('राम घर में है।')
    expect(legacyToUnicode('fgUnh')).toBe('हिन्दी')
    expect(legacyToUnicode('/keZ fuekZ.k fo|kFkhZ')).toBe('धर्म निर्माण विद्यार्थी')
    expect(legacyToUnicode('jk"Vªh; f’k{kk')).toContain('शिक्षा')
  })
  it('goes to Kruti Dev and comes back the same', () => {
    const back = legacyToUnicode(unicodeToKruti(TEXT))
    expect(back.split(' ').filter((w, i) => w !== TEXT.split(' ')[i])).toEqual([])
    expect(/[\u0900-\u097f]/.test(unicodeToKruti(TEXT))).toBe(false)
  })
  it('knows the fonts by name, and the text without one', () => {
    expect(legacyFont('Kruti Dev 010')).toBe('krutidev')
    expect(legacyFont('KrutiDev050Bold')).toBe('krutidev')
    expect(legacyFont('DevLys 010')).toBe('devlys')
    expect(legacyFont('Walkman-Chanakya-905')).toBe('walkman')
    expect(legacyFont('ChanakyaUnicode')).toBeNull()
    expect(legacyFont('Mangal')).toBeNull()
    expect(guessLegacy(unicodeToKruti(TEXT))).toBe('krutidev')
    expect(guessLegacy('The dog ran up the hill and the ship sank with all hands lost.')).toBeNull()
    expect(guessLegacy('Le roi est mort, vive le roi. Ils ont dit que non.')).toBeNull()
    expect(guessLegacy(TEXT)).toBeNull()
  })
  it('types on the two keyboards', () => {
    expect([...'jec'].map(inscript).join('')).toBe('राम')
    expect(remington('jke')).toBe('राम')
    expect(remington('fgUnh')).toBe('हिन्दी')
    expect(keyboardChart('inscript')[1]![1]).toEqual({ code: 'KeyW', plain: 'ै', shift: 'ऐ' })
  })
})
