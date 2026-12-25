/// <reference lib="webworker" />
// The thesauri in a worker: a downloaded thesaurus, all its files, is read once, off the main
// thread.
import { Thesaurus, type ThesaurusLang } from './format'

export type ThesaurusRequest =
  | { id: number; type: 'load'; lang: ThesaurusLang; files: Uint8Array[] }
  | { id: number; type: 'lookup'; lang: ThesaurusLang; word: string }

const loaded = new Map<ThesaurusLang, Thesaurus>()

self.onmessage = (e: MessageEvent<ThesaurusRequest>) => {
  const m = e.data
  try {
    let result: unknown = null
    if (m.type === 'load') loaded.set(m.lang, Thesaurus.read(...m.files))
    else {
      const t = loaded.get(m.lang)
      if (!t) throw new Error(`No thesaurus for ${m.lang}`)
      result = t.lookup(m.word)
    }
    self.postMessage({ id: m.id, result })
  } catch (err) {
    self.postMessage({ id: m.id, error: String(err) })
  }
}
