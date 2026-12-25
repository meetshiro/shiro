import { embedTokens, embeddingPrice, spaceOf, type Embedder } from '@shiro/ai'
import {
  decodeIndex,
  embedText,
  encodeIndex,
  fuse,
  indexDir,
  indexPath,
  meaningSources,
  passages,
  quantize,
  similarity,
  WordIndex,
  type IndexRow,
  type Passage,
  type PassageHit,
  type VaultFs,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useBackend } from '../backend/types'
import { whenIdle } from '../composables/whenIdle'
import { useAiStore } from './ai'
import { useWorkspaceStore } from './workspace'

/** Passages read per call, and between two writes of the files they belong to. */
const BATCH = 32
/** How long the text stays still before the changed passages are read again. */
const SETTLE = 8_000

/**
 * Search by meaning for the open book (docs/search, sections 4 and 5): its passages, the vectors
 * the search model gave them, kept in `.shiro/index/<space>/`, and the search that merges words
 * and meaning. The book is read in the background with a local search model, or once the writer
 * asks with Cloud or a key.
 */
export const useMeaningStore = defineStore('meaning', () => {
  const backend = useBackend()
  const workspace = useWorkspaceStore()
  const ai = useAiStore()

  /** The space of the search model now, or null with none. */
  const space = computed(() => {
    const r = ai.toolsOff ? null : ai.searchRef()
    return r ? spaceOf(r.provider, r.modelId) : null
  })
  const route = computed(() => (ai.toolsOff ? null : (ai.searchRef()?.route ?? null)))

  // ---------------------------------------------------------------- passages

  let cache: { key: string; list: Passage[]; words: WordIndex } | null = null
  /** The book's passages and their word index, rebuilt when the text or the World changed. */
  function current() {
    const v = workspace.vault
    const key = `${workspace.currentId}:${workspace.version}:${workspace.worldVersion}:${space.value?.id ?? 'words'}`
    if (cache?.key === key) return cache
    const list = v
      ? meaningSources(v, workspace.world, workspace.bookIndex).flatMap((s) =>
          passages(s, space.value?.id ?? 'words'),
        )
      : []
    cache = { key, list, words: new WordIndex(list, v?.project.language ?? 'en') }
    return cache
  }

  // ---------------------------------------------------------------- vectors

  /** Vectors of the current space by passage hash, from the index files. */
  const vectors = new Map<number, IndexRow>()
  /** What each index file holds, by path: hash, from and to of each passage. */
  const written = new Map<string, string>()
  let loaded = ''
  /** Passages with a vector now, and passages still to read. */
  const counts = ref({ ready: 0, missing: 0 })
  /** Reading the book: how far it got. */
  const progress = ref<{ done: number; total: number } | null>(null)
  const failed = ref<string | null>(null)

  const rowsKey = (rows: { hash: number; from: number; to: number }[]) =>
    rows.map((r) => `${r.hash}:${r.from}:${r.to}`).join(',')

  async function readFile(path: string) {
    const fs = workspace.vault?.fs
    if (!fs) return
    const f = await fs
      .readBytes(path)
      .then(decodeIndex)
      .catch(() => null)
    if (!f || f.dims !== space.value?.keep) return
    for (const r of f.rows) vectors.set(r.hash, r)
    written.set(path, rowsKey(f.rows))
  }

  /** Loads the index files of the open book's current space, once per book and space. */
  async function load() {
    const fs = workspace.vault?.fs
    const s = space.value
    const key = `${workspace.currentId}:${s?.id ?? ''}`
    if (key === loaded) return
    loaded = key
    vectors.clear()
    written.clear()
    if (!fs || !s) return count()
    const files = await fs.list(indexDir(s.id)).catch(() => [])
    for (const f of files)
      if (f.kind === 'file' && f.name.endsWith('.bin'))
        await readFile(`${indexDir(s.id)}/${f.name}`)
    if (loaded === key) count()
  }

  function count() {
    const { list } = current()
    const ready = list.filter((p) => vectors.has(p.hash)).length
    counts.value = { ready, missing: list.length - ready }
  }

  /** May the book be read now without the writer asking (docs/search, section 4.4)? */
  function allowed(): boolean {
    const policy = ai.project.meaning ?? 'local'
    if (policy === 'off') return false
    return policy === 'any' || route.value === 'local'
  }

  let running: Promise<void> | null = null
  let again = false

  /**
   * Reads the passages that have no vector yet, 32 at a time, and writes each document's file
   * as soon as its passages are all read; files of documents that are gone are removed.
   * `asked` is the writer's click: it reads with Cloud or a key even when the project only
   * allows local models in the background, and from then on allows any model.
   */
  async function refresh(asked = false): Promise<void> {
    if (asked && ai.project.meaning !== 'any') await ai.setProject({ meaning: 'any' })
    if (running) {
      again = true
      return running
    }
    running = run(asked).finally(() => {
      running = null
      if (again) {
        again = false
        void refresh()
      }
    })
    return running
  }

  async function run(asked: boolean) {
    await load()
    const fs = workspace.vault?.fs
    const s = space.value
    if (!fs || !s) return
    if (!asked && !allowed()) return count()
    const e = await ai.embedder(!asked)
    if (!e) return count()
    const { list } = current()
    const bySource = new Map<string, Passage[]>()
    for (const p of list) {
      const k = indexPath(s.id, p.kind, p.source)
      bySource.set(k, [...(bySource.get(k) ?? []), p])
    }
    // Another device may have read some of these already.
    for (const [path, ps] of bySource)
      if (ps.some((p) => !vectors.has(p.hash)) && written.has(path) === false)
        if (await fs.exists(path).catch(() => false)) await readFile(path)
    const missing = list.filter((p) => !vectors.has(p.hash))
    progress.value = missing.length ? { done: 0, total: missing.length } : null
    failed.value = null
    try {
      const todo = new Set(missing.map((p) => p.hash))
      for (let i = 0; i < missing.length; i += BATCH) {
        // The writer opened another book or chose another search model: stop here.
        if (space.value?.id !== s.id || workspace.vault?.fs !== fs) return
        const batch = missing.slice(i, i + BATCH)
        const out = await e.embed(batch.map(embedText), 'document')
        batch.forEach((p, j) => {
          const { scale, q } = quantize(out[j]!)
          vectors.set(p.hash, { hash: p.hash, from: p.from, to: p.to, scale, q })
          todo.delete(p.hash)
        })
        progress.value = { done: Math.min(i + BATCH, missing.length), total: missing.length }
        await writeDone(fs, bySource, todo, s.id, s.keep)
      }
      await writeDone(fs, bySource, todo, s.id, s.keep)
      await removeGone(fs, bySource, s.id)
    } catch (err) {
      failed.value = err instanceof Error ? err.message : String(err)
    } finally {
      progress.value = null
      count()
    }
  }

  /** Writes the file of each document whose passages are all read and changed since. */
  async function writeDone(
    fs: VaultFs,
    bySource: Map<string, Passage[]>,
    todo: Set<number>,
    space: string,
    dims: number,
  ) {
    for (const [path, ps] of bySource) {
      if (ps.some((p) => todo.has(p.hash) || !vectors.has(p.hash))) continue
      const rows = ps.map((p) => ({ ...vectors.get(p.hash)!, from: p.from, to: p.to }))
      const key = rowsKey(rows)
      if (written.get(path) === key) continue
      await fs.mkdir(indexDir(space)).catch(() => {})
      await fs
        .writeBytes(path, encodeIndex({ kind: ps[0]!.kind, id: ps[0]!.source, dims, rows }))
        .then(() => written.set(path, key))
        .catch(() => {})
    }
  }

  async function removeGone(fs: VaultFs, bySource: Map<string, Passage[]>, space: string) {
    for (const path of [...written.keys()])
      if (path.startsWith(`${indexDir(space)}/`) && !bySource.has(path)) {
        await fs.remove(path).catch(() => {})
        written.delete(path)
      }
  }

  // Read the book when it opens and a while after the text settles; local search models only,
  // unless the project allows more (docs/search, section 4.4).
  let timer: ReturnType<typeof setTimeout> | undefined
  function settle(delay = SETTLE) {
    clearTimeout(timer)
    timer = setTimeout(() => void refresh(), delay)
  }
  watch(
    () => [workspace.currentId, space.value?.id],
    () => {
      // The book's passages and their word index take a moment in a novel: counted once the
      // book is on screen, not while it opens.
      whenIdle(count)
      settle(2_000)
    },
  )
  watch(
    () => [workspace.version, workspace.worldVersion],
    () => settle(),
  )
  watch(
    () => workspace.currentId,
    (id) => {
      // The search model may be downloaded already: find it without opening Settings.
      if (id && backend.local) void ai.discover(['llamacpp'])
    },
    { immediate: true },
  )

  // ---------------------------------------------------------------- search

  let lastQuery: { space: string; text: string; vector: Float32Array } | null = null
  async function queryVector(e: Embedder, text: string): Promise<Float32Array | null> {
    if (lastQuery?.space === e.space.id && lastQuery.text === text) return lastQuery.vector
    const [v] = await e.embed([text], 'query').catch(() => [])
    if (v) lastQuery = { space: e.space.id, text, vector: v }
    return v ?? null
  }

  /**
   * Passages that match a description: by words, and by meaning once some of the book is read.
   * `byMeaning` says whether the search model took part.
   */
  async function search(
    query: string,
    keep: (p: Passage) => boolean = () => true,
    limit = 8,
  ): Promise<{ hits: PassageHit[]; byMeaning: boolean }> {
    await load()
    const { list, words } = current()
    const byWords = words.search(query, 30, keep)
    // A query goes to Cloud or a key only once the writer allowed that route for this book.
    const e = vectors.size && allowed() ? await ai.embedder() : null
    const q = e ? await queryVector(e, query) : null
    if (!q) return { hits: fuse([byWords], limit), byMeaning: false }
    const byMeaning = list
      .filter((p) => keep(p) && vectors.has(p.hash))
      .map((p) => ({ passage: p, score: similarity(q, vectors.get(p.hash)!) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 30)
    return { hits: fuse([byWords, byMeaning], limit), byMeaning: true }
  }

  /** What reading the rest of the book would cost with a Cloud or key model, in dollars. */
  function estimate(): { tokens: number; usd: number } {
    const r = ai.searchRef()
    const { list } = current()
    const tokens = embedTokens(list.filter((p) => !vectors.has(p.hash)).map(embedText))
    return { tokens, usd: r ? (tokens * embeddingPrice(r.provider, r.modelId)) / 1e6 : 0 }
  }

  return {
    space,
    route,
    counts,
    progress,
    failed,
    allowed,
    refresh,
    search,
    estimate,
  }
})
