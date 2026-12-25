/**
 * Compile settings, editions and export styles in a book template (docs/templates/README.md,
 * “Editions and styles”). `compile.yaml` (`compile.fr.yaml` for a French book) holds settings by
 * shipped preset under `presets`, and the book's own editions under `editions`, each as
 * `.shiro/editions.json` holds an edition with its changes from its preset as
 * `.shiro/compile/<id>.json` holds them. A style it names that is not Shiro's is a file beside it,
 * `styles/<id>.json` (`styles/<id>.fr.json`), as a book keeps its own in `.shiro/styles/`.
 */
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml'
import { bookOf, isScriptFormat } from '../book'
import {
  EDITIONS_FILE,
  STORES,
  editionPath,
  readEditions,
  writeEditions,
  type Edition,
  type StoreId,
} from '../compile/editions'
import { ornamentById } from '../compile/ornaments'
import { FORMATS, PRESETS, TRIMS, presetSettings, type PresetId } from '../compile/presets'
import {
  builtinStyle,
  readStyle,
  readStyles,
  shareableStyle,
  writeStyle,
  type ExportStyle,
} from '../compile/styles'
import type { Vault } from '../vault/vault'

/** An edition a book template brings: the edition as the book keeps it, and its changes. */
export interface TemplateEdition extends Edition {
  /** Its settings that differ from its preset's, as `.shiro/compile/<id>.json` holds them. */
  settings: Record<string, unknown>
}

/** What `compile.yaml` and `styles/` give a book template. */
export interface TemplateCompile {
  /** Settings by shipped preset, as `.shiro/compile/<preset>.json` holds them. */
  presets: Partial<Record<PresetId, Record<string, unknown>>>
  editions: TemplateEdition[]
  /** The styles it carries, in its language: those it names that are not Shiro's. */
  styles: ExportStyle[]
}

/** An edition's id in a template: lowercase words joined by - or _ (an edition the app made: `ed_…`). */
const EDITION_ID = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/
const STYLE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const STYLE_FILE = /^styles\/([^/]+?)(\.(?:fr|de|es|hi|ja))?\.json$/
const EDITION_KEYS = ['id', 'kind', 'from', 'name', 'stores', 'settings']
const STYLE_KEYS = [
  'id',
  'name',
  'fonts',
  'opening',
  'ornament',
  'sceneBreak',
  'dropCaps',
  'smallCaps',
  'elements',
]
const ENUMS: Record<string, readonly string[]> = {
  format: FORMATS,
  trim: Object.keys(TRIMS),
  numbering: ['word', 'number', 'roman', 'none'],
  notes: ['footnotes', 'chapter', 'book'],
}
/** Every setting an edition has, with a value of its type (`CompileSettings`). */
const SETTINGS: Record<string, unknown> = (() => {
  const s: Record<string, unknown> = { ...presetSettings('ebook', 'en') }
  delete s.preset
  return { ...s, script: false, trackChanges: false }
})()
const BACK_KEYS = [...Object.keys(SETTINGS.back as object), 'teaser']

/**
 * The styles a template's folder carries (`styles/<id>.json`), each in `language` when it has a
 * French file. A style the template carries is the writer's style as a book keeps it, with nothing
 * that is a file in a book (a heading image, an ornament drawn from an image), as the gallery takes
 * one: a template is shared as text.
 */
export function templateStyles(
  files: Record<string, string>,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  problems: string[],
): ExportStyle[] {
  const ids = new Set<string>()
  for (const path of Object.keys(files)) {
    const m = STYLE_FILE.exec(path)
    if (m) ids.add(m[1]!)
    else if (path.startsWith('styles/'))
      problems.push(`${path}: a style is styles/<id>.json, or styles/<id>.fr.json in French`)
  }
  const out: ExportStyle[] = []
  for (const id of [...ids].sort()) {
    const own = `styles/${id}.${language}.json`
    const path = language !== 'en' && files[own] !== undefined ? own : `styles/${id}.json`
    if (files[path] === undefined) {
      const fr = Object.keys(files).find((f) => f.startsWith(`styles/${id}.`)) ?? own
      problems.push(`${fr}: needs styles/${id}.json beside it`)
      continue
    }
    const style = styleOf(path, files[path]!, id, problems)
    if (style) out.push(style)
  }
  return out
}

function styleOf(path: string, text: string, id: string, problems: string[]): ExportStyle | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (e) {
    problems.push(`${path}: ${(e as Error).message.split('\n')[0]}`)
    return null
  }
  const style = readStyle(raw)
  if (!style) {
    problems.push(`${path}: a style needs an \`id\``)
    return null
  }
  const before = problems.length
  if (style.id !== id) problems.push(`${path}: its \`id\` is "${style.id}", not "${id}"`)
  if (!STYLE_ID.test(id)) problems.push(`${path}: "${id}" is not a style id: lowercase words and -`)
  if (builtinStyle(id))
    problems.push(
      `${path}: "${id}" is one of Shiro's styles, which a template names without a file`,
    )
  for (const k of Object.keys(raw as object))
    if (!STYLE_KEYS.includes(k))
      problems.push(
        k === 'headingImage'
          ? `${path}: \`headingImage\` is an image in a book, which a template cannot carry`
          : `${path}: "${k}" is not a style's (${STYLE_KEYS.join(', ')})`,
      )
  if (style.ornament && !ornamentById(style.ornament))
    problems.push(`${path}: "ornament: ${style.ornament}" is not one of Shiro's ornaments`)
  return problems.length > before ? null : style
}

/** The problems of a set of settings, as an edition's or a preset's file holds them. */
function settingsProblems(where: string, v: unknown, styles: Set<string>, problems: string[]) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) {
    problems.push(`${where}: settings are keys and values, such as { fontSize: 12 }`)
    return
  }
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    const base = SETTINGS[k]
    if (k === 'exclude' || k === 'preset')
      problems.push(
        k === 'exclude'
          ? `${where}: \`exclude\` names a book's own chapters and scenes, which a template cannot know`
          : `${where}: \`preset\` is the edition's \`from\`, or the key under \`presets\``,
      )
    else if (base === undefined) problems.push(`${where}: "${k}" is not a compile setting`)
    else if (k === 'style') {
      if (typeof x !== 'string' || !(builtinStyle(x) || styles.has(x)))
        problems.push(
          `${where}: "style: ${String(x)}" is none of Shiro's styles, and not in styles/`,
        )
    } else if (ENUMS[k]) {
      if (!ENUMS[k].includes(x as string))
        problems.push(`${where}: "${k}: ${String(x)}" must be one of ${ENUMS[k].join(', ')}`)
    } else if (k === 'front' || k === 'back') {
      const keys = k === 'back' ? BACK_KEYS : Object.keys(base as object)
      if (!x || typeof x !== 'object' || Array.isArray(x))
        problems.push(`${where}: \`${k}\` is yes or no for each of ${keys.join(', ')}`)
      else
        for (const [p, y] of Object.entries(x))
          if (!keys.includes(p) || typeof y !== 'boolean')
            problems.push(`${where}: \`${k}.${p}\` is not yes or no for one of ${keys.join(', ')}`)
    } else if (typeof x !== typeof base)
      problems.push(
        `${where}: "${k}" is ${typeof base === 'boolean' ? 'yes or no' : `a ${typeof base}`}`,
      )
  }
}

/**
 * Reads `compile.yaml` (or `compile.fr.yaml`, named `file`): `presets` and `editions`, nothing
 * else, every setting checked and every style named one of Shiro's or one of `styles`.
 */
export function parseTemplateCompile(
  text: string,
  file: string,
  styles: readonly ExportStyle[],
  problems: string[],
): Pick<TemplateCompile, 'presets' | 'editions'> {
  const out: Pick<TemplateCompile, 'presets' | 'editions'> = { presets: {}, editions: [] }
  let raw: unknown
  try {
    raw = parseYaml(text)
  } catch (e) {
    problems.push(`${file}: ${(e as Error).message.split('\n')[0]}`)
    return out
  }
  if (raw === null || raw === undefined) return out
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    problems.push(`${file}: holds \`presets\` and \`editions\``)
    return out
  }
  const carried = new Set(styles.map((s) => s.id))
  const o = raw as Record<string, unknown>
  for (const k of Object.keys(o))
    if (k !== 'presets' && k !== 'editions')
      problems.push(
        PRESETS.includes(k as PresetId)
          ? `${file}: "${k}" is a preset: its settings go under \`presets\``
          : `${file}: "${k}" is neither \`presets\` nor \`editions\``,
      )
  if (o.presets !== undefined) {
    if (!o.presets || typeof o.presets !== 'object' || Array.isArray(o.presets))
      problems.push(`${file}: \`presets\` holds settings by preset (${PRESETS.join(', ')})`)
    else
      for (const [k, v] of Object.entries(o.presets as Record<string, unknown>)) {
        if (!PRESETS.includes(k as PresetId)) {
          problems.push(`${file}: "${k}" is not a preset (${PRESETS.join(', ')})`)
          continue
        }
        const before = problems.length
        settingsProblems(`${file} presets.${k}`, v, carried, problems)
        if (problems.length === before) out.presets[k as PresetId] = v as Record<string, unknown>
      }
  }
  if (o.editions !== undefined && !Array.isArray(o.editions))
    problems.push(`${file}: \`editions\` is a list`)
  for (const [i, v] of (Array.isArray(o.editions) ? o.editions : []).entries()) {
    const e = (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>
    const id = typeof e.id === 'string' ? e.id : ''
    const where = `${file} editions.${id || i + 1}`
    const before = problems.length
    if (!id || !EDITION_ID.test(id))
      problems.push(`${where}: an edition needs an \`id\`: lowercase words and - or _`)
    else if (PRESETS.includes(id as PresetId))
      problems.push(`${where}: "${id}" is a preset: its settings go under \`presets\``)
    else if (out.editions.some((x) => x.id === id)) problems.push(`${where}: a second "${id}"`)
    for (const k of Object.keys(e))
      if (!EDITION_KEYS.includes(k))
        problems.push(`${where}: "${k}" is not an edition's (${EDITION_KEYS.join(', ')})`)
    if (e.kind !== undefined && e.kind !== 'book')
      problems.push(`${where}: \`kind\` is book: box sets and bibles are a series'`)
    if (!PRESETS.includes(e.from as PresetId))
      problems.push(`${where}: \`from\` is the preset it starts from (${PRESETS.join(', ')})`)
    if (e.name !== undefined && (typeof e.name !== 'string' || !e.name.trim()))
      problems.push(`${where}: \`name\` is its name`)
    if (
      e.stores !== undefined &&
      !(Array.isArray(e.stores) && e.stores.every((x) => STORES.includes(x as StoreId)))
    )
      problems.push(`${where}: \`stores\` is a list of ${STORES.join(', ')}`)
    if (e.settings !== undefined) settingsProblems(where, e.settings, carried, problems)
    if (problems.length > before) continue
    out.editions.push({
      id,
      kind: 'book',
      from: e.from as PresetId,
      ...(typeof e.name === 'string' ? { name: e.name.trim() } : {}),
      ...(Array.isArray(e.stores) && e.stores.length ? { stores: e.stores as StoreId[] } : {}),
      settings: (e.settings ?? {}) as Record<string, unknown>,
    })
  }
  return out
}

/** Whether the book is a script, whose shipped editions are a script's (`defaultEditions`). */
const scriptBook = (v: Vault) => isScriptFormat(bookOf(v.project, v.series).format)

/** The template's styles and editions the book has none of by id (Add from a template). */
export async function missingCompile(
  v: Vault,
  c: Pick<TemplateCompile, 'editions' | 'styles'>,
): Promise<{ editions: TemplateEdition[]; styles: ExportStyle[] }> {
  const had = new Set((await readEditions(v.fs, 'book', scriptBook(v))).map((e) => e.id))
  const own = new Set((await readStyles(v.fs)).map((s) => s.id))
  return {
    editions: c.editions.filter((e) => !had.has(e.id)),
    styles: c.styles.filter((s) => !own.has(s.id)),
  }
}

/**
 * Writes a template's presets' settings, styles and editions into a book, each only where the
 * book has none by id: a style into `.shiro/styles/`, an edition after the book's own in
 * `.shiro/editions.json` (the shipped ones kept), with its settings. Nothing is replaced.
 */
export async function writeTemplateCompile(
  v: Vault,
  c: { presets: TemplateCompile['presets']; editions: TemplateEdition[]; styles: ExportStyle[] },
): Promise<void> {
  for (const [id, settings] of Object.entries(c.presets)) {
    const path = editionPath(id)
    if (await v.fs.exists(path)) continue
    await v.fs.mkdir('.shiro/compile')
    await v.fs.write(path, `${JSON.stringify(settings, null, 2)}\n`)
  }
  const { editions, styles } = await missingCompile(v, c)
  for (const s of styles) await writeStyle(v.fs, s)
  if (!editions.length) return
  const list = await readEditions(v.fs, 'book', scriptBook(v))
  await writeEditions(v.fs, [...list, ...editions.map(({ settings: _, ...e }) => e)])
  for (const e of editions) {
    if (!Object.keys(e.settings).length || (await v.fs.exists(editionPath(e.id)))) continue
    await v.fs.mkdir('.shiro/compile')
    await v.fs.write(editionPath(e.id), `${JSON.stringify(e.settings, null, 2)}\n`)
  }
}

/**
 * What Save project as template keeps of a book's compile settings, as a template's files: the
 * presets' saved settings and the book's own editions with theirs (`compile.yaml`), and, with
 * `styles`, each style of the book's own they name (`styles/<id>.json`), as the gallery takes a
 * style. A style they name that is not kept (or is the series') is left out of the settings, so
 * the template opens on Classic rather than be refused.
 */
export async function keptCompileFiles(
  v: Vault,
  keep: { compile: boolean; styles?: boolean },
): Promise<Record<string, string>> {
  const files: Record<string, string> = {}
  if (!keep.compile) return files
  const read = async (path: string): Promise<Record<string, unknown> | null> => {
    try {
      if (!(await v.fs.exists(path))) return null
      const x = JSON.parse(await v.fs.read(path)) as unknown
      if (!x || typeof x !== 'object' || Array.isArray(x)) return null
      // What the book leaves out names its own chapters and scenes: the next book has others.
      const s = { ...(x as Record<string, unknown>) }
      delete s.exclude
      return s
    } catch {
      // A broken file is left behind.
      return null
    }
  }
  const presets: Record<string, Record<string, unknown>> = {}
  for (const id of PRESETS) {
    const s = await read(editionPath(id))
    if (s) presets[id] = s
  }
  const editions: Record<string, unknown>[] = []
  if (await v.fs.exists(EDITIONS_FILE))
    for (const e of await readEditions(v.fs, 'book', scriptBook(v))) {
      // The shipped editions are the presets'; a translation's edition is this book's alone.
      if (PRESETS.includes(e.id as PresetId) || e.kind !== 'book' || e.hidden || e.language)
        continue
      if (!EDITION_ID.test(e.id)) continue
      const settings = await read(editionPath(e.id))
      editions.push({
        id: e.id,
        from: e.from,
        ...(e.name ? { name: e.name } : {}),
        ...(e.stores?.length ? { stores: e.stores } : {}),
        ...(settings && Object.keys(settings).length ? { settings } : {}),
      })
    }
  const own = keep.styles ? await readStyles(v.fs) : []
  const named = (s: Record<string, unknown>) => {
    const id = s.style
    if (typeof id !== 'string' || builtinStyle(id)) return
    const style = own.find((x) => x.id === id && STYLE_ID.test(x.id))
    if (style)
      files[`styles/${id}.json`] = `${JSON.stringify(shareableStyle(style).style, null, 2)}\n`
    else delete s.style
  }
  for (const s of Object.values(presets)) named(s)
  for (const e of editions) if (e.settings) named(e.settings as Record<string, unknown>)
  const yaml: Record<string, unknown> = {}
  if (Object.keys(presets).length) yaml.presets = presets
  if (editions.length) yaml.editions = editions
  if (Object.keys(yaml).length) files['compile.yaml'] = stringifyYaml(yaml, { lineWidth: 0 })
  return files
}
