import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  addMessages,
  createAppI18n,
  loadMessages,
  messages,
  wordsIn,
  wordsInEvery,
} from '../src/i18n/messages'

// The app loads one language at a time: each is about 420 KB of strings, and there will be many.
const SRC = join(__dirname, '..', 'src')
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return files(path)
    return /\.(ts|vue)$/.test(name) ? [path] : []
  })
}

describe('the interface strings load one language at a time', () => {
  it('no file of the app imports both languages at once', () => {
    // `i18n/index.ts` holds them all; so would a plain import of `en.ts`, `fr.ts` or any other.
    const eager = /from\s+'(?:\.\.?\/)+(?:i18n|i18n\/index|(?:i18n\/)?(?:en|fr|de|es|hi|ja))'/
    const typeOnly = /^import type /
    const found = files(SRC)
      .filter((f) => !f.endsWith(join('i18n', 'index.ts')))
      .flatMap((f) =>
        readFileSync(f, 'utf8')
          .split('\n')
          .filter((line) => eager.test(line) && !typeOnly.test(line))
          .filter((line) => f.includes(join('src', 'i18n')) || /i18n/.test(line))
          .map((line) => `${f.slice(SRC.length + 1)}: ${line.trim()}`),
      )
    expect(found).toEqual([])
  })

  it('words what goes into a book through wordsIn, never with the locale option of t', () => {
    // `t(key, params, { locale })` answers in English when that language has not loaded.
    const forced = /\{\s*locale\s*(:[^}]*)?\}\s*\)|,\s*in(Book|Text)\s*\)/
    const found = files(SRC)
      .filter((f) => !f.includes(join('src', 'i18n')))
      .flatMap((f) =>
        readFileSync(f, 'utf8')
          .split('\n')
          .filter((line) => /\bt\(/.test(line) && forced.test(line))
          .map((line) => `${f.slice(SRC.length + 1)}: ${line.trim()}`),
      )
    expect(found).toEqual([])
  })

  it('an i18n instance made before a language loads shows it once it has', async () => {
    delete messages.fr
    const i18n = createAppI18n('fr')
    const fr = await loadMessages('fr')
    expect(messages.fr).toBe(fr)
    expect(i18n.global.t('lens.write')).toBe(fr.lens.write)
    // A language already here is not fetched again, and one added by hand reaches the instance.
    expect(await loadMessages('fr')).toBe(fr)
    addMessages('en', { ...fr, lens: { ...fr.lens, write: 'Write' } })
    i18n.global.locale.value = 'en'
    expect(i18n.global.t('lens.write')).toBe('Write')
    delete messages.en
    delete messages.fr
  })

  it('words a book in its own language, fetched first, whatever the interface is in', async () => {
    delete messages.fr
    const en = await loadMessages('en')
    const i18n = createAppI18n('en')
    const t = i18n.global.t as never
    const inFrench = await wordsIn(t, 'fr')
    expect(messages.fr).toBeDefined()
    expect(inFrench('write.firstScene')).toBe(messages.fr!.write.firstScene)
    expect(inFrench('write.firstScene')).not.toBe(en.write.firstScene)
    // A language Shiro has no strings for is worded in English.
    expect((await wordsIn(t, 'it'))('write.firstScene')).toBe(en.write.firstScene)
    const inEvery = await wordsInEvery(t)
    expect(inEvery('fr', 'write.firstChapter')).toBe(messages.fr!.write.firstChapter)
    expect(inEvery('en', 'write.firstChapter')).toBe(en.write.firstChapter)
  })

  it('says so when a language is asked for before it has loaded, and fetches it', async () => {
    delete messages.fr
    await loadMessages('en')
    const i18n = createAppI18n('en')
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    const t = i18n.global.t as (k: string, p: object, o: { locale: string }) => string
    t('write.firstScene', {}, { locale: 'fr' })
    expect(said).toHaveBeenCalledOnce()
    expect(String(said.mock.calls[0]![0])).toContain('"fr"')
    said.mockRestore()
    await loadMessages('fr')
    expect(t('write.firstScene', {}, { locale: 'fr' })).toBe(messages.fr!.write.firstScene)
  })
})
