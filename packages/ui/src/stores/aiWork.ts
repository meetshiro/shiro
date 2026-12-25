import { localDay } from '@shiro/core'
import { defineStore } from 'pinia'
import { shallowRef } from 'vue'
import { useBackend } from '../backend/types'

/**
 * What Shiro's models did besides writing: scenes read, notes taken, World entries found, checks
 * run, actions run. The words a model wrote into a book are in each project's provenance log, and
 * every request in the AI history; this keeps the rest.
 */
export type AiWorkKind =
  /** Scenes the analyzers read. */
  | 'read'
  /** Values and facts they wrote down from them. */
  | 'noted'
  /** Characters, places and other World entries found in the text. */
  | 'found'
  /** Continuity, knowledge and rule checks run over the book. */
  | 'checked'
  /** Problems those checks raised. */
  | 'flagged'
  /** Actions run (Summarize, Find characters, a plugin's…). */
  | 'actions'

export const AI_WORK_KINDS: readonly AiWorkKind[] = [
  'read',
  'noted',
  'found',
  'checked',
  'flagged',
  'actions',
]

/** Day → model → what it did, with counts. Kept on this device, across projects. */
export type AiWorkLog = Record<string, Record<string, Partial<Record<AiWorkKind, number>>>>

const FILE = 'ai-work.json'
const KEY = 'shiro.aiWork'

export const useAiWorkStore = defineStore('aiWork', () => {
  const appData = useBackend().appData
  const log = shallowRef<AiWorkLog>({})
  let loaded: Promise<void> | null = null

  function load() {
    loaded ??= (async () => {
      try {
        const text = appData
          ? await appData.read(FILE)
          : (globalThis.localStorage?.getItem(KEY) ?? null)
        const read = text ? (JSON.parse(text) as AiWorkLog) : {}
        // Anything counted before the file was read joins what it held.
        log.value = merge(read, log.value)
      } catch {
        // Unreadable: start again.
      }
    })()
    return loaded
  }

  let saving: ReturnType<typeof setTimeout> | null = null
  function save() {
    if (saving) return
    saving = setTimeout(() => {
      saving = null
      const text = JSON.stringify(log.value)
      if (appData) void appData.write(FILE, text).catch(() => undefined)
      else
        try {
          globalThis.localStorage?.setItem(KEY, text)
        } catch {
          // Storage full or blocked: the counts hold for this session.
        }
    }, 1000)
  }

  /** Counts what a model did today. */
  function did(model: string, kind: AiWorkKind, n = 1) {
    if (!model || n <= 0) return
    const day = localDay()
    const today = { ...log.value[day] }
    const m = { ...today[model] }
    m[kind] = (m[kind] ?? 0) + n
    today[model] = m
    log.value = { ...log.value, [day]: today }
    void load().then(save)
  }

  return { log, load, did }
})

function merge(a: AiWorkLog, b: AiWorkLog): AiWorkLog {
  const out: AiWorkLog = structuredClone(a)
  for (const [day, models] of Object.entries(b))
    for (const [model, kinds] of Object.entries(models))
      for (const [k, n] of Object.entries(kinds)) {
        const m = ((out[day] ??= {})[model] ??= {})
        m[k as AiWorkKind] = (m[k as AiWorkKind] ?? 0) + (n ?? 0)
      }
  return out
}
