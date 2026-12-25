/// <reference lib="webworker" />
// Hunspell in a worker: dictionaries load and words are checked without blocking typing.
import { loadModule } from 'hunspell-asm'
import { devanagari, hindiWord, suggestHindi } from './hindi'
import type { RegionalWord } from './regional'

type Hunspell = {
  spell(w: string): boolean
  suggest(w: string): string[]
  addWord(w: string): void
  addWordWithAffix(w: string, like: string): void
}

export type SpellRequest =
  | {
      id: number
      type: 'load'
      dictionaries: DictionaryBytes[]
      personal: string[]
      /** The spelling's own words (Quebec's), each inflected like a word the dictionary knows. */
      regional?: readonly RegionalWord[]
    }
  | { id: number; type: 'check'; words: string[] }
  | { id: number; type: 'suggest'; word: string }
  | { id: number; type: 'add'; word: string }

/** A dictionary's two files, read from this device (they are downloaded, never bundled). */
export interface DictionaryBytes {
  aff: Uint8Array
  dic: Uint8Array
}

let spellers: Hunspell[] = []
/** Whether the dictionary is Hindi's: it reads Devanagari alone, and the others never do. */
let hindi = false

async function load(
  dictionaries: DictionaryBytes[],
  personal: string[],
  regional: readonly RegionalWord[] = [],
) {
  const factory = await loadModule()
  spellers = dictionaries.map(
    (d, i) =>
      factory.create(
        factory.mountBuffer(d.aff, `d${i}.aff`),
        factory.mountBuffer(d.dic, `d${i}.dic`),
      ) as Hunspell,
  )
  hindi = spellers.some((s) => s.spell('और'))
  for (const [w, like] of regional)
    for (const s of spellers) {
      if (like) s.addWordWithAffix(w, like)
      else s.addWord(w)
    }
  for (const w of personal) add(w)
}

// Hunspell dictionaries spell the apostrophe straight; writers type it curly.
const plain = (w: string) => w.replace(/’/g, "'")
const known = (w: string) => spellers.some((s) => s.spell(plain(w)))
const own = new Set<string>()
const correct = (w: string) =>
  devanagari(w) !== hindi || (hindi ? own.has(w) || hindiWord(w, known) : known(w))
function add(w: string) {
  own.add(w)
  for (const s of spellers) s.addWord(plain(w))
}

self.onmessage = async (e: MessageEvent<SpellRequest>) => {
  const m = e.data
  try {
    if (m.type === 'load') await load(m.dictionaries, m.personal, m.regional)
    let result: unknown = null
    if (m.type === 'check') result = m.words.filter((w) => !correct(w))
    else if (m.type === 'suggest')
      result = hindi
        ? suggestHindi(m.word, (w) => spellers.flatMap((s) => s.suggest(w)))
        : [...new Set(spellers.flatMap((s) => s.suggest(plain(m.word))))].slice(0, 6)
    else if (m.type === 'add') add(m.word)
    self.postMessage({ id: m.id, result })
  } catch (err) {
    self.postMessage({ id: m.id, error: String(err) })
  }
}
