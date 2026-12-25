import { isRun, type RunRecord } from '@shiro/core'
import type { Action } from '../actions/format'
import { isHidden, isLocked, type Book } from '../agent/book'
import { groupCalls } from './merge'
import { runOrder } from './registry'
import type { AnalyzerJob } from './run'
import { settingsOf, type AnalysisFile } from './settings'
import {
  definitionId,
  hashOf,
  inputsHash,
  sceneBeats,
  scopeText,
  staleness,
  type Staleness,
} from './stale'

/**
 * What to read for a scene: the analyzers that run by itself on it, each with its settings, its
 * definition's identity and why it is stale, grouped into model calls (docs/analysis 10.3, 11.7).
 */

export function jobOf(b: Book, a: Action, scene: string, file?: AnalysisFile): AnalyzerJob {
  const settings = settingsOf(a, file?.analyzers[a.id])
  return { action: a, settings, def: definitionId(a, settings), inputs: inputsHash(b, a, scene) }
}

export interface StaleJob {
  job: AnalyzerJob
  /** `asked`: the writer asked for the scene to be read again now, current or not. */
  why: Staleness | 'asked'
}

/**
 * The analyzers stale for a scene, in the order they run. A scene hidden from Shiro or locked is
 * never read; one whose run record names a newer version of Shiro's definition is left alone.
 */
export async function staleFor(
  b: Book,
  scene: string,
  analyzers: Action[],
  file?: AnalysisFile,
  opts: { definitionToo?: boolean; now?: boolean } = {},
): Promise<StaleJob[]> {
  const n = b.vault.node(scene)
  if (!n || n.kind !== 'scene' || isHidden(b, scene) || isLocked(b, scene)) return []
  const ledger = await b.vault.ledger.read(scene)
  const text = hashOf(scopeText(b, scene))
  const out: StaleJob[] = []
  for (const a of runOrder(analyzers)) {
    // An analyzer that reads the scene's beats has nothing to do in a scene without any.
    if (a.run?.reads.includes('beats') && !sceneBeats(b, scene).length) continue
    const job = jobOf(b, a, scene, file)
    const record = ledger.readings.find((x): x is RunRecord => isRun(x) && x.by === a.id)
    const why = staleness(record, { text, def: job.def, inputs: job.inputs })
    if (why === 'newer') continue
    if (opts.now) {
      out.push({ job, why: why ?? 'asked' })
      continue
    }
    if (why === null) continue
    // "Not now" to reading the book again with a changed definition: each scene is read again
    // at its next change only (10.3).
    if (why === 'definition' && !opts.definitionToo) continue
    out.push({ job, why })
  }
  return out
}

/** The stale jobs as model calls. */
export function callsOf(stale: StaleJob[], all: Action[]): AnalyzerJob[][] {
  const byId = new Map(stale.map((s) => [s.job.action.id, s.job]))
  return groupCalls(
    stale.map((s) => s.job.action),
    all,
  ).map((g) => g.map((a) => byId.get(a.id)!))
}

/**
 * How many scenes, and words, a changed definition would read again: for the question. Only
 * scenes Shiro read with the old definition count; one it never read waits for its next change.
 */
export async function wouldRead(
  b: Book,
  analyzers: Action[],
  file?: AnalysisFile,
): Promise<{ scenes: string[]; words: number }> {
  const scenes: string[] = []
  let words = 0
  for (const n of b.vault.scenes()) {
    const s = await staleFor(b, n.id, analyzers, file, { definitionToo: true })
    if (!s.some((x) => x.why === 'definition')) continue
    scenes.push(n.id)
    words += n.words
  }
  return { scenes, words }
}
