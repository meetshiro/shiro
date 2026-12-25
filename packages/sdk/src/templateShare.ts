import {
  compareVersions,
  LANGUAGES,
  type Language,
  parseFile,
  readAppTemplate,
  safeZipPath,
  templateFileName,
  unzipTexts,
  zipTexts,
  type AppTemplateRefusal,
  type AppTemplateReport,
  type ItemTemplate,
  type Template,
} from '@shiro/core'
import { checkPluginCode } from './check'
import {
  MAX_PACKAGE_BYTES,
  parseManifest,
  pluginLayers,
  withLocales,
  type PluginManifest,
  type PluginPackage,
} from './manifest'

/**
 * The writer's own templates in My library, and sharing them by file (docs/templates/README.md,
 * “Sharing by file” and “The library”). A template of the writer's lives in a plugin whose id
 * starts `my.templates.`: a book template in one of its own (`my.templates.<id>`), the chapter,
 * scene, entry and note templates together in "My templates" (`my.templates.library`). A
 * `.shirotemplate` is such a plugin as a zip, in the shape `shiro plugin new --layer template`
 * makes: `shiro-plugin.json` at its root and the files it names beside it. The app and the CLI both
 * read and write them here.
 */

/** The extension of a template shared as a file. */
export const TEMPLATE_FILE_EXTENSION = '.shirotemplate'
/** The writer's own scene, entry and note templates in My library. */
export const MY_TEMPLATES = 'my.templates.library'
/** The prefix of the plugins that hold the writer's own templates. */
export const MY_TEMPLATES_PREFIX = 'my.templates.'
/** Where "My templates" keeps each kind of item template. */
export const LIBRARY_DIRS = {
  chapter: 'chapters',
  scene: 'scenes',
  entry: 'entries',
  note: 'notes',
} as const

const MANIFEST = 'shiro-plugin.json'
/** What a template plugin holds: Markdown, YAML, its manifest, a README, an SVG icon. */
const TEXT = /\.(md|ya?ml|json|txt|svg)$/i
/**
 * What a share is read with: its text, and code, which is text too and is refused by the checks
 * with their own reason (a template carries no code). Anything else refuses it unread.
 */
const READ = /\.(md|ya?ml|json|txt|svg|m?js|cjs|ts)$/i
/** A Mac's own files in a folder, which a zip of it leaves out too. */
const SKIPPED_FILE = /(^|\/)(__MACOSX|\.DS_Store)(\/|$)/
/** A text's size in bytes, as UTF-8 holds it: what a limit in bytes counts. */
const byteLength = (s: string) => new TextEncoder().encode(s).length
/** The most files a shared template may hold: a book template with every subtemplate is ~100. */
export const MAX_TEMPLATE_FILES = 500

export const isMine = (p: { manifest: { id: string } }) =>
  p.manifest.id.startsWith(MY_TEMPLATES_PREFIX)

// ------------------------------------------------------------------- the templates of a plugin

/** A template in a plugin, and the files that are it: a book template's folder, or a file. */
export interface TemplateInPlugin {
  kind: Template['kind']
  id: string
  /** Its name and description in English (the template's own language when it has one). */
  name: string
  /** The folder of a book template, the file of another (its English or only version). */
  root: string
  /** Every file that is this template, both languages, by path in the plugin. */
  paths: string[]
}

/** A template file's translation beside it: `scene.md` → `scene.fr.md`, `scene.de.md`… */
const fileIn = (path: string, lang: Language) =>
  lang === 'en' ? path : path.replace(/\.md$/, `.${lang}.md`)
const OTHER_LANGUAGES = LANGUAGES.filter((l) => l !== 'en')

/** The templates a plugin brings, offered or refused, each with the files that are it. */
export function templatesIn(p: PluginPackage): TemplateInPlugin[] {
  const roots = (p.manifest.templates ?? []).map((t) => t.replace(/\/+$/, ''))
  const out: TemplateInPlugin[] = []
  for (const root of roots) {
    if (p.files[`${root}/template.md`] !== undefined) {
      const head = parseFile(p.files[`${root}/template.md`]!).data
      out.push({
        kind: 'book',
        id: root.split('/').pop()!,
        name: typeof head.name === 'string' ? head.name : '',
        root,
        paths: Object.keys(p.files).filter((f) => f.startsWith(`${root}/`)),
      })
      continue
    }
    // A file, or a folder of item templates.
    const files = Object.keys(p.files).filter(
      (f) => (f === root || f.startsWith(`${root}/`)) && templateFileName(f)?.language === 'en',
    )
    for (const f of files) {
      const head = parseFile(p.files[f]!).data
      const kind = head.template
      if (kind !== 'chapter' && kind !== 'scene' && kind !== 'entry' && kind !== 'note') continue
      out.push({
        kind,
        id: templateFileName(f)!.id,
        name: typeof head.name === 'string' ? head.name : '',
        root: f,
        paths: [
          f,
          ...OTHER_LANGUAGES.map((l) => fileIn(f, l)).filter((x) => p.files[x] !== undefined),
        ],
      })
    }
  }
  return out
}

/** Every template of the writer's, with the plugin that holds it. */
export function writerTemplates(
  library: readonly PluginPackage[],
): (TemplateInPlugin & { plugin: string })[] {
  return library
    .filter(isMine)
    .flatMap((p) => templatesIn(p).map((t) => ({ ...t, plugin: p.manifest.id })))
}

// ------------------------------------------------------------------------------ front matter

/** A YAML scalar as Shiro writes names, single quoted. */
const quoted = (s: string) => `'${s.replace(/'/g, "''")}'`

/**
 * A template file with one key of its front matter set (`null` removes it); the rest as written.
 * A file with no front matter gets one.
 */
export function withFrontMatter(text: string, key: string, value: string | null): string {
  const line = value === null ? null : `${key}: ${quoted(value)}`
  const m = /^(---\r?\n)([\s\S]*?)(\r?\n---)/.exec(text)
  if (!m) return line ? `---\n${line}\n---\n${text}` : text
  const re = new RegExp(`^${key}:.*$`, 'm')
  const head = m[2]!
  const next = re.test(head)
    ? line
      ? head.replace(re, line)
      : head.replace(new RegExp(`^${key}:.*(?:\\r?\\n|$)`, 'm'), '').replace(/\r?\n$/, '')
    : line
      ? `${head}\n${line}`
      : head
  return `${m[1]}${next}${m[3]}${text.slice(m[0].length)}`
}

/** A key of a template file's front matter, as a string; '' when it has none. */
export const frontMatterOf = (text: string | undefined, key: string): string => {
  const v = text === undefined ? undefined : parseFile(text).data[key]
  return typeof v === 'string' ? v : ''
}

// ------------------------------------------------------------------------------- the library

/** What to put in My library, by plugin id, and which plugins to take out of it. */
export interface LibraryChange {
  put: PluginPackage[]
  remove: string[]
}

const bump = (v?: string) => {
  const [a, b, c] = (v ?? '0.0.0').split('.').map((x) => Number(x) || 0)
  return `${a}.${b}.${(c ?? 0) + 1}`
}
const withVersion = (p: PluginPackage): PluginPackage => ({
  ...p,
  manifest: { ...p.manifest, version: bump(p.manifest.version) },
})

function find(library: readonly PluginPackage[], kind: Template['kind'], id: string) {
  for (const p of library.filter(isMine)) {
    const t = templatesIn(p).find((x) => x.kind === kind && x.id === id)
    if (t) return { plugin: p, template: t }
  }
  return null
}

/** `base`, else `base-2`, `base-3`… : the first not in `taken`. */
export function freeTemplateId(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`
}

/** The ids of a kind the writer's templates already use. */
export const takenTemplateIds = (library: readonly PluginPackage[], kind: Template['kind']) =>
  new Set(
    writerTemplates(library)
      .filter((t) => t.kind === kind)
      .map((t) => t.id),
  )

/**
 * A plugin's files with one template under a new id: its folder or file renamed, its name in each
 * language set by `name` (null keeps it).
 */
function retemplated(
  p: PluginPackage,
  t: TemplateInPlugin,
  id: string,
  name: ((name: string, language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') => string) | null,
): { files: Record<string, string>; root: string } {
  const dir = t.root.slice(0, t.root.length - t.root.split('/').pop()!.length)
  const root = t.kind === 'book' ? `${dir}${id}` : `${dir}${id}.md`
  const files: Record<string, string> = {}
  for (const f of t.paths) {
    const to =
      t.kind === 'book'
        ? `${root}${f.slice(t.root.length)}`
        : f === t.root
          ? root
          : fileIn(root, templateFileName(f)?.language ?? 'en')
    const text = p.files[f]!
    const head =
      t.kind === 'book'
        ? /\/template(?:\.(fr|de|es|hi|ja))?\.md$/.exec(to)
        : /(?:\.(fr|de|es|hi|ja))?\.md$/.exec(to)
    files[to] =
      name && head
        ? withFrontMatter(
            text,
            'name',
            name(frontMatterOf(text, 'name'), (head[1] as Language | undefined) ?? 'en'),
          )
        : text
  }
  return { files, root }
}

/**
 * Duplicate: a second template with a new id (`<id>-copy`, then `-copy-2`…) and the same content
 * in both languages, its name in each made by `copyName`. A book template is a plugin of its own,
 * so its copy is one too; another is a file beside it in My templates.
 */
export function duplicateWriterTemplate(
  library: readonly PluginPackage[],
  kind: Template['kind'],
  id: string,
  copyName: (name: string, language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') => string,
): (LibraryChange & { id: string }) | null {
  const at = find(library, kind, id)
  if (!at) return null
  const taken = takenTemplateIds(library, kind)
  if (kind === 'book')
    for (const p of library) taken.add(p.manifest.id.slice(MY_TEMPLATES_PREFIX.length))
  const copy = freeTemplateId(`${id}-copy`, taken)
  const { files, root } = retemplated(at.plugin, at.template, copy, copyName)
  if (kind === 'book') {
    // Everything else in its plugin goes with it: the structures it uses, templates beside it.
    const rest = Object.fromEntries(
      Object.entries(at.plugin.files).filter(([f]) => !at.template.paths.includes(f)),
    )
    const m = at.plugin.manifest
    const name = frontMatterOf(files[`${root}/template.md`], 'name') || m.name
    return {
      id: copy,
      put: [
        {
          manifest: {
            ...m,
            id: `${MY_TEMPLATES_PREFIX}${copy}`,
            name,
            ...(m.nameFr ? { nameFr: copyName(m.nameFr, 'fr') } : {}),
            version: '1.0.0',
            templates: (m.templates ?? []).map((x) =>
              x.replace(/\/+$/, '') === at.template.root ? root : x,
            ),
          },
          files: { ...rest, ...files },
        },
      ],
      remove: [],
    }
  }
  const p = at.plugin
  return {
    id: copy,
    put: [
      withVersion({
        manifest: { ...p.manifest, templates: [...(p.manifest.templates ?? []), root].sort() },
        files: { ...p.files, ...files },
      }),
    ],
    remove: [],
  }
}

/**
 * Rename: the name in `language`, the writer's, in the file read in that language (its French
 * version for French when it has one, else its only file); the other language's name stays. A book
 * template's plugin takes the name too, in that language.
 */
export function renameWriterTemplate(
  library: readonly PluginPackage[],
  kind: Template['kind'],
  id: string,
  name: string,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): LibraryChange | null {
  return editWriterTemplate(library, kind, id, language, (text) =>
    withFrontMatter(text, 'name', name),
  )
}

/**
 * A book template's shelf group (`category`, in `language`'s file, as its name is) and icon (in
 * every file, as it is the same in both languages). `undefined` leaves one as it is, `null` clears
 * it.
 */
export function setTemplateLook(
  library: readonly PluginPackage[],
  id: string,
  look: { category?: string | null; icon?: string | null },
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): LibraryChange | null {
  let change = editWriterTemplate(library, 'book', id, language, (text) =>
    look.category === undefined
      ? text
      : withFrontMatter(text, 'category', look.category?.trim() || null),
  )
  if (change && look.icon !== undefined) {
    const p = change.put[0]!
    const t = templatesIn(p).find((x) => x.kind === 'book' && x.id === id)!
    const files = { ...p.files }
    for (const f of [`${t.root}/template.md`, `${t.root}/template.fr.md`])
      if (files[f] !== undefined) files[f] = withFrontMatter(files[f]!, 'icon', look.icon || null)
    change = { ...change, put: [{ ...p, files }] }
  }
  return change
}

/** Name, description: the head of a template, in the writer's language. */
export function describeWriterTemplate(
  library: readonly PluginPackage[],
  kind: Template['kind'],
  id: string,
  about: { name?: string; description?: string; names?: string | null },
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): LibraryChange | null {
  return editWriterTemplate(library, kind, id, language, (text) => {
    let out = text
    if (about.name !== undefined) out = withFrontMatter(out, 'name', about.name.trim())
    if (about.description !== undefined)
      out = withFrontMatter(out, 'description', about.description.trim() || null)
    // How a scene template names the scenes it makes (docs/specs/2026-11-22-scene-names.md).
    if (about.names !== undefined && kind === 'scene')
      out = withFrontMatter(out, 'names', about.names?.trim() || null)
    return out
  })
}

/** One template's head file in a language changed by `edit`, its plugin's version bumped. */
function editWriterTemplate(
  library: readonly PluginPackage[],
  kind: Template['kind'],
  id: string,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  edit: (text: string) => string,
): LibraryChange | null {
  const at = find(library, kind, id)
  if (!at) return null
  const head = kind === 'book' ? `${at.template.root}/template.md` : at.template.root
  const file = at.plugin.files[fileIn(head, language)] !== undefined ? fileIn(head, language) : head
  const text = edit(at.plugin.files[file]!)
  const files = { ...at.plugin.files, [file]: text }
  let manifest: PluginManifest = at.plugin.manifest
  // A book template's plugin is named for it, in the language it was renamed in.
  if (kind === 'book') {
    const name = frontMatterOf(text, 'name')
    const description = frontMatterOf(text, 'description')
    const fr = file !== head
    manifest = {
      ...manifest,
      ...(name ? (fr ? { nameFr: name } : { name }) : {}),
      ...(description ? (fr ? { descriptionFr: description } : { description }) : {}),
    }
  }
  return { put: [withVersion({ manifest, files })], remove: [] }
}

/**
 * One of a template's own files written (Edit template, a subtemplate's Markdown): only a file
 * that is that template's, its plugin's version bumped.
 */
export function writeWriterTemplateFile(
  library: readonly PluginPackage[],
  kind: Template['kind'],
  id: string,
  path: string,
  text: string,
): LibraryChange | null {
  const at = find(library, kind, id)
  if (!at || !at.template.paths.includes(path)) return null
  return {
    put: [withVersion({ ...at.plugin, files: { ...at.plugin.files, [path]: text } })],
    remove: [],
  }
}

/**
 * Delete: a book template's plugin goes, or the template's files from My templates. Books made from
 * it keep what they were made with: a template is copied into a book, never linked.
 */
export function deleteWriterTemplate(
  library: readonly PluginPackage[],
  kind: Template['kind'],
  id: string,
): LibraryChange | null {
  const at = find(library, kind, id)
  if (!at) return null
  const p = at.plugin
  const left = (p.manifest.templates ?? []).filter(
    (x) => x.replace(/\/+$/, '') !== at.template.root,
  )
  // A book template's plugin holds it alone: what else is in it (its structures) goes with it.
  if (kind === 'book' || !left.length) return { put: [], remove: [p.manifest.id] }
  const files = Object.fromEntries(
    Object.entries(p.files).filter(([f]) => !at.template.paths.includes(f)),
  )
  return {
    put: [withVersion({ manifest: { ...p.manifest, templates: left }, files })],
    remove: [],
  }
}

// ----------------------------------------------------------------------------------- export

/** A shared template as a file: its plugin, manifest at the root. */
export function packTemplate(p: PluginPackage): Uint8Array {
  return zipTexts({ [MANIFEST]: `${JSON.stringify(p.manifest, null, 2)}\n`, ...p.files })
}

/** The file name a template is exported under. */
export const templateFileNameFor = (id: string) => `${id}${TEMPLATE_FILE_EXTENSION}`

/**
 * An item template on its own as a plugin (`my.templates.<id>`), both languages: one of My
 * templates, or one of a book's own (Settings › Book › Templates).
 */
export function itemTemplatePackage(
  t: Pick<ItemTemplate, 'kind' | 'id' | 'name' | 'description' | 'sources'>,
  author: string,
): PluginPackage {
  const path = `${LIBRARY_DIRS[t.kind]}/${t.id}.md`
  const files: Record<string, string> = {}
  if (t.sources.en !== undefined) files[path] = t.sources.en
  for (const l of OTHER_LANGUAGES)
    if (t.sources[l] !== undefined)
      files[files[path] === undefined ? path : fileIn(path, l)] = t.sources[l]
  return {
    manifest: wrapper(`${MY_TEMPLATES_PREFIX}${t.id}`, t.name, t.description, author, [path]),
    files,
  }
}

/**
 * The plugin a template of the writer's is shared as: a book template's own, with its
 * subtemplates and structures; an item template's file on its own.
 */
export function writerTemplatePackage(
  library: readonly PluginPackage[],
  kind: Template['kind'],
  id: string,
): PluginPackage | null {
  const at = find(library, kind, id)
  if (!at) return null
  if (kind === 'book') return at.plugin
  const files = Object.fromEntries(at.template.paths.map((f) => [f, at.plugin.files[f]!]))
  const head = files[at.template.root]!
  return {
    manifest: wrapper(
      `${MY_TEMPLATES_PREFIX}${id}`,
      frontMatterOf(head, 'name') || id,
      frontMatterOf(head, 'description'),
      at.plugin.manifest.author,
      [at.template.root],
    ),
    files,
  }
}

function wrapper(
  id: string,
  name: string,
  description: string,
  author: string,
  templates: string[],
): PluginManifest {
  return {
    id,
    name,
    version: '1.0.0',
    description: description || name,
    author: author || 'Me',
    repository: 'https://meetshiro.com',
    permissions: [],
    templates,
    contributes: {},
  }
}

// ------------------------------------------------------------------------------- share link

/**
 * The plugin a template of the writer's is shared by link as (docs/templates/README.md,
 * “Sharing by link”): the one it is exported as, an item template's under
 * `my.templates.<kind>.<id>`, so that a book template and a scene template of one id are two links.
 */
export function templateSharePackage(
  library: readonly PluginPackage[],
  kind: Template['kind'],
  id: string,
): PluginPackage | null {
  const pkg = writerTemplatePackage(library, kind, id)
  if (!pkg || kind === 'book') return pkg
  return { ...pkg, manifest: { ...pkg.manifest, id: `${MY_TEMPLATES_PREFIX}${kind}.${id}` } }
}

/**
 * A shared template one version on, as Update shared template publishes it (4.6), so a library
 * that took the link finds it newer (4.9): past its plugin's version, its book templates' own
 * (`version` in `template.md`, which wins over the plugin's) and `after`, the version last shared.
 * The plugin's version takes it, and so does each `template.md` that sets one.
 */
export function nextSharedVersion(p: PluginPackage, after: string | null): PluginPackage {
  const heads = templatesIn(p)
    .filter((t) => t.kind === 'book')
    .flatMap((t) => [`${t.root}/template.md`, `${t.root}/template.fr.md`])
    .filter((f) => p.files[f] !== undefined && parseFile(p.files[f]!).data.version !== undefined)
  const now = [
    p.manifest.version,
    ...(after ? [after] : []),
    ...heads.map((f) => String(parseFile(p.files[f]!).data.version)),
  ].reduce((a, b) => (compareVersions(a, b) >= 0 ? a : b))
  const version = bump(now)
  const files = { ...p.files }
  for (const f of heads) files[f] = withFrontMatter(files[f]!, 'version', version)
  return { manifest: { ...p.manifest, version }, files }
}

// ----------------------------------------------------------------------------------- import

/** Why a shared template was refused, each with what the writer can be told. */
export type TemplateShareProblem =
  /**
   * Its zip, or another app's file it is (docs/templates/README.md, “Templates from other apps”).
   */
  | AppTemplateRefusal
  /** Nothing in it is a template: no manifest, no `template.md`, no template file. */
  | { code: 'no-template' }
  /** Its `shiro-plugin.json` is not a manifest. */
  | { code: 'manifest'; detail: string }
  /** It brings more than templates and structures: code, panels, actions. */
  | { code: 'more-than-templates'; layers: string[] }
  /** The gallery's checks: a template's problems, a file its manifest names that is missing. */
  | { code: 'check'; file?: string; detail: string }

/** What to import: a `.shirotemplate`, a bare template file, or a folder's files by path. */
export type TemplateShareSource =
  { zip: Uint8Array } | { file: string; text: string } | { files: Record<string, string> }

export type TemplateShare =
  | {
      ok: true
      pkg: PluginPackage
      templates: TemplateInPlugin[]
      /** Another app's template: what came across and what did not, for the import report. */
      report?: AppTemplateReport
    }
  | { ok: false; problems: TemplateShareProblem[] }

/**
 * Reads a shared template as untrusted: no path may leave its folder, it is as small as the
 * gallery's checks want a plugin, nothing in it runs, and it passes the gallery's checks, every
 * template's parser problems among them. A bare template file, or a book template's folder with no
 * manifest, is read as a plugin with that one template.
 */
export function readTemplateShare(source: TemplateShareSource, author: string): TemplateShare {
  let files: Record<string, string>
  if ('zip' in source) {
    // A file that is not text refuses it: a template carries text alone (docs/templates/README.md,
    // “Sharing by file”).
    const r = unzipTexts(source.zip, {
      maxBytes: MAX_PACKAGE_BYTES,
      maxFiles: MAX_TEMPLATE_FILES,
      text: READ,
      refuseOthers: true,
    })
    if ('refused' in r) return { ok: false, problems: [r.refused] }
    files = r.files
  } else if ('files' in source) {
    // A folder is held to what a zip is: its paths, its files' kind, their number, their bytes.
    const paths = Object.keys(source.files).filter((f) => !SKIPPED_FILE.test(f))
    const outside = paths.find((f) => !safeZipPath(f))
    if (outside) return { ok: false, problems: [{ code: 'outside', file: outside }] }
    const other = paths.find((f) => !READ.test(f))
    if (other) return { ok: false, problems: [{ code: 'not-text', file: other }] }
    if (paths.length > MAX_TEMPLATE_FILES)
      return { ok: false, problems: [{ code: 'too-many', max: MAX_TEMPLATE_FILES }] }
    files = Object.fromEntries(paths.map((f) => [f, source.files[f]!]))
    const bytes = Object.values(files).reduce((n, s) => n + byteLength(s), 0)
    if (bytes > MAX_PACKAGE_BYTES)
      return { ok: false, problems: [{ code: 'too-large', max: MAX_PACKAGE_BYTES }] }
  } else {
    if (byteLength(source.text) > MAX_PACKAGE_BYTES)
      return { ok: false, problems: [{ code: 'too-large', max: MAX_PACKAGE_BYTES }] }
    files = { [source.file.split(/[\\/]/).pop() ?? source.file]: source.text }
  }
  const { files: inside, folder } = unwrapped(files)
  const pkg = packageOf(inside, folder, author)
  if ('problems' in pkg) return { ok: false, problems: pkg.problems }
  return checkedShare(pkg)
}

/**
 * The checks a template shared by link passes, in the app before it is sent and again on Shiro
 * Cloud, which never trusts the app's (docs/templates/README.md, “Sharing by link”): every path
 * inside its folder, text files only, no more files and bytes than a `.shirotemplate` may hold,
 * then those of an import (templates and structures only, and the gallery's checks).
 */
export function checkTemplateShare(pkg: PluginPackage): TemplateShare {
  const paths = Object.keys(pkg.files)
  const outside = paths.find((f) => !safeZipPath(f))
  if (outside) return { ok: false, problems: [{ code: 'outside', file: outside }] }
  const binary = paths.find((f) => !TEXT.test(f))
  if (binary) return { ok: false, problems: [{ code: 'not-text', file: binary }] }
  if (paths.length > MAX_TEMPLATE_FILES)
    return { ok: false, problems: [{ code: 'too-many', max: MAX_TEMPLATE_FILES }] }
  const enc = new TextEncoder()
  const bytes = [JSON.stringify(pkg.manifest), ...Object.values(pkg.files)].reduce(
    (n, x) => n + enc.encode(x).length,
    0,
  )
  if (bytes > MAX_PACKAGE_BYTES)
    return { ok: false, problems: [{ code: 'too-large', max: MAX_PACKAGE_BYTES }] }
  return checkedShare(pkg)
}

/** A shared template's package as the gallery checks it: templates and structures only, no problem. */
function checkedShare(pkg: PluginPackage): TemplateShare {
  const problems: TemplateShareProblem[] = []
  const layers = pluginLayers(pkg.manifest).filter((l) => l !== 'templates' && l !== 'structures')
  const c = pkg.manifest.contributes
  const more = Object.entries(c).flatMap(([k, v]) =>
    Array.isArray(v) && v.length && !layers.includes(k as never) ? [k] : [],
  )
  if (layers.length || more.length)
    problems.push({ code: 'more-than-templates', layers: [...new Set([...layers, ...more])] })
  for (const p of checkPluginCode(pkg))
    if (p.level === 'error')
      problems.push({
        code: 'check',
        ...(p.file ? { file: p.file } : {}),
        detail: p.detail ?? p.code,
      })
  if (problems.length) return { ok: false, problems }
  const templates = templatesIn(pkg)
  if (!templates.length) return { ok: false, problems: [{ code: 'no-template' }] }
  return { ok: true, pkg, templates }
}

/**
 * Import template… on a file the writer picked: a `.shirotemplate`, a template's Markdown, or a
 * template of another app's, found by its extension and its content (docs/templates/README.md,
 * “Templates from other apps”): a Scrivener `.scrivtemplate`, a Novelcrafter export or a codex
 * spreadsheet. Another app's becomes the writer's own (a book template, or entry templates) and
 * passes the same checks as a shared one, read as untrusted within the same limits; with what came
 * across and what did not, for the report.
 */
export async function readTemplateFile(
  file: string,
  data: Uint8Array,
  author: string,
): Promise<TemplateShare> {
  const app = await readAppTemplate(file, data, {
    maxBytes: MAX_PACKAGE_BYTES,
    maxFiles: MAX_TEMPLATE_FILES,
  })
  if (!app) {
    if (data[0] === 0x50 && data[1] === 0x4b) return readTemplateShare({ zip: data }, author)
    let text: string
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(data)
    } catch {
      return { ok: false, problems: [{ code: 'not-text', file }] }
    }
    return readTemplateShare({ file, text }, author)
  }
  if (!app.ok) return { ok: false, problems: [app.refused] }
  const head = app.id ? app.files['template.md'] : undefined
  const pkg: PluginPackage = app.id
    ? {
        manifest: wrapper(
          `${MY_TEMPLATES_PREFIX}${app.id}`,
          app.name,
          frontMatterOf(head, 'description'),
          author,
          [app.id],
        ),
        files: Object.fromEntries(Object.entries(app.files).map(([p, t]) => [`${app.id}/${p}`, t])),
      }
    : {
        manifest: wrapper(
          MY_TEMPLATES,
          app.name,
          '',
          author,
          Object.keys(app.files).filter((f) => !f.endsWith('.fr.md')),
        ),
        files: app.files,
      }
  const r = checkedShare(pkg)
  return r.ok ? { ...r, report: app.report } : r
}

/** A zip or a picked folder holds its files in one folder: its files, and that folder's name. */
function unwrapped(files: Record<string, string>): {
  files: Record<string, string>
  folder: string | null
} {
  const paths = Object.keys(files)
  const first = paths[0]?.split('/')[0]
  if (
    !first ||
    files[MANIFEST] !== undefined ||
    files['template.md'] !== undefined ||
    !paths.every((p) => p.startsWith(`${first}/`))
  )
    return { files, folder: null }
  return {
    files: Object.fromEntries(
      Object.entries(files).map(([p, t]) => [p.slice(first.length + 1), t]),
    ),
    folder: first,
  }
}

/** The files as a package: its manifest, or a bare template wrapped as a plugin. */
function packageOf(
  files: Record<string, string>,
  folder: string | null,
  author: string,
): PluginPackage | { problems: TemplateShareProblem[] } {
  if (files[MANIFEST] !== undefined) {
    let json: unknown
    try {
      json = JSON.parse(files[MANIFEST]!)
    } catch {
      return { problems: [{ code: 'manifest', detail: 'shiro-plugin.json is not valid JSON' }] }
    }
    const m = parseManifest(json)
    if (!m.ok) return { problems: m.errors.map((detail) => ({ code: 'manifest', detail })) }
    const rest = Object.fromEntries(Object.entries(files).filter(([f]) => f !== MANIFEST))
    return withLocales({ manifest: m.manifest, files: rest })
  }
  // A book template's folder: `template.md` and what is beside it, its id the folder's name.
  if (files['template.md'] !== undefined) {
    const id = folder ?? 'template'
    const head = files['template.md']!
    return {
      manifest: wrapper(
        `${MY_TEMPLATES_PREFIX}${id}`,
        frontMatterOf(head, 'name') || id,
        frontMatterOf(head, 'description'),
        author,
        [id],
      ),
      files: Object.fromEntries(Object.entries(files).map(([p, t]) => [`${id}/${p}`, t])),
    }
  }
  // One template file, with its French version.
  const en = Object.keys(files).filter((f) => templateFileName(f)?.language === 'en')
  const others = Object.keys(files).filter((f) => {
    const l = templateFileName(f)?.language
    return !!l && l !== 'en'
  })
  const main = en.length === 1 ? en[0]! : !en.length && others.length === 1 ? others[0]! : null
  if (!main) return { problems: [{ code: 'no-template' }] }
  const id = templateFileName(main)!.id
  const kind = parseFile(files[main]!).data.template
  const dir =
    kind === 'chapter' || kind === 'scene' || kind === 'entry' || kind === 'note'
      ? LIBRARY_DIRS[kind]
      : 'templates'
  const path = `${dir}/${id}.md`
  const out: Record<string, string> = { [path]: files[main]! }
  for (const f of others) {
    const n = templateFileName(f)!
    if (f !== main && n.id === id) out[fileIn(path, n.language)] = files[f]!
  }
  return {
    manifest: wrapper(
      `${MY_TEMPLATES_PREFIX}${id}`,
      frontMatterOf(files[main], 'name') || id,
      frontMatterOf(files[main], 'description'),
      author,
      [path],
    ),
    files: out,
  }
}

/** A template of an import that is already in My library, by kind and id. */
export interface TemplateClash {
  kind: Template['kind']
  id: string
  name: string
}

/**
 * Where an imported template goes in My library. A plugin with a book template becomes the
 * writer's own plugin of it (`my.templates.<id>`), with what is beside it; item templates alone
 * join My templates. A template whose kind and id the library has is a clash: with no `keep`, the
 * clashes come back to ask the writer, and nothing is put. `replace` puts the new one in its place;
 * `both` keeps the one there and gives the new one a new id (and `copyName`'s name).
 */
export function planTemplateImport(
  library: readonly PluginPackage[],
  pkg: PluginPackage,
  o: {
    keep?: 'replace' | 'both'
    copyName?: (name: string, language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') => string
    author: string
  },
):
  | { clashes: TemplateClash[] }
  | (LibraryChange & { ids: { kind: Template['kind']; id: string }[] }) {
  const incoming = templatesIn(pkg)
  const books = incoming.filter((t) => t.kind === 'book')
  const mine = writerTemplates(library)
  const has = (kind: Template['kind'], id: string) =>
    mine.some((x) => x.kind === kind && x.id === id) ||
    (kind === 'book' && library.some((p) => p.manifest.id === `${MY_TEMPLATES_PREFIX}${id}`))
  const checked = books.length ? books : incoming
  const clashes = checked
    .filter((t) => has(t.kind, t.id))
    .map((t) => ({ kind: t.kind, id: t.id, name: t.name }))
  if (clashes.length && !o.keep) return { clashes }
  const both = o.keep === 'both'
  const named = both ? (o.copyName ?? null) : null

  if (books.length) {
    // Each book template that clashes takes a new id when both are kept.
    let current = pkg
    const taken = takenTemplateIds(library, 'book')
    for (const p of library) taken.add(p.manifest.id.slice(MY_TEMPLATES_PREFIX.length))
    const ids: { kind: Template['kind']; id: string }[] = []
    for (const t of books) {
      if (!both || !has('book', t.id)) {
        ids.push({ kind: 'book', id: t.id })
        continue
      }
      const id = freeTemplateId(`${t.id}-2`, taken)
      taken.add(id)
      const { files, root } = retemplated(current, t, id, named)
      const rest = Object.fromEntries(
        Object.entries(current.files).filter(([f]) => !t.paths.includes(f)),
      )
      current = {
        manifest: {
          ...current.manifest,
          templates: (current.manifest.templates ?? []).map((x) =>
            x.replace(/\/+$/, '') === t.root ? root : x,
          ),
        },
        files: { ...rest, ...files },
      }
      ids.push({ kind: 'book', id })
    }
    const id = `${MY_TEMPLATES_PREFIX}${ids[0]!.id}`
    const prev = library.find((p) => p.manifest.id === id)
    // Replacing: the writer's other plugins that held a template of the same id give it up.
    const remove =
      o.keep === 'replace'
        ? clashes.flatMap((c) => {
            const at = find(library, c.kind, c.id)
            return at && at.plugin.manifest.id !== id ? [at.plugin.manifest.id] : []
          })
        : []
    return {
      put: [
        {
          manifest: {
            ...current.manifest,
            id,
            version: prev ? bump(prev.manifest.version) : '1.0.0',
          },
          files: current.files,
        },
      ],
      remove,
      ids,
    }
  }

  // Item templates join My templates, each in its kind's folder.
  const prev = library.find((p) => p.manifest.id === MY_TEMPLATES)
  const files = { ...(prev?.files ?? {}) }
  const ids: { kind: Template['kind']; id: string }[] = []
  for (const t of incoming) {
    if (t.kind === 'book') continue
    const clash = has(t.kind, t.id)
    const id = both && clash ? freeTemplateId(`${t.id}-2`, takenTemplateIds(library, t.kind)) : t.id
    const path = `${LIBRARY_DIRS[t.kind]}/${id}.md`
    if (o.keep === 'replace' && clash) {
      const at = find(library, t.kind, t.id)
      for (const f of at?.plugin.manifest.id === MY_TEMPLATES ? at.template.paths : [])
        delete files[f]
    }
    for (const f of t.paths) {
      const lang = (/\.(fr|de|es|hi|ja)\.md$/.exec(f)?.[1] as Language | undefined) ?? 'en'
      const text = pkg.files[f]!
      files[fileIn(path, lang)] =
        named && id !== t.id
          ? withFrontMatter(text, 'name', named(frontMatterOf(text, 'name'), lang))
          : text
    }
    ids.push({ kind: t.kind, id })
  }
  return { put: [myTemplates(files, prev, o.author)], remove: [], ids }
}

/**
 * "My templates", the plugin of the writer's chapter, scene, entry and note templates, holding
 * `files`: every template file in them is listed, its version one past `prev`'s.
 */
export function myTemplates(
  files: Record<string, string>,
  prev: PluginPackage | undefined,
  author: string,
): PluginPackage {
  const templates = Object.keys(files)
    .filter((f) => f.endsWith('.md') && !f.endsWith('.fr.md'))
    .sort()
  return {
    manifest: {
      id: MY_TEMPLATES,
      name: 'My templates',
      nameFr: 'Mes modèles',
      version: bump(prev?.manifest.version),
      description: 'The writer’s own scene, entry and note templates.',
      descriptionFr: 'Les modèles de scène, de fiche et de note de l’auteur.',
      author,
      repository: 'https://meetshiro.com',
      permissions: [],
      templates,
      contributes: {},
    },
    files,
  }
}
