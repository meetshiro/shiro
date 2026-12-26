// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { ALL_SPELLINGS, type Spelling } from '@shiro/core'
import { loadModule } from 'hunspell-asm'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  DICTIONARIES,
  DictionaryError,
  dictionaryFor,
  downloadDictionary,
  installedDictionaries,
  JSDELIVR,
  memoryStore,
  MIRROR,
  readDictionary,
  removeDictionary,
  sizeOf,
  sources,
  thesaurusFor,
  type Dictionary,
} from '../src/dictionaries/store'

// The files as the mirror and jsDelivr serve them: the pinned npm packages, and the thesauri this
// repository builds (thesauri/, laid out like packages).
const file = (d: Dictionary, f: string) =>
  readFileSync(join(__dirname, d.npm ? '../node_modules' : '../thesauri', d.package, f))
const pkg = JSON.parse(readFileSync(join(__dirname, '../package.json'), 'utf8')) as {
  devDependencies: Record<string, string>
}
const gb = dictionaryFor('en-GB')!
const en = thesaurusFor('en')!

/** A fetch that answers from the pinned files, or as each host is told to. */
function fakeFetch(hosts: Record<string, 'files' | 404 | 'garbled' | 'down'>, seen: string[] = []) {
  return (async (input: string | URL | Request) => {
    const url = String(input)
    seen.push(url)
    const how = hosts[new URL(url).origin] ?? 'down'
    if (how === 'down') throw new TypeError('Failed to fetch')
    if (how === 404) return new Response('Not found', { status: 404 })
    const [, name, version, f] = /\/([a-z-]+)@([\d.-]+)\/(index\.\w+)$/.exec(url)!
    const d = DICTIONARIES.find((x) => x.package === name && x.version === version)!
    const body = how === 'garbled' ? new TextEncoder().encode('SET UTF-8\n') : file(d, f!)
    return new Response(body as BodyInit)
  }) as typeof fetch
}

describe('dictionary catalogue', () => {
  it('has a dictionary for every spelling, French regions sharing Grammalecte', () => {
    // Japanese has no Hunspell dictionary to download: its books are not spellchecked.
    const NONE = ['ja-JP']
    for (const s of ALL_SPELLINGS)
      if (NONE.includes(s)) expect(dictionaryFor(s), s).toBeUndefined()
      else expect(dictionaryFor(s), s).toBeDefined()
    expect(dictionaryFor('en-US')!.package).toBe('dictionary-en')
    expect(dictionaryFor('en-AU')!.package).toBe('dictionary-en-au')
    for (const s of ['fr-FR', 'fr-CA', 'fr-BE', 'fr-CH'] as const)
      expect(dictionaryFor(s)!.package).toBe('dictionary-fr')
  })

  it('has a thesaurus for each language Shiro writes in', () => {
    expect(thesaurusFor('en')!.package).toBe('shiro-thesaurus-en')
    expect(thesaurusFor('fr')!.package).toBe('shiro-thesaurus-fr')
    expect(thesaurusFor('de')).toBeUndefined()
    // Spelling and synonyms never stand in for each other.
    expect(DICTIONARIES.filter((d) => d.kind === 'thesaurus').map((d) => d.id)).toEqual([
      'thesaurus-en',
      'thesaurus-fr',
    ])
  })

  it('matches the pinned packages and built thesauri byte for byte, so downloads are checked', () => {
    for (const d of DICTIONARIES) {
      if (d.npm) expect(pkg.devDependencies[d.package], d.package).toBe(d.version)
      for (const [f, want] of Object.entries(d.files)) {
        const data = file(d, f)
        expect(data.length, `${d.id} ${f}`).toBe(want.size)
        expect(createHash('sha256').update(data).digest('hex')).toBe(want.sha256)
      }
    }
  })

  it('tries Shiro’s mirror first, then jsDelivr, at the pinned version', () => {
    expect(sources(gb, 'index.dic')).toEqual([
      `${MIRROR}/dictionary-en-gb@3.0.0/index.dic`,
      `${JSDELIVR}/dictionary-en-gb@3.0.0/index.dic`,
    ])
    expect(sources({ ...gb, mirror: false }, 'index.aff')).toEqual([
      `${JSDELIVR}/dictionary-en-gb@3.0.0/index.aff`,
    ])
  })

  it('has every dictionary on Shiro’s mirror, so none depends on another host', () => {
    expect(DICTIONARIES.filter((d) => !d.mirror).map((d) => d.id)).toEqual([])
  })

  it('serves the thesauri from Shiro’s mirror only: they are not npm packages', () => {
    expect(sources(en, 'index.thesaurus')).toEqual([
      `${MIRROR}/shiro-thesaurus-en@${en.version}/index.thesaurus`,
    ])
  })
})

describe('dictionary downloads', () => {
  it('keeps the files from the mirror, with progress, and removes them', async () => {
    const store = memoryStore()
    const seen: string[] = []
    const steps: number[] = []
    await downloadDictionary(gb, store, {
      fetch: fakeFetch({ [MIRROR]: 'files' }, seen),
      onProgress: (done) => steps.push(done),
    })
    expect(seen.every((u) => u.startsWith(MIRROR))).toBe(true)
    expect(steps.at(-1)).toBe(sizeOf(gb))
    expect(await installedDictionaries(store)).toEqual(['en-GB'])
    expect((await readDictionary(gb, store))!['index.dic']!.length).toBe(
      gb.files['index.dic']!.size,
    )
    await removeDictionary(gb, store)
    expect(await installedDictionaries(store)).toEqual([])
  })

  it('falls back to jsDelivr when the mirror is missing, down or serves other bytes', async () => {
    for (const how of [404, 'down', 'garbled'] as const) {
      const store = memoryStore()
      await downloadDictionary(gb, store, {
        fetch: fakeFetch({ [MIRROR]: how, 'https://cdn.jsdelivr.net': 'files' }),
      })
      expect(await installedDictionaries(store), String(how)).toEqual(['en-GB'])
    }
  })

  it('downloads a thesaurus the same way, and keeps it beside the spelling dictionaries', async () => {
    const store = memoryStore()
    const fetch = fakeFetch({ [MIRROR]: 'files' })
    await downloadDictionary(gb, store, { fetch })
    await downloadDictionary(en, store, { fetch })
    expect(await installedDictionaries(store)).toEqual(['en-GB', 'thesaurus-en'])
    await removeDictionary(en, store)
    expect(await installedDictionaries(store)).toEqual(['en-GB'])
  })

  it('keeps nothing when no source serves the right bytes', async () => {
    const store = memoryStore()
    const run = downloadDictionary(gb, store, {
      fetch: fakeFetch({ [MIRROR]: 'garbled', 'https://cdn.jsdelivr.net': 404 }),
    })
    await expect(run).rejects.toBeInstanceOf(DictionaryError)
    expect(await store.keys()).toEqual([])
  })
})

describe('spelling variants', () => {
  let factory: Awaited<ReturnType<typeof loadModule>>
  beforeAll(async () => {
    factory = await loadModule()
  }, 30000)

  /** The words a spelling's dictionary rejects, as the worker checks them. */
  function wrong(s: Spelling, words: string[]): string[] {
    const d = dictionaryFor(s)!
    const mount = (f: string) => factory.mountBuffer(new Uint8Array(file(d, f)), `${s}-${f}`)
    const speller = factory.create(mount('index.aff'), mount('index.dic'))
    const out = words.filter((w) => !speller.spell(w))
    speller.dispose()
    return out
  }

  it('hold each variant to its own spelling', () => {
    const words = ['colour', 'color', 'realise', 'realize', 'centre', 'center']
    expect(wrong('en-US', words)).toEqual(['colour', 'realise', 'centre'])
    expect(wrong('en-GB', words)).toEqual(['color', 'realize', 'center'])
    expect(wrong('en-CA', words)).toEqual(['color', 'realise', 'center'])
    expect(wrong('en-AU', words)).toEqual(['color', 'realize', 'center'])
    expect(wrong('fr-CA', ['couleur', 'colour'])).toEqual(['colour'])
  })
})
