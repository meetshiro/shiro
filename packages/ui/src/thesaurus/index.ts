import { WorkerCalls } from '../dictionaries/calls'
import type { Lookup, ThesaurusLang } from './format'
import type { ThesaurusRequest } from './worker'

export * from './format'

type Req = ThesaurusRequest extends infer R
  ? R extends { id: number }
    ? Omit<R, 'id'>
    : never
  : never

/** The thesaurus a language tag uses (`en-GB`, `fr-CA`), or null when Shiro has none. */
export function thesaurusLang(tag: string | null | undefined): ThesaurusLang | null {
  const base = tag?.toLowerCase().split(/[-_]/)[0]
  return base === 'en' || base === 'fr' ? base : null
}

/**
 * Looks words up in a worker. A language's thesaurus is read from this device on its first
 * lookup (`read`: its files, from the dictionary store); the worker starts then too.
 */
export class WorkerThesaurus {
  private calls: WorkerCalls<Req> | null = null
  private loaded = new Map<ThesaurusLang, Promise<boolean>>()

  constructor(private read: (lang: ThesaurusLang) => Promise<Uint8Array[] | null>) {}

  /** The meanings of a word, or 'missing' when its language's thesaurus is not downloaded. */
  async lookup(word: string, lang: ThesaurusLang): Promise<Lookup | null | 'missing'> {
    const calls = (this.calls ??= new WorkerCalls(
      new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
    ))
    let ready = this.loaded.get(lang)
    if (!ready) {
      ready = this.read(lang).then(async (files) => {
        if (files) await calls.send({ type: 'load', lang, files })
        return !!files
      })
      this.loaded.set(lang, ready)
      // Not here yet, or not read: asked again on the next lookup.
      const forget = () => this.loaded.get(lang) === ready && this.loaded.delete(lang)
      ready.then((ok) => ok || forget(), forget)
    }
    if (!(await ready)) return 'missing'
    return calls.send<Lookup | null>({ type: 'lookup', lang, word })
  }

  /** Forgets what was read: a thesaurus was downloaded or removed. */
  reset() {
    this.calls?.dispose()
    this.calls = null
    this.loaded.clear()
  }
}
