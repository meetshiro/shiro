// Templates from other apps (docs/templates/README.md, “Templates from other apps”): a file Import
// template… is given that is another app's, found by its extension and its content, read as
// untrusted into Shiro's own template files with a report of what came across. They then go through
// the same door as a .shirotemplate (the SDK's `readTemplateFile`): the same checks, My library,
// Replace or Keep both.
//
// - Scrivener, `.scrivtemplate`: a project template is the project zipped (`<name>.scriv/` with its
//   `.scrivx`), as Scrivener for macOS saves one; Scrivener for Windows is said to keep it in a
//   property list with the zip inside, which is read the same way when it is an XML one. Neither
//   was seen as a real file: both are read from what the `.scriv` importer knows of a project.
// - Novelcrafter, a zip of its export with a `codex/` folder, and a codex spreadsheet (`.csv`), as
//   Sudowrite's Story Bible can be kept (codex.ts).
import { unzipSync } from 'fflate'
import { addKeywords } from '../fields'
import { addLabels, nearestLabelColor } from '../meta'
import { MemoryFs } from '../vault/fs'
import { bookTemplateFiles, templateId } from '../templates/apply'
import { parseBookTemplate, type FolderPlan } from '../templates/parse'
import { csvTemplates, isCodexCsv, novelcrafterTemplates, codexRows } from './codex'
import { isCodexFile } from './novelcrafter'
import { applyImport, plainTitle, type ImportNode, type ImportSource } from './plan'
import { planScrivener } from './scrivener'
import type { AppTemplateFiles, AppTemplateNote } from './templatefiles'
import { unzipChecked, type UnzipRefusal } from './zip'

/** Why another app's file was not read. */
export type AppTemplateRefusal =
  | UnzipRefusal
  /** An XML file that declares entities, which could read this computer's files or grow without end. */
  | { code: 'xml-entity'; file: string }
  /** A file of that app that Shiro cannot read: a binary property list, no project, no codex. */
  | { code: 'unreadable'; file: string }

export type AppTemplateRead =
  ({ ok: true } & AppTemplateFiles) | { ok: false; refused: AppTemplateRefusal }

/** The most what is read may weigh, and the most files a zip may hold, as a shared template's. */
export interface AppTemplateLimits {
  maxBytes: number
  maxFiles: number
}

/**
 * The most a `.scrivtemplate` that is XML may weigh: its project is inside, Base64 or hex, and is
 * decoded whole, so it is read up to this, more than a template's own limit.
 */
export const MAX_WRAPPED_BYTES = 25_000_000

const isZip = (d: Uint8Array) => d[0] === 0x50 && d[1] === 0x4b
const extOf = (name: string) => /\.[^./\\]+$/.exec(name)?.[0].toLowerCase() ?? ''
const refused = (r: AppTemplateRefusal): AppTemplateRead => ({ ok: false, refused: r })

/** The names in a zip, nothing unzipped; null when it is no zip. */
function zipNames(data: Uint8Array): string[] | null {
  const names: string[] = []
  try {
    unzipSync(data, {
      filter: (f) => {
        names.push(f.name)
        return false
      },
    })
  } catch {
    return null
  }
  return names
}

/**
 * Another app's template file as Shiro's template files, or why it was refused; null when the
 * file is not another app's (a .shirotemplate, a template's Markdown), for the caller to read.
 */
export async function readAppTemplate(
  file: string,
  data: Uint8Array,
  limits: AppTemplateLimits,
): Promise<AppTemplateRead | null> {
  const name = file.split(/[\\/]/).pop() ?? file
  const ext = extOf(name)
  const title = plainTitle(name.replace(/\.(scrivtemplate|csv)$/i, ''))
  if (ext === '.scrivtemplate') {
    if (isZip(data)) return scrivenerZip(name, title, data, limits)
    // The project inside is Base64 or hex, decoded whole: the file is held to MAX_WRAPPED_BYTES.
    if (data.length > MAX_WRAPPED_BYTES)
      return refused({ code: 'too-large', max: MAX_WRAPPED_BYTES })
    return scrivenerPlist(name, title, data, limits)
  }
  if (ext === '.csv') {
    if (data.length > limits.maxBytes) return refused({ code: 'too-large', max: limits.maxBytes })
    const rows = codexRows(new TextDecoder().decode(data))
    if (!rows || !isCodexCsv(rows)) return refused({ code: 'unreadable', file: name })
    return { ok: true, ...csvTemplates(name, rows) }
  }
  if (!isZip(data)) return null
  const names = zipNames(data)
  if (!names) return null
  // Shiro's own: a plugin, or a book template's folder.
  if (names.some((n) => /(^|\/)(shiro-plugin\.json|template\.md)$/.test(n))) return null
  if (names.some((n) => /\.scrivx$/i.test(n))) return scrivenerZip(name, title, data, limits)
  if (names.some(isCodexFile)) {
    const r = unzipChecked(data, { ...limits, wanted: /\.(md|markdown)$/i })
    if ('refused' in r) return refused(r.refused)
    return { ok: true, ...(await novelcrafterTemplates(sourceOf(name, r.files))) }
  }
  return null
}

const sourceOf = (name: string, files: Record<string, Uint8Array>): ImportSource => ({
  name,
  files: Object.keys(files),
  read: async (p) => files[p] ?? new Uint8Array(),
})

/** The XML files of a project, which are read as XML. */
const XML = /\.(scrivx|xml|plist|comments|scrformat)$/i
const declaresEntities = (bytes: Uint8Array) => /<!ENTITY/i.test(new TextDecoder().decode(bytes))

/** A property list's string for a key, as a template's name and description are kept. */
function plistString(xml: string, key: RegExp): string {
  for (const m of xml.matchAll(/<key>([^<]*)<\/key>\s*<string>([^<]*)<\/string>/g))
    if (key.test(m[1]!.trim()))
      return m[2]!
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&')
        .trim()
  return ''
}

/** XML text unescaped, as a template's title and description are kept. */
const unescaped = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim()

/**
 * A `.scrivtemplate` as Scrivener saves one (File › Save As Template): an XML
 * `<ScrivenerTemplate>` with `<Title>`, `<Description>` and the zipped project in
 * `<ProjectZipData>`, Base64 (`Type="Base64"`, Scrivener 3) or hex (Scrivener 2), read on three real
 * files (docs/templates/README.md, “Templates from other apps”). Null when the file is not one.
 */
function scrivenerTemplateXml(
  name: string,
  title: string,
  xml: string,
  limits: AppTemplateLimits,
): Promise<AppTemplateRead> | AppTemplateRead | null {
  if (!/<ScrivenerTemplate\b/.test(xml)) return null
  const m = /<ProjectZipData([^>]*)>([\s\S]*?)<\/ProjectZipData>/.exec(xml)
  if (!m) return refused({ code: 'unreadable', file: name })
  const text = m[2]!.replace(/\s+/g, '')
  let bytes: Uint8Array
  try {
    bytes = /Type\s*=\s*"Base64"/i.test(m[1]!)
      ? Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
      : /^(?:[0-9a-f]{2})+$/i.test(text)
        ? Uint8Array.from(text.match(/../g)!, (h) => parseInt(h, 16))
        : Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
  } catch {
    return refused({ code: 'unreadable', file: name })
  }
  if (!isZip(bytes)) return refused({ code: 'unreadable', file: name })
  const tag = (t: string) => unescaped(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`).exec(xml)?.[1] ?? '')
  const named = tag('Title') || title
  const description = tag('Description')
  // Given to the project's reader as the property list a template's name and description are in.
  const info = `<key>title</key><string>${escapeXml(named)}</string>${
    description ? `<key>description</key><string>${escapeXml(description)}</string>` : ''
  }`
  return scrivenerZip(name, named, bytes, limits, info)
}
const escapeXml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** A property list with the zipped project inside, base64 in a `<data>` element. */
function scrivenerPlist(
  name: string,
  title: string,
  data: Uint8Array,
  limits: AppTemplateLimits,
): Promise<AppTemplateRead> | AppTemplateRead {
  const xml = new TextDecoder().decode(data)
  if (/<!ENTITY/i.test(xml)) return refused({ code: 'xml-entity', file: name })
  const real = scrivenerTemplateXml(name, title, xml, limits)
  if (real) return real
  if (!/^\s*(<\?xml|<!DOCTYPE plist|<plist)/.test(xml))
    return refused({ code: 'unreadable', file: name })
  for (const m of xml.matchAll(/<data>([\s\S]*?)<\/data>/g)) {
    let bytes: Uint8Array
    try {
      bytes = Uint8Array.from(atob(m[1]!.replace(/\s+/g, '')), (c) => c.charCodeAt(0))
    } catch {
      continue
    }
    if (isZip(bytes))
      return scrivenerZip(name, plistString(xml, /^(title|name)$/i) || title, bytes, limits, xml)
  }
  return refused({ code: 'unreadable', file: name })
}

/** What a book template from a Scrivener project keeps: its set-up, never its text. */
const SCRIVENER_KEEP = {
  binder: true,
  extensions: false,
  labels: true,
  compile: false,
  structures: false,
  templates: true,
  fields: true,
  keywords: true,
} as const

/**
 * A zipped Scrivener project as a book template: read by the `.scriv` importer into a book in
 * memory, then kept as Save project as template keeps a book (`bookTemplateFiles`): its binder's
 * titles, labels, statuses, keywords, custom metadata as fields, its template sheets as
 * subtemplates of their kind and the folders' Default Template for Subdocuments as folder
 * defaults; no document's text. Only its text files are unzipped, within `limits`; its pictures,
 * PDFs and media never are.
 */
async function scrivenerZip(
  name: string,
  title: string,
  data: Uint8Array,
  limits: AppTemplateLimits,
  /** The property list it came in, which may name and describe it. */
  info = '',
): Promise<AppTemplateRead> {
  const r = unzipChecked(data, {
    ...limits,
    wanted: /\.(scrivx|rtf|txt|xml|comments|plist|scrformat)$/i,
  })
  if ('refused' in r) return refused(r.refused)
  for (const [f, bytes] of Object.entries(r.files))
    if (XML.test(f) && declaresEntities(bytes)) return refused({ code: 'xml-entity', file: f })
  // The template's own description, from a property list beside the project.
  const dec = new TextDecoder()
  const lists = [
    info,
    ...Object.entries(r.files)
      .filter(([f]) => /\.plist$/i.test(f) && !/\.scriv\//i.test(f))
      .map(([, b]) => dec.decode(b)),
  ]
  const named = lists.map((x) => plistString(x, /^(title|name)$/i)).find(Boolean) || title
  const description = lists.map((x) => plistString(x, /^description$/i)).find(Boolean) ?? ''
  const id = templateId(named)
  let plan
  try {
    plan = await planScrivener(sourceOf(name, r.files))
  } catch {
    return refused({ code: 'unreadable', file: name })
  }
  const v = await applyImport(plan, new MemoryFs(), { title: named })
  // A template keeps every label, status and keyword of the project, used or not.
  if (plan.labels.length) {
    const defs = await addLabels(v, plan.labels)
    // Each its colour nearest Scrivener's, not the palette's order (docs/templates/README.md,
    // “Templates from other apps”).
    const colors = plan.labelColors ?? {}
    if (Object.keys(colors).length)
      await v.saveProject({
        labels: defs.map((d) =>
          colors[d.name] ? { ...d, color: nearestLabelColor(colors[d.name]!) } : d,
        ),
      })
  }
  if (plan.statuses.length) await v.saveProject({ statuses: plan.statuses })
  if (plan.keywords?.length) await addKeywords(v, plan.keywords)
  const { files } = await bookTemplateFiles(
    v,
    { id, name: named, ...(description ? { description } : {}) },
    SCRIVENER_KEEP,
  )
  const language = plan.language
  const t = parseBookTemplate(files, id, language).template

  const notes: AppTemplateNote[] = []
  for (const item of plan.report) {
    if (item.key === 'templateTags')
      for (const tag of item.items ?? []) notes.push({ code: 'tag', item: tag })
    if (item.key === 'textFields')
      for (const f of item.items ?? []) notes.push({ code: 'text-field', item: f, type: '' })
    if (item.key === 'compileFormats') notes.push({ code: 'compile' })
    if (item.key === 'nestedKeywords') notes.push({ code: 'flat-keywords', count: item.count ?? 0 })
  }
  const texts = countText([...plan.manuscript, ...plan.notes])
  if (texts) notes.push({ code: 'text', count: texts })
  // Its research files were never unzipped: counted by name.
  const research = (zipNames(data) ?? []).filter((f) =>
    /\/Files\/(Data\/[^/]+\/content|Docs\/[^/]+)\.(?!(rtf|txt|comments|styles|checksum|checksums|plist|xml)$)[^./]+$/i.test(
      f,
    ),
  ).length
  const kept = research + (plan.sources?.length ?? 0)
  if (kept) notes.push({ code: 'files', count: kept })

  const folders: FolderPlan[] = []
  const walk = (fs: FolderPlan[]) => {
    for (const f of fs) {
      folders.push(f)
      walk(f.folders)
    }
  }
  walk(t?.binder?.folders ?? [])
  const kinds = (k: string) => t?.templates.filter((x) => x.kind === k).length ?? 0
  return {
    ok: true,
    id,
    name: named,
    files,
    report: {
      app: 'scrivener',
      counts: {
        chapters: folders.length,
        scenes: folders.reduce((n, f) => n + f.scenes.length, 0),
        notes: t?.binder?.notes.length ?? 0,
        labels: t?.labels?.length ?? 0,
        statuses: t?.statuses?.length ?? 0,
        keywords: t?.keywords?.length ?? 0,
        fields: t?.fields.length ?? 0,
        sceneTemplates: kinds('scene'),
        noteTemplates: kinds('note'),
        entryTemplates: kinds('entry'),
        folderDefaults: folders.filter((f) => f.template).length + (t?.defaults.scene ? 1 : 0),
      },
      notes,
    },
  }
}

/** The documents with text of their own, which a template never carries. */
function countText(nodes: ImportNode[]): number {
  let n = 0
  for (const x of nodes) {
    if (x.kind !== 'folder' && x.body?.trim()) n++
    n += countText(x.children)
  }
  return n
}
