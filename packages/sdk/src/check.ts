import {
  LANGUAGES,
  parseStructure,
  structureFileName,
  SUBTEMPLATE_LISTS,
  templatesFromFiles,
} from '@shiro/core'
import type {
  BookTemplate,
  ListedTemplate,
  ListingBrings,
  ListingSubtemplates,
  SubtemplateList,
  Template,
  TemplateCategory,
} from '@shiro/core'
import { checkPackage, needsReview, runsCode, type PluginPackage } from './manifest'

/**
 * The gallery's automated checks on a plugin's code (plugins spec section 10.2): what a sandboxed
 * script should never try, and code that hides what it does. The same checks run locally with
 * `shiro plugin check`.
 */
export interface PluginProblem {
  level: 'error' | 'warning'
  /** A stable code, worded by the apps: `eval`, `dynamic-import`, `blocked:fetch`, `obfuscated`… */
  code: string
  file?: string
  detail?: string
}

const BLOCKED_USES = [
  'XMLHttpRequest',
  'WebSocket',
  'WebSocketStream',
  'FontFace',
  'WebTransport',
  'EventSource',
  'importScripts',
  'SharedWorker',
  'BroadcastChannel',
  'indexedDB',
  'localStorage',
  'sessionStorage',
  'document.cookie',
]

/** Problems in a script's text. A plugin reaches the network only through `shiro.fetch`. */
export function scanScript(code: string, file = 'main.js'): PluginProblem[] {
  const out: PluginProblem[] = []
  const add = (level: PluginProblem['level'], c: string, detail?: string) =>
    out.push({ level, code: c, file, ...(detail ? { detail } : {}) })
  // Comments and strings say nothing about what runs; keep only code-ish text for the word checks.
  const bare = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
  if (/\beval\s*\(/.test(bare)) add('error', 'eval')
  // Also the constructor reached through a function: `(async () => {}).constructor('…')`.
  if (
    /\bnew\s+Function\s*\(|\bFunction\s*\(\s*['"`]/.test(bare) ||
    /\.\s*constructor\s*\(\s*['"`]/.test(bare) ||
    /\[\s*['"`]constructor['"`]\s*\]\s*\(/.test(bare)
  )
    add('error', 'function-constructor')
  if (/\bimport\s*\(/.test(bare)) add('error', 'dynamic-import')
  if (/(^|[^.\w])fetch\s*\(/.test(bare)) add('error', 'blocked:fetch', 'use shiro.fetch')
  for (const name of BLOCKED_USES)
    if (new RegExp(`(^|[^\\w.])${name.replace('.', '\\.')}\\b`).test(bare))
      add('error', `blocked:${name}`)
  // Obfuscation: very long lines with no spaces, or long encoded blobs decoded at run time.
  const longest = Math.max(0, ...code.split('\n').map((l) => l.replace(/\s/g, '').length))
  const spaces = (code.match(/\s/g) ?? []).length / Math.max(code.length, 1)
  if (longest > 4000 && spaces < 0.02) add('warning', 'obfuscated', 'minified or packed code')
  if (/atob\s*\(\s*['"`][A-Za-z0-9+/=]{400,}/.test(code)) add('error', 'encoded-code')
  if (/\\x[0-9a-f]{2}(?:\\x[0-9a-f]{2}){40,}/i.test(code)) add('error', 'encoded-code')
  return out
}

/** Every check on a package: its files, then each script and HTML panel. */
export function checkPluginCode(p: PluginPackage): PluginProblem[] {
  const out: PluginProblem[] = checkPackage(p).map((detail) => ({
    level: 'error' as const,
    code: 'package',
    detail,
  }))
  const m = p.manifest
  if (m.main && p.files[m.main] !== undefined) out.push(...scanScript(p.files[m.main]!, m.main))
  for (const panel of m.contributes.panels ?? [])
    if (panel.html && p.files[panel.html] !== undefined) {
      const html = p.files[panel.html]!
      // A panel's own scripts run in a sealed frame; remote scripts never load.
      if (/<script[^>]+src\s*=\s*["']?https?:/i.test(html))
        out.push({ level: 'error', code: 'remote-script', file: panel.html })
      for (const s of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))
        out.push(...scanScript(s[1] ?? '', panel.html).filter((x) => x.code !== 'blocked:fetch'))
    }
  // Structures (docs/structures): front matter, beats with shares rising from 0 to 100, plotlines.
  for (const file of m.structures ?? []) {
    const text = p.files[file]
    const name = structureFileName(file.split('/').pop() ?? '')
    if (text === undefined) continue
    if (!name) {
      out.push({ level: 'error', code: 'structure', file, detail: 'Not a Markdown file' })
      continue
    }
    const r = parseStructure(text, name.id, name.language)
    if (!r.structure)
      out.push({ level: 'error', code: 'structure', file, detail: r.problems.join('; ') })
    else
      for (const detail of r.problems)
        out.push({ level: 'warning', code: 'structure', file, detail })
  }
  // Templates (docs/templates): front matter, variables, and prompts; a book template carries
  // the shape of a project, never its text.
  if (m.templates?.length) {
    const roots = m.templates.map((t) => t.replace(/\/+$/, ''))
    const mine = Object.fromEntries(
      Object.entries(p.files).filter(([path]) =>
        roots.some(
          (r) =>
            path === r ||
            path.startsWith(`${r}/`) ||
            path.replace(/\.(?:fr|de|es|hi|ja)\.md$/, '.md') === r,
        ),
      ),
    )
    for (const lang of LANGUAGES) {
      const r = templatesFromFiles(mine, lang)
      for (const x of r.problems)
        if (!out.some((o) => o.code === 'template' && o.file === x.path && o.detail === x.problem))
          out.push({ level: 'error', code: 'template', file: x.path, detail: x.problem })
      // A template refused for its problems was found: those problems say what to fix.
      if (lang === 'en' && !r.templates.length && !r.refused.length)
        out.push({ level: 'error', code: 'template', file: roots[0]!, detail: 'No template found' })
    }
  }
  return out
}

/** A plugin's templates the app offers, in one language: what the gallery lists. */
function offered(p: PluginPackage, language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'): Template[] {
  const m = p.manifest
  if (!m.templates?.length) return []
  const roots = m.templates.map((t) => t.replace(/\/+$/, ''))
  const mine = Object.fromEntries(
    Object.entries(p.files).filter(([path]) =>
      roots.some(
        (r) => path === r || path.startsWith(`${r}/`) || path === r.replace(/\.md$/, '.fr.md'),
      ),
    ),
  )
  return templatesFromFiles(mine, language).templates
}

/** Each kind of template's category, in the gallery's order (a `chapter` once that kind is read). */
const CATEGORY_OF: Record<string, TemplateCategory> = {
  book: 'template-books',
  chapter: 'template-chapters',
  scene: 'template-scenes',
  entry: 'template-entries',
  note: 'template-notes',
}

/** The kind of template each of a book template's subtemplate lists holds. */
const KIND_OF_LIST = SUBTEMPLATE_LISTS as Record<SubtemplateList, string>

/**
 * The kinds of template a plugin brings, for the gallery's Templates filter (docs/templates):
 * Books, Chapters, Scenes, Characters and places, Notes. A book template's subtemplates count
 * (docs/templates/README.md, “In the gallery”): a plugin whose Romance brings the meet cute is
 * listed under Scenes too, so a subtemplate can be found on its own. Stored beside its categories.
 */
export function templateCategories(p: PluginPackage): TemplateCategory[] {
  const kinds = new Set<string>()
  for (const t of offered(p, 'en')) {
    kinds.add(t.kind)
    if (t.kind !== 'book') continue
    for (const [list, ids] of Object.entries(t.subtemplates) as [SubtemplateList, string[]][])
      if (ids.length) kinds.add(KIND_OF_LIST[list])
    for (const x of t.templates) kinds.add(x.kind)
  }
  return Object.entries(CATEGORY_OF).flatMap(([kind, c]) => (kinds.has(kind) ? [c] : []))
}

/**
 * What a plugin's book templates bring, by list, for its listing to show (docs/templates/README.md,
 * “In the gallery”): each subtemplate once, with its name in English and in French when it has one.
 * Every answer's are included: the listing shows all a book can get. Stored beside its categories.
 */
export function templateSubtemplates(p: PluginPackage): ListingSubtemplates {
  const en = offered(p, 'en').filter((t): t is BookTemplate => t.kind === 'book')
  const fr = offered(p, 'fr').filter((t): t is BookTemplate => t.kind === 'book')
  const out: ListingSubtemplates = {}
  for (const t of en) {
    const t2 = fr.find((x) => x.id === t.id)
    for (const list of Object.keys(KIND_OF_LIST) as SubtemplateList[]) {
      const kind = KIND_OF_LIST[list]
      const all = [
        ...t.subtemplates[list],
        ...t.ask.flatMap((q) => q.choices.flatMap((c) => c.subtemplates?.[list] ?? [])),
      ]
      for (const id of all) {
        if (out[list]?.some((x) => x.id === id)) continue
        const one = t.templates.find((x) => x.kind === kind && x.id === id)
        const two = t2?.templates.find((x) => x.kind === kind && x.id === id)
        ;(out[list] ??= []).push({
          id,
          name: one?.name ?? id,
          ...(two && two.language === 'fr' && two.name !== one?.name ? { nameFr: two.name } : {}),
        })
      }
    }
  }
  return out
}

/**
 * What else a plugin's book templates bring, for its listing's preview (docs/templates/README.md,
 * “In the gallery” and “Sharing by link”): the cast and notes of its binder, its kinds (`kinds/`),
 * export styles (`styles/*.json`), editions and presets (`compile.yaml`), each once, named in
 * English and in French when it has a French name. Undefined for a plugin with no book template.
 * Stored beside its categories.
 */
export function templateBrings(p: PluginPackage): ListingBrings | undefined {
  const en = offered(p, 'en').filter((t): t is BookTemplate => t.kind === 'book')
  if (!en.length) return undefined
  const fr = offered(p, 'fr').filter((t): t is BookTemplate => t.kind === 'book')
  const out: ListingBrings = {
    cast: [],
    notes: [],
    kinds: [],
    styles: [],
    editions: [],
    presets: [],
  }
  const add = (list: ListedTemplate[], id: string, name: string, nameFr: string | undefined) => {
    if (list.some((x) => x.id === id)) return
    list.push({ id, name, ...(nameFr && nameFr !== name ? { nameFr } : {}) })
  }
  for (const t of en) {
    const t2 = fr.find((x) => x.id === t.id && x.language === 'fr')
    // The binder's cast and notes have no id of their own: their slot, else their place in it.
    const each = <X>(xs: X[] | undefined, ys: X[] | undefined, key: (x: X, i: number) => string) =>
      (xs ?? []).map((x, i) => ({ x, id: key(x, i), y: ys?.[i] }))
    for (const { x, id, y } of each(t.binder?.cast, t2?.binder?.cast, (c, i) => c.slot ?? `${i}`))
      add(out.cast, id, x.name, y?.name)
    for (const { x, id, y } of each(t.binder?.notes, t2?.binder?.notes, (n, i) => n.slot ?? `${i}`))
      add(out.notes, id, x.title, y?.title)
    for (const k of t.kinds)
      add(out.kinds, k.id, k.name, t2?.kinds.find((x) => x.id === k.id)?.name)
    for (const st of t.styles)
      add(out.styles, st.id, st.name, t2?.styles.find((x) => x.id === st.id)?.name)
    for (const e of t.editions)
      add(out.editions, e.id, e.name ?? e.id, t2?.editions.find((x) => x.id === e.id)?.name)
    for (const preset of Object.keys(t.compile))
      if (!out.presets.includes(preset)) out.presets.push(preset)
  }
  return out
}

/**
 * Where a submission goes (spec section 10.2): straight to the gallery after the checks, or to a
 * person on the Shiro team first.
 */
export function reviewRoute(
  p: PluginPackage,
  problems: PluginProblem[],
): 'live' | 'review' | 'refused' {
  if (problems.some((x) => x.level === 'error')) return 'refused'
  if (needsReview(p.manifest) || problems.length) return 'review'
  return 'live'
}

export { needsReview, runsCode }
