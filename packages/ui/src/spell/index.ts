import type { SpellChecker } from '@shiro/editor'
import { WorkerCalls } from '../dictionaries/calls'
import type { RegionalWord } from './regional'
import type { DictionaryBytes, SpellRequest } from './worker'

export * from './regional'
export type { DictionaryBytes } from './worker'

type Req = SpellRequest extends infer R ? (R extends { id: number } ? Omit<R, 'id'> : never) : never

/**
 * A spellchecker for one dictionary, from its downloaded files, with its spelling's own words
 * (Quebec's) and one project's personal dictionary.
 */
export class WorkerSpellChecker implements SpellChecker {
  private calls: WorkerCalls<Req>
  private ready: Promise<unknown>

  constructor(
    dictionary: DictionaryBytes,
    personal: string[],
    regional: readonly RegionalWord[] = [],
  ) {
    this.calls = new WorkerCalls(
      new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
    )
    this.ready = this.calls.send({ type: 'load', dictionaries: [dictionary], personal, regional })
  }

  async check(words: string[]) {
    await this.ready
    return this.calls.send<string[]>({ type: 'check', words })
  }
  async suggest(word: string) {
    await this.ready
    return this.calls.send<string[]>({ type: 'suggest', word })
  }
  async add(...words: string[]) {
    await this.ready
    for (const word of words) await this.calls.send({ type: 'add', word })
  }
  dispose() {
    this.calls.dispose()
  }
}
