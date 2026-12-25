import type { Spelling } from '@shiro/core'
import { defineStore } from 'pinia'
import { markRaw, ref } from 'vue'
import {
  DICTIONARIES,
  dictionaryFor,
  downloadDictionary,
  indexedDbStore,
  installedDictionaries,
  memoryStore,
  readDictionary,
  removeDictionary,
  sizeOf,
  thesaurusFor,
  type ByteStore,
  type Dictionary,
} from '../dictionaries/store'
import { WorkerThesaurus, type ThesaurusLang } from '../thesaurus'

/**
 * Dictionaries on this device, for spelling and for synonyms: which are kept, and the ones
 * downloading. Downloads start only from the writer's click (the thesaurus or Settings); Shiro never fetches one on its own.
 */
export const useDictionariesStore = defineStore('dictionaries', () => {
  let store: ByteStore = markRaw(
    typeof indexedDB === 'undefined' ? memoryStore() : indexedDbStore(),
  )
  /** Ids of the dictionaries kept here; null until read. */
  const installed = ref<string[] | null>(null)
  /** Downloads under way, by id: bytes so far and in all, or the failure. */
  const progress = ref<Record<string, { done: number; total: number } | 'error'>>({})
  /** Bumped when a spelling dictionary arrives or goes, so checkers start again. */
  const version = ref(0)

  async function refresh() {
    installed.value = await installedDictionaries(store).catch(() => [])
  }
  const loaded = refresh()

  /** The dictionary a spelling needs, and whether it is here. */
  async function has(s: Spelling) {
    await loaded
    const d = dictionaryFor(s)
    return !!d && !!installed.value?.includes(d.id)
  }

  const read = (d: Dictionary | undefined) =>
    d ? readDictionary(d, store).catch(() => null) : null

  /** A spelling's Hunspell files, when its dictionary is here. */
  async function files(s: Spelling) {
    const f = await read(dictionaryFor(s))
    return f ? { aff: f['index.aff']!, dic: f['index.dic']! } : null
  }

  /** Looks words up in the thesauri kept here; 'missing' when a language's is not downloaded. */
  const thesaurus = markRaw(
    new WorkerThesaurus(async (lang) => {
      const files = await read(thesaurusFor(lang))
      return files ? Object.values(files) : null
    }),
  )
  const lookUp = (word: string, lang: ThesaurusLang) => thesaurus.lookup(word, lang)

  /** After a download or a removal: spellcheckers start again, or the thesaurus reads again. */
  async function changed(d: Dictionary) {
    // The thesaurus forgets first: a lookup started once the download shows reads the new file.
    if (d.kind === 'thesaurus') thesaurus.reset()
    await refresh()
    if (d.kind === 'spelling') version.value++
  }

  async function download(d: Dictionary) {
    if (progress.value[d.id] && progress.value[d.id] !== 'error') return
    progress.value = { ...progress.value, [d.id]: { done: 0, total: sizeOf(d) } }
    try {
      await downloadDictionary(d, store, {
        onProgress: (done, total) =>
          (progress.value = { ...progress.value, [d.id]: { done, total } }),
      })
      const rest = { ...progress.value }
      delete rest[d.id]
      progress.value = rest
      await changed(d)
    } catch {
      progress.value = { ...progress.value, [d.id]: 'error' }
    }
  }

  async function remove(d: Dictionary) {
    await removeDictionary(d, store)
    await changed(d)
  }

  /** Tests and previews swap where files are kept. */
  function useStore(s: ByteStore) {
    store = markRaw(s)
    thesaurus.reset()
    return refresh()
  }

  return {
    catalogue: DICTIONARIES,
    installed,
    progress,
    version,
    loaded,
    has,
    files,
    lookUp,
    download,
    remove,
    refresh,
    useStore,
  }
})
