import { afterEach, describe, expect, it } from 'vitest'
import {
  createSpeaker,
  languageName,
  pickVoice,
  voiceLanguages,
  voiceRegion,
  voicesFor,
  type Voice,
} from '../src/speech'
import { sentencesOf } from '../src/composables/useReadText'

const voices = [
  { voiceURI: 'ava', name: 'Ava', lang: 'en-US', localService: true, default: false },
  { voiceURI: 'daniel', name: 'Daniel', lang: 'en-GB', localService: true, default: true },
  { voiceURI: 'g', name: 'Google US English', lang: 'en-US', localService: false, default: false },
  { voiceURI: 'amelie', name: 'Amélie', lang: 'fr_CA', localService: true, default: false },
]

afterEach(() => {
  delete (globalThis as { speechSynthesis?: unknown }).speechSynthesis
})

describe('read aloud voices', () => {
  it('offers only the voices on this device, and the shell’s own', async () => {
    ;(globalThis as { speechSynthesis?: unknown }).speechSynthesis = { getVoices: () => voices }
    const list = await createSpeaker({
      voices: async () => [{ id: 'fr', name: 'Speech Dispatcher', lang: 'fr' }],
      speak: async () => {},
      stop: async () => {},
    }).voices()
    expect(list.map((v) => v.id)).toEqual(['web:ava', 'web:daniel', 'web:amelie', 'native:fr'])
    expect(voicesFor(list, 'fr').map((v) => v.name)).toEqual(['Amélie', 'Speech Dispatcher'])
  })

  it('reads with the writer’s voice while it is installed, else the system default', () => {
    const list: Voice[] = [
      { id: 'web:ava', name: 'Ava', lang: 'en-US' },
      { id: 'web:daniel', name: 'Daniel', lang: 'en-GB', default: true },
    ]
    expect(pickVoice(list, 'en', 'web:ava')?.name).toBe('Ava')
    expect(pickVoice(list, 'en', 'web:gone')?.name).toBe('Daniel')
    expect(pickVoice(list, 'fr', null)).toBeNull()
  })
})

describe('read aloud languages', () => {
  it('names languages and regions from the system, in the interface language', () => {
    expect(languageName('es', 'en')).toBe('Spanish')
    expect(languageName('es', 'fr')).toBe('Espagnol')
    expect(voiceRegion('en-GB', 'en')).toBe('United Kingdom')
    expect(voiceRegion('fr_CA', 'fr')).toBe('Canada')
    expect(voiceRegion('fr', 'en')).toBe('')
  })

  it('finds every language this device can speak, and a voice for any of them', () => {
    const list: Voice[] = [
      { id: 'a', name: 'Mónica', lang: 'es-ES', default: true },
      { id: 'b', name: 'Paulina', lang: 'es_MX' },
      { id: 'c', name: 'Kyoko', lang: 'ja-JP' },
    ]
    expect(voiceLanguages(list)).toEqual(['es', 'ja'])
    expect(pickVoice(list, 'es', 'b')?.name).toBe('Paulina')
    expect(pickVoice(list, 'es', undefined)?.name).toBe('Mónica')
    expect(pickVoice(list, 'el', null)).toBeNull()
  })

  it('reads plain paragraphs one sentence at a time, keeping their paragraph', () => {
    expect(sentencesOf(['Hola. ¿Qué tal?', '', 'Adiós.'], 'es')).toEqual([
      { para: 0, text: 'Hola.' },
      { para: 0, text: '¿Qué tal?' },
      { para: 2, text: 'Adiós.' },
    ])
  })
})
