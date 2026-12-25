import {
  CloudError,
  DocCipher,
  E2E_REFS_EVERY_MS,
  E2EProvider,
  massDrop,
  openFile,
  isCarnetDoc,
  isCarnetPage,
  projectMaps,
  restoreDocument,
  textsOf,
  sealFile,
  storageId,
  Y,
  type BlobStore,
  type BookKeys,
  type CloudApi,
  type E2ECheckpoint,
  type ProjectSnapshot,
  type RestoreCounts,
} from '@shiro/core'
import type { CloudBlobs } from './blobs'

/**
 * One open end-to-end encrypted book on this device (docs/sync/e2e.md): what Shiro Cloud does
 * for a readable book and cannot do for this one. Its files are sealed before they leave and
 * opened after they come; the device tells Shiro Cloud which stored files the book still uses;
 * and it keeps a restore point before a large removal is sent.
 */

/** A book's files, sealed for Shiro Cloud and opened here: what CloudBlobs uploads through. */
export function sealedFiles(
  api: CloudApi,
  project: string,
  keys: BookKeys,
): Pick<BlobStore, 'get' | 'put'> {
  return {
    get: async (hash) =>
      openFile(keys, hash, await api.getE2EFile(project, await storageId(keys, hash))),
    put: async (hash, data) => {
      const { id, body } = await sealFile(keys, hash, data)
      await api.putE2EFile(project, id, body).catch((e: unknown) => {
        // Shiro Cloud holds this id already, at another size, and keeps what it has (it never
        // lets a stored file be replaced). The file counts as sent: the others must not wait
        // behind it for good.
        if (e instanceof CloudError && e.status === 409 && e.code === 'e2e_file') return
        throw e
      })
    },
  }
}

/**
 * What a large removal is measured on here: map entries and the manuscript's characters, or a
 * Carnet's pages' (docs/specs/2026-12-06-carnet.md).
 */
function weigh(doc: Y.Doc) {
  const m = projectMaps(doc)
  let words = 0
  const texts = textsOf(doc)
  const counts = isCarnetDoc(doc)
    ? isCarnetPage
    : (path: string) => path.startsWith('Manuscript/') && path.endsWith('.md')
  for (const [path, text] of texts.entries()) if (counts(path)) words += text.length
  return { files: texts.size + m.blobs.size + m.canvases.size + m.keyedMeta.size, words }
}

export class E2EBook {
  /** Storage ids by file hash, and back: the same inside one book, worked out once. */
  private ids = new Map<string, string>()
  private hashes = new Map<string, string>()
  private refsAt = 0
  private refsSent = ''
  private refsTimer: ReturnType<typeof setTimeout> | null = null
  private sending: Promise<void> | null = null
  /** The book as Shiro Cloud held it when this device last agreed with it. */
  private weight: { files: number; words: number } | null = null
  private provider: E2EProvider | null = null
  private closed = false

  constructor(
    private api: CloudApi,
    readonly project: string,
    readonly keys: BookKeys,
    private doc: Y.Doc,
    private blobs: () => CloudBlobs | null,
    private o: {
      refsEvery?: number
      now?: () => number
      /** A restore point was kept before a large removal went out. */
      onDrop?: (kept: E2ECheckpoint) => void
    } = {},
  ) {}

  private now() {
    return this.o.now?.() ?? Date.now()
  }

  private async idOf(hash: string) {
    let id = this.ids.get(hash)
    if (!id) {
      id = await storageId(this.keys, hash)
      this.ids.set(hash, id)
      this.hashes.set(id, hash)
    }
    return id
  }

  /** The stored files the book points to now, as Shiro Cloud knows them. */
  async fileIds(): Promise<string[]> {
    const hashes = new Set<string>()
    for (const r of projectMaps(this.doc).blobs.values())
      if (r && typeof r.hash === 'string') hashes.add(r.hash)
    const out: string[] = []
    for (const h of hashes) {
      try {
        out.push(await this.idOf(h))
      } catch {
        // Not a file hash: an entry no device can fetch anyway.
      }
    }
    return out.sort()
  }

  /** Follows the book's connection: the list of used files, and the restore point before a drop. */
  attach(provider: E2EProvider) {
    this.provider = provider
    provider.on('settled', () => {
      if (this.provider !== provider) return
      this.weight = weigh(this.doc)
      void this.maybeSendRefs()
    })
  }

  detach() {
    this.provider = null
    if (this.refsTimer) clearTimeout(this.refsTimer)
    this.refsTimer = null
  }

  close() {
    this.closed = true
    this.detach()
  }

  /**
   * Before changes are sent: when they remove a large part of the book (core massDrop), the book
   * as it was is kept as a restore point first. Never holds the changes back.
   */
  async beforePush(provider: E2EProvider) {
    const before = this.weight
    if (!before) return
    const after = weigh(this.doc)
    if (!massDrop(before, after)) return
    // Once: the next batch is measured against what this one leaves.
    this.weight = after
    const kept = await provider.checkpoint('pre-drop', true)
    if (kept) this.o.onDrop?.(kept)
  }

  /**
   * Tells Shiro Cloud which stored files the book still uses, when the list changed or was last
   * said long ago. Only from a settled copy: the list is as of the end of the log.
   */
  private async maybeSendRefs() {
    const p = this.provider
    if (!p || this.closed || !p.settled) return
    const ids = await this.fileIds()
    const key = ids.join(',')
    const every = this.o.refsEvery ?? E2E_REFS_EVERY_MS
    const due = this.now() - this.refsAt >= every
    if (key === this.refsSent && !due) {
      // Said again later, even if nothing changes: Shiro Cloud wants a recent list.
      if (!this.refsTimer)
        this.refsTimer = setTimeout(() => {
          this.refsTimer = null
          void this.maybeSendRefs()
        }, every)
      return
    }
    await this.sendRefs()
  }

  /** Sends the list now. Resolves when Shiro Cloud took it, or leaves it for the next time. */
  sendRefs(): Promise<void> {
    this.sending ??= (async () => {
      const p = this.provider
      if (!p || !p.settled) return
      const ids = await this.fileIds()
      const seq = p.seq
      // Files still waiting to upload are not there yet: the list goes once they are.
      const blobs = this.blobs()
      if (blobs?.waiting) await blobs.flush()
      try {
        const { need } = await this.api.putE2ERefs(this.project, seq, ids)
        this.refsAt = this.now()
        this.refsSent = ids.join(',')
        // Shiro Cloud lacks files the book points to: this device sends those it still has.
        const hashes = need.map((id) => this.hashes.get(id)).filter((h): h is string => !!h)
        if (hashes.length) await blobs?.offer(hashes).catch(() => 0)
      } catch (e) {
        // Behind the log (another device wrote meanwhile), offline, or refused: the next
        // settled moment sends it.
        if (!(e instanceof CloudError)) throw e
      }
    })()
      .catch((e) => console.error('[e2e] refs', e))
      .finally(() => (this.sending = null))
    return this.sending
  }

  /**
   * The days the book can be brought back to: the newest restore point of each day, of those
   * Shiro Cloud lists for the writer's plan. Shiro Cloud cannot count an encrypted book's words
   * or files, so a day carries neither.
   */
  async days(): Promise<ProjectSnapshot[]> {
    const list = await this.api.e2eCheckpoints(this.project)
    const seen = new Set<string>()
    const out: ProjectSnapshot[] = []
    for (const c of [...list].sort((a, b) => b.at.localeCompare(a.at))) {
      const day = c.at.slice(0, 10)
      if (seen.has(day)) continue
      seen.add(day)
      out.push({ id: c.id, at: c.at, words: -1, files: -1 })
    }
    return out
  }

  /**
   * Brings the book back to a restore point, as a forward change made on this device (core
   * restoreDocument, the code Shiro Cloud runs for a readable book): what exists now and not then
   * goes to the trash. Today's state is kept as a restore point first.
   */
  async restore(checkpoint: string): Promise<RestoreCounts & { kept: E2ECheckpoint | null }> {
    const p = this.provider
    if (!p) throw new Error('offline')
    await p.whenSettled()
    const body = await this.api.getE2ECheckpoint(this.project, checkpoint)
    const { state } = await new DocCipher(this.keys, this.project).openCheckpoint(body)
    const snap = new Y.Doc()
    try {
      Y.applyUpdate(snap, state)
      const kept = await p.checkpoint('manual')
      if (!kept) throw new Error('Today’s state could not be kept first. Try again in a moment.')
      // The bring-back is one large change on purpose: no second restore point for it.
      this.weight = null
      const counts = await restoreDocument(snap, this.doc)
      p.flushPendingUpdates()
      await p.whenSettled().catch(() => undefined)
      // Files the book points to again: Shiro Cloud brings them back or asks for them.
      await this.sendRefs()
      return { ...counts, kept }
    } finally {
      snap.destroy()
    }
  }
}
