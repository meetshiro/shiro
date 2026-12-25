import type { History } from '../history'
import type { ChangeBus, ChangeOrigin } from './changes'
import {
  addEarlier,
  addReadings,
  applyRun,
  clearFound,
  keepReading,
  ledgerPath,
  LedgerStore,
  rejectReading,
  updateReading,
  type EarlierValue,
  type LedgerFile,
  type Reading,
  type RunInput,
  type RunResult,
} from './ledger'

/**
 * The ledger as the app changes it: what the writer does (Keep, Keep all, Reject, a mark, Record
 * a fact) is one History entry each, and Undo reverses it; what an analyzer writes is not History
 * (docs/analysis section 11.6). Every change goes on the change bus.
 */
export class Readings {
  constructor(
    readonly store: LedgerStore,
    private readonly history: History | null = null,
    private readonly bus: ChangeBus | null = null,
    /** A scope's title for History (the scene's title). */
    private readonly titleOf: (scope: string) => string = (s) => s,
  ) {}

  read(scope: string): Promise<LedgerFile> {
    return this.store.read(scope)
  }

  private sent(scope: string, origin: ChangeOrigin) {
    this.bus?.emit({ files: [ledgerPath(scope)], origin })
  }

  /** An analyzer's run (section 5.4, Re-runs): not History. */
  async run(scope: string, input: RunInput, origin: ChangeOrigin = 'shiro'): Promise<RunResult> {
    let result: RunResult | null = null
    await this.store.update(scope, (f) => {
      result = applyRun(f, input)
      return result.file
    })
    this.sent(scope, origin)
    return result!
  }

  /** Changes readings one by one, each a step of one History entry. */
  private async change(
    scope: string,
    ids: string[],
    fn: (r: Reading) => Reading | null,
    what: string,
    origin: ChangeOrigin,
  ): Promise<number> {
    const changes: { before: Reading; after: Reading | null }[] = []
    await this.store.update(scope, (f) => {
      let file = f
      for (const id of ids) {
        const u = updateReading(file, id, fn)
        if (!u) continue
        file = u.file
        changes.push({ before: u.before, after: u.after })
      }
      return changes.length ? file : null
    })
    if (!changes.length) return 0
    const record = async () => {
      for (const c of changes)
        await this.history?.reading(scope, this.titleOf(scope), c.before, c.after)
    }
    if (this.history) await this.history.batch({ what, label: this.titleOf(scope) }, record)
    this.sent(scope, origin)
    return changes.length
  }

  /** Keep (section 5.4). `stub` when the reading went into an entry's front matter. */
  keep(scope: string, ids: string[], opts: { stub?: boolean; origin?: ChangeOrigin } = {}) {
    return this.change(
      scope,
      ids,
      (r) => (r.state === 'kept' && !opts.stub ? null : keepReading(r, opts.stub)),
      'keepReadings',
      opts.origin ?? 'writer',
    )
  }

  reject(scope: string, ids: string[], origin: ChangeOrigin = 'writer') {
    return this.change(scope, ids, (r) => rejectReading(r), 'rejectReadings', origin)
  }

  /** Removes the writer's own readings (a mark taken off). */
  remove(scope: string, ids: string[], origin: ChangeOrigin = 'writer') {
    return this.change(scope, ids, () => null, 'removeReadings', origin)
  }

  /**
   * Adds readings: the writer's own (kept, History), or those of the chat agent, MCP or a plugin
   * (found, waiting for the writer).
   */
  async add(
    scope: string,
    list: (Omit<Reading, 'id'> & { id?: string })[],
    origin: ChangeOrigin = 'writer',
  ): Promise<Reading[]> {
    let added: Reading[] = []
    let before: LedgerFile | null = null
    await this.store.update(scope, (f) => {
      before = f
      const r = addReadings(f, list)
      added = r.added
      return added.length ? r.file : null
    })
    if (!added.length) return []
    const was = (id: string) =>
      (before as LedgerFile | null)?.readings.find(
        (x): x is Reading => x.key !== '_run' && (x as Reading).id === id,
      ) ?? null
    if (this.history && origin === 'writer')
      await this.history.batch({ what: 'addReadings', label: this.titleOf(scope) }, async () => {
        for (const r of added) await this.history!.reading(scope, this.titleOf(scope), was(r.id), r)
      })
    this.sent(scope, origin)
    return added
  }

  /**
   * Keeps the values scene fields are leaving, so the field's card can offer them again. Not
   * History: the change that replaced them is.
   */
  async remember(
    scope: string,
    list: ({ key: string } & EarlierValue)[],
    origin: ChangeOrigin = 'writer',
  ) {
    if (!list.length) return
    let changed = false
    await this.store.update(scope, (f) => {
      let file = f
      for (const { key, ...e } of list) {
        const next = addEarlier(file, key, e)
        if (next) file = next
      }
      changed = file !== f
      return changed ? file : null
    })
    if (changed) this.sent(scope, origin)
  }

  /** Clear what Shiro found (section 21.1), in every scope. */
  async clearFound(): Promise<number> {
    let n = 0
    for (const scope of await this.store.scopes())
      await this.store.update(scope, (f) => {
        const next = clearFound(f)
        if (next.readings.length === f.readings.length) return null
        n += f.readings.length - next.readings.length
        return next
      })
    if (n) this.bus?.emit({ files: ['.shiro/ledger'], origin: 'writer' })
    return n
  }
}
