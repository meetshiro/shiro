import { hash53, sceneBeatList, type RunRecord } from '@shiro/core'
import type { Action } from '../actions/format'
import { isHidden, textOf, visibleEntries, type Book } from '../agent/book'
import type { SettingValue } from './settings'

/**
 * When a scope is read again (docs/analysis section 10.3). A scope is stale for an analyzer when
 * its run record differs on the text, the definition that runs, or the declared inputs. The
 * model is not part of it, nor are World names: changing either re-reads nothing.
 */

export const hashOf = (s: string) => hash53(s).toString(36)

/** The scope's text as every prompt gets it: private notes and template prompts stripped. */
export function scopeText(b: Book, scene: string): string {
  return textOf(b, scene)
}

/**
 * The definition's identity: `shiro/synopsis@3:<hash>` for Shiro's own and the copies made from
 * them, `<id>:<hash>` for the rest. The hash covers the prompts, the settings' values, the
 * outputs, what it reads and the model preference.
 */
export function definitionId(a: Action, settings: Record<string, SettingValue>): string {
  const h = hashOf(
    JSON.stringify({
      steps: a.steps.map((s) => [
        s.prompt,
        s.promptFr ?? '',
        s.promptDe ?? '',
        s.promptEs ?? '',
        s.handler ?? '',
        s.model ?? null,
      ]),
      settings: Object.keys(settings)
        .sort()
        .map((k) => [k, settings[k]]),
      outputs: a.outputs,
      model: a.model,
      run: a.run ? { scope: a.run.scope, chunk: a.run.chunk ?? null, reads: a.run.reads } : null,
    }),
  )
  const head = a.builtin
    ? `shiro/${a.id}@${a.version ?? 1}`
    : a.extends
      ? `shiro/${a.extends.id}@${a.extends.version}+${a.plugin}`
      : a.id
  return `${head}:${h}`
}

/** The version of Shiro's own definition a run record names, when it names one. */
export function shiroVersionOf(def: string): { id: string; version: number; copy: boolean } | null {
  const m = /^shiro\/([a-z0-9-]+)@(\d+)(\+[^:]*)?:/.exec(def)
  return m ? { id: m[1]!, version: Number(m[2]), copy: !!m[3] } : null
}

/**
 * The declared inputs (`run.reads`), which name only what the writer owns or kept: the previous
 * and next scene's text, the World's entries. Kept facts come with phase 3; until then they add
 * nothing. A hidden scene gives nothing.
 */
export function inputsHash(b: Book, a: Action, scene: string): string {
  const reads = a.run?.reads ?? []
  if (!reads.length) return ''
  const scenes = b.vault.scenes()
  const at = scenes.findIndex((s) => s.id === scene)
  const parts: string[] = []
  for (const r of reads) {
    if (r === 'previous' || r === 'next') {
      const s = scenes[at + (r === 'previous' ? -1 : 1)]
      parts.push(s && !isHidden(b, s.id) ? hashOf(textOf(b, s.id)) : '')
    } else if (r === 'beats') parts.push(hashOf(JSON.stringify(sceneBeats(b, scene))))
    else if (r === 'entries')
      parts.push(
        hashOf(
          visibleEntries(b)
            .map((e) => `${e.id}\u0000${e.name}\u0000${JSON.stringify(e.data)}\u0000${e.body}`)
            .sort()
            .join('\u0001'),
        ),
      )
    else parts.push('')
  }
  return hashOf(parts.join('\u0002'))
}

export interface Current {
  text: string
  def: string
  inputs: string
}

/**
 * Why a scope needs reading, or `null` when it is current. `newer`: the run record names a newer
 * version of one of Shiro's definitions than this device has, so the scope is left alone and an
 * older app never undoes a newer one's reading (10.5).
 */
export type Staleness = 'never' | 'text' | 'definition' | 'inputs' | 'failed'

export function staleness(record: RunRecord | undefined, now: Current): Staleness | null | 'newer' {
  if (!record) return 'never'
  const theirs = shiroVersionOf(record.def)
  const ours = shiroVersionOf(now.def)
  if (theirs && ours && theirs.id === ours.id && theirs.version > ours.version) return 'newer'
  if (record.text !== now.text) return 'text'
  if (record.def !== now.def) return 'definition'
  if (record.inputs !== now.inputs) return 'inputs'
  if (!record.ok) return 'failed'
  return null
}

/** The scene's beats as the writer wrote them, for `reads: beats`. */
export function sceneBeats(b: Book, scene: string): string[] {
  const n = b.vault.node(scene)
  return n ? sceneBeatList(n).filter((x) => x.trim()) : []
}
