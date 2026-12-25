import type { VaultFs } from '@shiro/core'
import { fieldOptions, type Action, type FormField } from '../actions/format'

const YES = { en: 'yes', fr: 'oui', de: 'ja', es: 'sí', hi: 'हाँ', ja: 'はい' }
const NO = { en: 'no', fr: 'non', de: 'nein', es: 'no', hi: 'नहीं', ja: 'いいえ' }

/**
 * The project's analysis settings (docs/analysis sections 11.3 and 21.1), in
 * `.shiro/analysis.json`: per analyzer, whether it runs by itself and its settings. They are
 * kept per project instead of asked at each run, sync with it, and merge analyzer by analyzer in
 * a cloud project.
 */
export const ANALYSIS_FILE = '.shiro/analysis.json'
export const ANALYSIS_VERSION = 1

export type SettingValue = string | number | boolean

export interface AnalyzerPrefs {
  /** Runs by itself; absent means its definition's default. */
  on?: boolean
  /** The writer's values, by setting id. */
  settings?: Record<string, SettingValue>
  /**
   * The definition the writer said "Not now" to reading the whole book again with: scenes keep
   * their readings from before, and each is read again at its next change (10.3).
   */
  notNow?: string
  /** When this entry last changed: the later one wins when two copies merge. */
  when?: string
}

export interface AnalysisFile {
  v: number
  analyzers: Record<string, AnalyzerPrefs>
  [k: string]: unknown
}

export const emptyAnalysisFile = (): AnalysisFile => ({ v: ANALYSIS_VERSION, analyzers: {} })

const isValue = (x: unknown): x is SettingValue =>
  typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean'

/** Reads the file leniently: what cannot be read is left out, what a newer Shiro wrote kept. */
export function parseAnalysisFile(text: string): AnalysisFile {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return emptyAnalysisFile()
  }
  if (!raw || typeof raw !== 'object') return emptyAnalysisFile()
  const o = raw as Record<string, unknown>
  const out: AnalysisFile = {
    ...o,
    v: typeof o.v === 'number' ? o.v : ANALYSIS_VERSION,
    analyzers: {},
  }
  const list = o.analyzers && typeof o.analyzers === 'object' ? o.analyzers : {}
  for (const [id, p] of Object.entries(list as Record<string, unknown>)) {
    if (!p || typeof p !== 'object') continue
    const q = p as Record<string, unknown>
    const settings: Record<string, SettingValue> = {}
    if (q.settings && typeof q.settings === 'object')
      for (const [k, v] of Object.entries(q.settings as Record<string, unknown>))
        if (isValue(v)) settings[k] = v
    out.analyzers[id] = {
      ...q,
      ...(typeof q.on === 'boolean' ? { on: q.on } : { on: undefined }),
      settings,
      ...(typeof q.notNow === 'string' ? { notNow: q.notNow } : {}),
      ...(typeof q.when === 'string' ? { when: q.when } : {}),
    }
    if (out.analyzers[id]!.on === undefined) delete out.analyzers[id]!.on
    if (!Object.keys(settings).length) delete out.analyzers[id]!.settings
  }
  return out
}

export function serializeAnalysisFile(f: AnalysisFile): string {
  return `${JSON.stringify({ ...f, v: f.v || ANALYSIS_VERSION }, null, 2)}\n`
}

export async function readAnalysisFile(fs: VaultFs): Promise<AnalysisFile> {
  if (!(await fs.exists(ANALYSIS_FILE))) return emptyAnalysisFile()
  return parseAnalysisFile(await fs.read(ANALYSIS_FILE))
}

export async function writeAnalysisFile(fs: VaultFs, f: AnalysisFile): Promise<void> {
  if (!(await fs.exists('.shiro'))) await fs.mkdir('.shiro')
  await fs.write(ANALYSIS_FILE, serializeAnalysisFile(f))
}

/** Changes one analyzer's entry, stamped with the time. */
export function setPrefs(
  f: AnalysisFile,
  id: string,
  change: (p: AnalyzerPrefs) => AnalyzerPrefs,
  when = new Date().toISOString(),
): AnalysisFile {
  const next = { ...change({ ...(f.analyzers[id] ?? {}) }), when }
  return { ...f, analyzers: { ...f.analyzers, [id]: next } }
}

/** A setting's value as saved, when it is still one the field takes. */
function valid(field: FormField, v: SettingValue | undefined): SettingValue | undefined {
  if (v === undefined) return undefined
  switch (field.type) {
    case 'choice':
      return typeof v === 'string' && field.options?.includes(v) ? v : undefined
    case 'toggle':
      return typeof v === 'boolean' ? v : undefined
    case 'number':
      return typeof v === 'number' && Number.isFinite(v) ? v : undefined
    default:
      return typeof v === 'string' ? v : String(v)
  }
}

/** Every setting's value: the writer's where they set one, else the definition's default. */
export function settingsOf(a: Action, prefs?: AnalyzerPrefs): Record<string, SettingValue> {
  const out: Record<string, SettingValue> = {}
  for (const f of a.settings) {
    const v = valid(f, prefs?.settings?.[f.id]) ?? f.default
    out[f.id] = v ?? (f.type === 'toggle' ? false : '')
  }
  return out
}

/**
 * The settings as a prompt reads them: a choice in the prompt's language, a toggle as yes or no.
 * French prompts get a choice's French option when the definition gives one.
 */
export function settingsText(
  a: Action,
  values: Record<string, SettingValue>,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): Record<string, string> {
  const out: Record<string, string> = {}
  for (const f of a.settings) {
    const v = values[f.id]
    if (f.type === 'choice' && lang !== 'en' && typeof v === 'string') {
      const i = f.options?.indexOf(v) ?? -1
      out[f.id] = (i >= 0 && fieldOptions(f, lang)[i]) || v
    } else if (typeof v === 'boolean') out[f.id] = v ? YES[lang] : NO[lang]
    else out[f.id] = v === undefined ? '' : String(v)
  }
  return out
}

/** Whether an analyzer runs by itself: the writer's switch, else its trigger. */
export function isOn(a: Action, prefs?: AnalyzerPrefs): boolean {
  if (!a.run || a.run.on === 'off' || a.run.on === 'manual') return false
  return prefs?.on ?? true
}
