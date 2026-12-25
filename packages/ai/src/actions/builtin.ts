import { parseFile, serializeFile } from '@shiro/core'
import { BUILTIN_ACTION_FILES } from './builtin-actions'
import {
  parseAction,
  type Action,
  type ActionProblem,
  type FormField,
  type ParseActionOptions,
} from './format'

/** Shiro's own plugin: its actions and skills ship with every build. */
export const CORE_PLUGIN = 'com.meetshiro.core'

export { BUILTIN_ACTION_FILES }

/**
 * Reads the action files of one folder: every `<id>.md` that is not a translation
 * (`<id>.fr.md`, `<id>.de.md`, `<id>.es.md`, `<id>.hi.md`, `<id>.ja.md`) or a step prompt (`*.prompt.md`), with its
 * translated bodies and the other files.
 */
export function actionsFromFiles(
  files: Record<string, string>,
  opts: Omit<ParseActionOptions, 'files' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>,
  only?: string[],
): { actions: Action[]; problems: { file: string; problems: ActionProblem[] }[] } {
  const actions: Action[] = []
  const problems: { file: string; problems: ActionProblem[] }[] = []
  const names = only ?? Object.keys(files).filter(isActionFile)
  for (const name of names) {
    const text = files[name]
    if (text === undefined) {
      problems.push({ file: name, problems: [{ level: 'error', message: 'The file is missing' }] })
      continue
    }
    // Checks live beside actions but are not actions (13.2); nor is a tracker without a prompt,
    // which only declares what the writer records by hand (12).
    if (CHECK_FILE.test(text) || (TRACKER_FILE.test(text) && !parseFile(text).body.trim())) continue
    const dir = name.includes('/') ? name.slice(0, name.lastIndexOf('/') + 1) : ''
    const local: Record<string, string> = {}
    for (const [k, v] of Object.entries(files))
      if (k.startsWith(dir)) local[k.slice(dir.length)] = v
    const body = (lang: string) => files[name.replace(/\.md$/, `.${lang}.md`)]
    const fr = body('fr')
    const de = body('de')
    const es = body('es')
    const hi = body('hi')
    const ja = body('ja')
    const r = parseAction(text, {
      ...opts,
      files: local,
      ...(fr !== undefined ? { fr } : {}),
      ...(de !== undefined ? { de } : {}),
      ...(es !== undefined ? { es } : {}),
      ...(hi !== undefined ? { hi } : {}),
      ...(ja !== undefined ? { ja } : {}),
    })
    if (r.problems.length) problems.push({ file: name, problems: r.problems })
    if (r.ok) actions.push(r.action)
  }
  return { actions, problems }
}

const kindLine = (k: string) =>
  new RegExp(`^---\\r?\\n(?:(?!---)[^\\n]*\\n)*?kind:\\s*['"]?${k}['"]?\\s*\\r?\\n`)
const CHECK_FILE = kindLine('check')
const TRACKER_FILE = kindLine('tracker')

export const isActionFile = (name: string) =>
  name.endsWith('.md') && !/\.(?:fr|de|es|hi|ja)\.md$/.test(name) && !name.endsWith('.prompt.md')

let cached: Action[] | null = null

/** Shiro's own actions, in the order the menus show them. */
export function builtinActions(): Action[] {
  if (!cached)
    cached = actionsFromFiles(
      BUILTIN_ACTION_FILES,
      { plugin: CORE_PLUGIN, builtin: true },
      ORDER.map((id) => `${id}.md`),
    ).actions
  return cached
}

const ORDER = [
  'continue',
  'rewrite',
  'tighter',
  'vivid',
  'show',
  'expand',
  'shorten',
  'easier',
  'darker',
  'lighter',
  'dialogue',
  'sensory',
  'describe',
  'proofread',
  'tidy',
  'review',
  'summarize',
  'synopsis',
  'scene-info',
  'beats',
  'beat-places',
  'scan',
  'continuity',
  'voice',
  'pacing',
  'brainstorm',
  'alternatives',
  'rate',
  'knowledge',
  'knowledge-review',
  'world-rules',
]

/** Resolves `extends: shiro/<id>@<n>` for files the writer, a series or a plugin made (11.11). */
export const shiroBase = (id: string): Action | undefined =>
  builtinActions().find((a) => a.id === id)

export function builtinAction(id: string): Action {
  const a = builtinActions().find((x) => x.id === id)
  if (!a) throw new Error(`No built-in action ${id}`)
  return a
}

/**
 * An action as a file the writer can edit ("Duplicate and edit"): its front matter and the
 * prompt of its last step. Built-in handlers stay behind, so the copy is a plain prompt.
 */
export function actionSource(
  a: Action,
  id = `${a.id}-copy`,
): { en: string; fr?: string; de?: string; es?: string; hi?: string; ja?: string } {
  const last = a.steps[a.steps.length - 1]!
  const data: Record<string, unknown> = {
    id,
    kind: a.kind,
    title: a.title,
    ...(a.titleFr ? { title_fr: a.titleFr } : {}),
    ...(a.titleDe ? { title_de: a.titleDe } : {}),
    ...(a.titleEs ? { title_es: a.titleEs } : {}),
    ...(a.titleHi ? { title_hi: a.titleHi } : {}),
    ...(a.titleJa ? { title_ja: a.titleJa } : {}),
    description: a.description,
    ...(a.descriptionFr ? { description_fr: a.descriptionFr } : {}),
    ...(a.descriptionDe ? { description_de: a.descriptionDe } : {}),
    ...(a.descriptionEs ? { description_es: a.descriptionEs } : {}),
    ...(a.descriptionHi ? { description_hi: a.descriptionHi } : {}),
    ...(a.descriptionJa ? { description_ja: a.descriptionJa } : {}),
    ...(a.icon ? { icon: a.icon } : {}),
    surfaces: a.surfaces,
    input: a.input,
    ...(a.form.length
      ? {
          form: a.form.map(fieldData),
        }
      : {}),
    ...(a.settings.length ? { settings: a.settings.map(fieldData) } : {}),
    output:
      last.handler === 'proofread'
        ? { mode: 'fixes' }
        : a.outputs.length > 1
          ? a.outputs
          : a.output,
    ...(a.model.prefer || a.model.needs ? { model: a.model } : {}),
    ...(a.temperature !== undefined ? { temperature: a.temperature } : {}),
    ...(a.variants > 1 ? { variants: a.variants } : {}),
    ...(a.skills.length ? { skills: a.skills } : {}),
  }
  const prompt = (p: string) =>
    last.handler && !/\{\{\s*(scene|scope|selection)\b/.test(p)
      ? `${p}\n\n${a.input.scope === 'chapter' || a.input.scope === 'book' ? '{{scope}}' : '{{scene}}'}`
      : p
  return {
    en: serializeFile(data, `\n${prompt(last.prompt)}\n`),
    ...(last.promptFr ? { fr: `${prompt(last.promptFr)}\n` } : {}),
    ...(last.promptDe ? { de: `${prompt(last.promptDe)}\n` } : {}),
    ...(last.promptEs ? { es: `${prompt(last.promptEs)}\n` } : {}),
    ...(last.promptHi ? { hi: `${prompt(last.promptHi)}\n` } : {}),
    ...(last.promptJa ? { ja: `${prompt(last.promptJa)}\n` } : {}),
  }
}

function fieldData(f: FormField): Record<string, unknown> {
  return {
    id: f.id,
    type: f.type,
    label: f.label,
    ...(f.labelFr ? { label_fr: f.labelFr } : {}),
    ...(f.labelDe ? { label_de: f.labelDe } : {}),
    ...(f.labelEs ? { label_es: f.labelEs } : {}),
    ...(f.labelHi ? { label_hi: f.labelHi } : {}),
    ...(f.labelJa ? { label_ja: f.labelJa } : {}),
    ...(f.options ? { options: f.options } : {}),
    ...(f.optionsFr ? { options_fr: f.optionsFr } : {}),
    ...(f.optionsDe ? { options_de: f.optionsDe } : {}),
    ...(f.optionsEs ? { options_es: f.optionsEs } : {}),
    ...(f.optionsHi ? { options_hi: f.optionsHi } : {}),
    ...(f.optionsJa ? { options_ja: f.optionsJa } : {}),
    ...(f.default !== undefined ? { default: f.default } : {}),
  }
}

/**
 * **Edit** on one of Shiro's analyzers (docs/analysis section 11.11): a copy that extends it, so
 * it keeps Shiro's handler, settings and outputs and only its prompt is the writer's. It replaces
 * Shiro's in the project, and Reset deletes it.
 */
export function analyzerSource(a: Action): {
  en: string
  fr?: string
  de?: string
  es?: string
  hi?: string
  ja?: string
} {
  const last = a.steps[a.steps.length - 1]!
  const data = { extends: `shiro/${a.id}@${a.version ?? 1}` }
  return {
    en: serializeFile(data, `\n${last.prompt}\n`),
    ...(last.promptFr ? { fr: `${last.promptFr}\n` } : {}),
    ...(last.promptDe ? { de: `${last.promptDe}\n` } : {}),
    ...(last.promptEs ? { es: `${last.promptEs}\n` } : {}),
    ...(last.promptHi ? { hi: `${last.promptHi}\n` } : {}),
    ...(last.promptJa ? { ja: `${last.promptJa}\n` } : {}),
  }
}

/** A template for New tracker (docs/analysis section 12). */
export interface TrackerTemplate {
  id: string
  title: string
  titleFr?: string
  titleDe?: string
  titleEs?: string
  titleHi?: string
  titleJa?: string
  /** The file as New tracker copies it into the project. */
  text: string
}

const TEMPLATE_ORDER = [
  'knowledge',
  'wounds',
  'possessions',
  'allegiances',
  'appearance',
  'relationships',
  'resources',
  'clues',
  'blank',
]

/** Knowledge, Wounds and illness, Possessions … and blank, in the order New tracker lists them. */
export function trackerTemplates(): TrackerTemplate[] {
  const out: TrackerTemplate[] = []
  for (const id of TEMPLATE_ORDER) {
    const text =
      id === 'knowledge'
        ? BUILTIN_ACTION_FILES['knowledge.md']
        : BUILTIN_ACTION_FILES[`trackers/${id}.md`]
    if (!text) continue
    const { data } = parseFile(text)
    // A copy is the writer's own: it is not one of Shiro's versions.
    const own = text.replace(/^version: \d+\n/m, '')
    out.push({
      id,
      title: typeof data.title === 'string' ? data.title : id,
      ...(typeof data.title_fr === 'string' ? { titleFr: data.title_fr } : {}),
      ...(typeof data.title_de === 'string' ? { titleDe: data.title_de } : {}),
      ...(typeof data.title_es === 'string' ? { titleEs: data.title_es } : {}),
      ...(typeof data.title_hi === 'string' ? { titleHi: data.title_hi } : {}),
      ...(typeof data.title_ja === 'string' ? { titleJa: data.title_ja } : {}),
      text: own,
    })
  }
  return out
}
