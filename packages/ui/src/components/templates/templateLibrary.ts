import { langOf } from '@shiro/core'
import {
  readPluginTemplates,
  type AppTemplateReport,
  type AvailableTemplate,
  type ItemTemplate,
  type Template,
  type TemplateSharePreview,
} from '@shiro/core'
import {
  deleteWriterTemplate,
  describeWriterTemplate,
  duplicateWriterTemplate,
  itemTemplatePackage,
  MY_TEMPLATES_PREFIX,
  packTemplate,
  parseManifest,
  planTemplateImport,
  readTemplateFile,
  readTemplateShare,
  renameWriterTemplate,
  setTemplateLook,
  templateFileNameFor,
  templatesIn,
  writeWriterTemplateFile,
  writerTemplatePackage,
  type PluginPackage,
  type TemplateClash,
  type TemplateShare,
  type TemplateShareProblem,
  type TemplateShareSource,
} from '@shiro/sdk'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { wordsInEvery } from '../../i18n/messages'
import { useBackend } from '../../backend/types'
import { download } from '../../compile'
import { usePluginsStore } from '../../stores/plugins'
import { useUiStore } from '../../stores/ui'

/**
 * The writer's own templates in My library (docs/templates/README.md, “The library” and
 * “Sharing by file”): what the shelf's Your templates, My library and Settings › Book › Templates
 * do with them, in one place, on top of the SDK's library functions. A template is copied into the
 * book it makes, so nothing done here changes a book already made from it.
 */

/** What a row menu offers on a template (TemplateRowMenu). */
export type TemplateAction =
  'default' | 'edit' | 'duplicate' | 'rename' | 'export' | 'reveal' | 'delete' | 'remove'

/** The actions on a template of the writer's in My library, by kind. */
export const libraryActions = (kind: Template['kind']): TemplateAction[] =>
  kind === 'book'
    ? ['default', 'edit', 'duplicate', 'rename', 'export', 'delete']
    : ['edit', 'duplicate', 'rename', 'export', 'delete']

/**
 * The shelf's groups of the writer's own book templates (`category`): those with none first, as
 * Your templates, then each group by name.
 */
export function categoryGroups<T extends { category?: string | null }>(
  items: readonly T[],
): { category: string | null; items: T[] }[] {
  const named = [...new Set(items.flatMap((x) => (x.category ? [x.category] : [])))].sort((a, b) =>
    a.localeCompare(b),
  )
  return [
    { category: null, items: items.filter((x) => !x.category) },
    ...named.map((category) => ({ category, items: items.filter((x) => x.category === category) })),
  ].filter((g) => g.items.length)
}

/**
 * The template Blank book starts from: the writer's own book template of the default's id, among
 * those New project offers; null when none is set, or it was deleted or turned off.
 */
export function blankBookTemplate<T extends { kind: string; id: string; plugin?: { id: string } }>(
  offered: readonly T[],
  id: string | null,
): T | null {
  if (!id) return null
  return (
    offered.find(
      (x) => x.kind === 'book' && x.id === id && !!x.plugin?.id.startsWith(MY_TEMPLATES_PREFIX),
    ) ?? null
  )
}

/** vue-i18n's `t`, as the report's lines use it: a key, its values, and a count to choose a plural. */
type Translate = (key: string, values: Record<string, unknown>, plural?: number) => string

/**
 * The import report of another app's template (docs/templates/README.md,
 * “Templates from other apps”), in the interface's words: what came across, by kind, and each thing
 * that did not, or came differently, with why.
 */
export function appReportLines(
  r: AppTemplateReport,
  t: Translate,
): { came: string[]; left: string[] } {
  const k = 'templates.library.appReport'
  const came = Object.entries(r.counts).flatMap(([key, n]) =>
    n ? [t(`${k}.counts.${key}`, { n }, n)] : [],
  )
  const left = r.notes.map((x) =>
    'count' in x
      ? t(`${k}.notes.${x.code}`, { n: x.count }, x.count)
      : t(`${k}.notes.${x.code}`, 'item' in x ? { item: x.item } : {}),
  )
  return { came, left }
}

/** How an import ended: in, refused with its reasons, or waiting for the writer on clashes. */
export type ImportResult =
  | { done: true; names: string[]; report?: AppTemplateReport }
  | { done: false; problems: TemplateShareProblem[] }
  | {
      done: false
      clashes: TemplateClash[]
      resolve: (keep: 'replace' | 'both') => Promise<string[]>
      report?: AppTemplateReport
    }

export function useTemplateLibrary() {
  const plugins = usePluginsStore()
  const ui = useUiStore()
  const backend = useBackend()
  const { t, locale } = useI18n()
  const lang = computed<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>(() => langOf(locale.value))
  const lib = () => plugins.myTemplatePlugins
  /** A copy's name in each language the template has: every language is loaded first. */
  const copyNames = async () => {
    const inEvery = await wordsInEvery(t)
    return (name: string, language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') =>
      inEvery(language, 'templates.library.copyName', { name })
  }

  /** Every template of the writer's the app offers, in the interface's language. */
  const mine = computed<AvailableTemplate[]>(() =>
    lib().flatMap(
      (p) =>
        readPluginTemplates(
          p.files,
          p.manifest.templates ?? [],
          { id: p.manifest.id, name: p.manifest.name },
          lang.value,
        ).templates,
    ),
  )
  /** The shelf groups the writer has given their book templates, by name. */
  const categories = computed(() =>
    [
      ...new Set(mine.value.flatMap((x) => (x.kind === 'book' && x.category ? [x.category] : []))),
    ].sort((a, b) => a.localeCompare(b)),
  )

  async function duplicate(kind: Template['kind'], id: string): Promise<string | null> {
    const c = duplicateWriterTemplate(lib(), kind, id, await copyNames())
    if (!c) return null
    await plugins.changeTemplates(c)
    return c.id
  }
  async function rename(kind: Template['kind'], id: string, name: string) {
    const c = renameWriterTemplate(lib(), kind, id, name.trim(), lang.value)
    if (c) await plugins.changeTemplates(c)
  }
  /** Edit template: its name and description, and a book template's shelf group and icon. */
  async function edit(
    kind: Template['kind'],
    id: string,
    o: {
      name: string
      description: string
      category?: string
      icon?: string | null
      /** A scene template's way of naming its scenes; null for none. */
      names?: string | null
    },
  ) {
    let c = describeWriterTemplate(lib(), kind, id, o, lang.value)
    if (c) await plugins.changeTemplates(c)
    if (kind !== 'book') return
    c = setTemplateLook(
      lib(),
      id,
      { category: o.category ?? null, icon: o.icon ?? null },
      lang.value,
    )
    if (c) await plugins.changeTemplates(c)
  }
  /**
   * The Markdown files Edit template opens, in the interface's language when they have it: an
   * item template's own file, a book template's subtemplates.
   */
  function filesOf(
    kind: Template['kind'],
    id: string,
  ): {
    path: string
    id: string
    text: string
    language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  }[] {
    for (const p of lib()) {
      const x = templatesIn(p).find((y) => y.kind === kind && y.id === id)
      if (!x) continue
      const own = x.paths.filter((f) =>
        kind === 'book' ? /\/(chapters|scenes|entries|notes)\/[^/]+\.md$/.test(f) : true,
      )
      const en = own.filter((f) => !/\.(fr|de|es|hi|ja)\.md$/.test(f))
      return en.map((f) => {
        const tr = f.replace(/\.md$/, `.${lang.value}.md`)
        const path = lang.value !== 'en' && own.includes(tr) ? tr : f
        return {
          path,
          id: f.split('/').pop()!.replace(/\.md$/, ''),
          text: p.files[path]!,
          language: path === f ? 'en' : lang.value,
        }
      })
    }
    return []
  }
  async function writeFile(kind: Template['kind'], id: string, path: string, text: string) {
    const c = writeWriterTemplateFile(lib(), kind, id, path, text)
    if (c) await plugins.changeTemplates(c)
  }
  async function remove(kind: Template['kind'], id: string) {
    const c = deleteWriterTemplate(lib(), kind, id)
    if (!c) return
    await plugins.changeTemplates(c)
    if (kind === 'book' && ui.defaultTemplate === id) ui.defaultTemplate = null
  }
  function setDefault(id: string | null) {
    ui.defaultTemplate = id
  }

  /** Saves a `.shirotemplate`: where the writer chooses on desktop, a download in a browser. */
  async function save(id: string, pkg: PluginPackage) {
    const data = packTemplate(pkg)
    const name = templateFileNameFor(id)
    if (backend.saveFile) return backend.saveFile(name, data)
    download(name, data, 'application/zip')
    return name
  }
  /** Export template…, of one of the writer's. */
  async function exportMine(kind: Template['kind'], id: string) {
    const pkg = writerTemplatePackage(lib(), kind, id)
    return pkg ? save(id, pkg) : null
  }
  /** Export template…, of one of a book's own (Settings › Book › Templates). */
  async function exportItem(x: ItemTemplate) {
    return save(x.id, itemTemplatePackage(x, plugins.author()))
  }

  /**
   * Import template…: read and checked first, refused with its reasons; then in My library, or,
   * when one of its ids is the writer's already, waiting for Replace or Keep both. A file the
   * writer picked is read by its content, another app's template among them (4.7), whose report
   * comes back with it.
   */
  async function importFrom(
    source: TemplateShareSource | { file: string; data: Uint8Array },
    /** A share link's listing: a book template taken whole follows it (`takeShared`). */
    follow?: { listing: { id: string; version: number; hash: string } },
  ): Promise<ImportResult> {
    const share: TemplateShare =
      'data' in source
        ? await readTemplateFile(source.file, source.data, plugins.author())
        : readTemplateShare(source, plugins.author())
    if (!share.ok) return { done: false, problems: share.problems }
    const report = share.report ? { report: share.report } : {}
    const names = share.templates.map((x) => x.name || x.id)
    const copyName = await copyNames()
    const go = async (keep?: 'replace' | 'both') => {
      const plan = planTemplateImport(lib(), share.pkg, {
        author: plugins.author(),
        copyName,
        ...(keep ? { keep } : {}),
      })
      if ('clashes' in plan) return plan.clashes
      // Taken from a link under its own id (not kept as a copy), a book template keeps the
      // link's version, so the sharer's next one is newer (4.9), and follows the link.
      const followed = follow && plan.put.find((p) => p.manifest.id === share.pkg.manifest.id)
      const put = plan.put.map((p) =>
        p === followed
          ? { ...p, manifest: { ...p.manifest, version: share.pkg.manifest.version } }
          : p,
      )
      await plugins.changeTemplates({ ...plan, put })
      if (followed) await plugins.follow(followed.manifest.id, follow.listing)
      return null
    }
    const clashes = await go()
    if (clashes)
      return {
        done: false,
        clashes,
        resolve: async (keep) => {
          await go(keep)
          return names
        },
        ...report,
      }
    return { done: true, names, ...report }
  }

  /**
   * Takes a template from a share link into My library (docs/templates/README.md,
   * “Sharing by link”): the same as an import, the same checks, Replace or Keep both on an id the
   * writer has.
   */
  function takeShared(p: TemplateSharePreview): Promise<ImportResult> {
    const files = { 'shiro-plugin.json': JSON.stringify(p.manifest), ...p.files }
    const { id, version, hash } = p.listing
    return importFrom({ files }, { listing: { id, version, hash } })
  }
  /** A shared template as a `.shirotemplate`, for a writer who takes it without an account. */
  function saveShared(p: TemplateSharePreview) {
    const m = parseManifest(p.manifest)
    if (!m.ok) return Promise.resolve(null)
    const id = m.manifest.id.startsWith(MY_TEMPLATES_PREFIX)
      ? m.manifest.id.slice(MY_TEMPLATES_PREFIX.length)
      : m.manifest.id
    return save(id, { manifest: m.manifest, files: p.files })
  }

  /** Why an import was refused, in the interface's words. */
  function problemLine(p: TemplateShareProblem): string {
    const k = 'templates.library.problems'
    switch (p.code) {
      case 'too-large':
        return t(`${k}.too-large`, { mb: Math.round(p.max / 1_000_000) })
      case 'too-many':
        return t(`${k}.too-many`, { n: p.max })
      case 'outside':
      case 'not-text':
      case 'xml-entity':
      case 'unreadable':
        return t(`${k}.${p.code}`, { file: p.file })
      case 'manifest':
        return t(`${k}.manifest`, { detail: p.detail })
      case 'more-than-templates':
        return t(`${k}.more-than-templates`, { layers: p.layers.join(', ') })
      case 'check':
        return p.file ? `${p.file}: ${p.detail}` : p.detail
      default:
        return t(`${k}.${p.code}`)
    }
  }

  return {
    mine,
    categories,
    duplicate,
    rename,
    edit,
    remove,
    filesOf,
    writeFile,
    setDefault,
    exportMine,
    exportItem,
    importFrom,
    takeShared,
    saveShared,
    problemLine,
    reportLines: (r: AppTemplateReport) =>
      appReportLines(r, (key, values, n) => (n === undefined ? t(key, values) : t(key, values, n))),
  }
}
