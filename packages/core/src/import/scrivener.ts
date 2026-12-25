// Scrivener 3 projects (.scriv): the binder from the .scrivx file, each document's text from
// Files/Data/<UUID>/content.rtf with its linked comments and footnotes from content.comments,
// synopsis, notes, labels, status, keywords, custom metadata, include-in-compile and snapshots
// (spec section 11, Import fidelity).
import { XMLParser } from 'fast-xml-parser'
import { fieldKey, fieldMeta, type SceneFieldDef, type SceneFieldType } from '../fields'
import { templateId, templateSource } from '../templates/apply'
import { TEMPLATE_DIRS } from '../templates/load'
import type { EntryKind } from '../world/kinds'
import {
  guessLanguage,
  plainTitle,
  shapeManuscript,
  type ImportEntry,
  type ImportFile,
  type ImportNode,
  type ImportPlan,
  type ImportSource,
  type ReportItem,
} from './plan'
import { readLinkedNotes, rtfToMarkdown } from './rtf'
import { looksLikeScript, scriptFromParagraphs } from './script'
import {
  clipDay,
  cslDay,
  pageCopyName,
  readWebArchive,
  webArchivePage,
  decodePage,
  singleFilePage,
} from '../clip'

const ARRAYS = new Set([
  'BinderItem',
  'Label',
  'Status',
  'Keyword',
  'KeywordID',
  'MetaDataItem',
  'MetaDataField',
  'Option',
  'Snapshot',
])

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  textNodeName: '#text',
  isArray: (name) => ARRAYS.has(name),
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
})

type X = Record<string, unknown>
const text = (v: unknown): string => {
  if (v === undefined || v === null) return ''
  if (typeof v === 'string' || typeof v === 'number') return String(v)
  if (typeof v === 'object' && '#text' in (v as X)) return String((v as X)['#text'])
  return ''
}
const list = <T = X>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : v ? [v as T] : [])

/** Folders whose documents become World entries when the writer asks for a scan. */
const WORLD_FOLDERS: [RegExp, EntryKind][] = [
  [/^(characters?|cast|people|personnages?)$/i, 'character'],
  [/^(places?|locations?|settings?|lieux?)$/i, 'place'],
  [/^(items?|objects?|objets?)$/i, 'item'],
  [/^(groups?|factions?|organi[sz]ations?|groupes?)$/i, 'group'],
  [/^(lore|world ?building|histoire du monde)$/i, 'lore'],
]

export function isScrivener(source: ImportSource): boolean {
  return source.files.some((f) => /\.scrivx$/i.test(f))
}

export async function planScrivener(source: ImportSource): Promise<ImportPlan> {
  const scrivx = source.files.find((f) => /\.scrivx$/i.test(f) && !f.includes('/Backups/'))!
  const base = scrivx.includes('/') ? scrivx.slice(0, scrivx.lastIndexOf('/') + 1) : ''
  const has = new Set(source.files)
  const dec = new TextDecoder('utf-8')
  const read = async (p: string) => dec.decode(await source.read(p))
  const scrivxText = await read(scrivx)
  // An entity can stand for a file of this computer or for gigabytes of text: a project never
  // declares one, so a file that does is refused rather than read.
  if (/<!ENTITY/i.test(scrivxText)) throw new Error('This project declares XML entities')
  const root = parser.parse(scrivxText) as X
  const project = (root.ScrivenerProject ?? {}) as X

  const labels = new Map<string, string>()
  const labelColors: Record<string, [number, number, number]> = {}
  for (const l of list(
    (project.LabelSettings as X | undefined)?.Labels &&
      ((project.LabelSettings as X).Labels as X).Label,
  )) {
    labels.set(String(l['@ID']), text(l))
    // "0.8 0.2 0.1": its red, green and blue.
    const rgb = String(l['@Color'] ?? '')
      .trim()
      .split(/\s+/)
      .map(Number)
    if (rgb.length >= 3 && rgb.slice(0, 3).every((x) => x >= 0 && x <= 1))
      labelColors[text(l)] = [rgb[0]!, rgb[1]!, rgb[2]!]
  }
  const statuses = new Map<string, string>()
  for (const s of list(
    (project.StatusSettings as X | undefined)?.StatusItems &&
      ((project.StatusSettings as X).StatusItems as X).Status,
  ))
    statuses.set(String(s['@ID']), text(s))
  const keywords = new Map<string, string>()
  /** Keywords inside another, which Shiro's one list of keywords holds side by side. */
  const nestedKeywords: string[] = []
  const walkKeywords = (ks: unknown, nested = false) => {
    for (const k of list(ks)) {
      const name = text(k.Title) || text(k)
      keywords.set(String(k['@ID']), name)
      if (nested) nestedKeywords.push(name)
      if (k.Children) walkKeywords((k.Children as X).Keyword, true)
    }
  }
  walkKeywords((project.Keywords as X | undefined)?.Keyword)
  // Custom metadata becomes the project's own scene fields (docs/fields), except a POV field,
  // which is Shiro's own.
  const fields = new Map<
    string,
    { title: string; def: SceneFieldDef | null; options: Map<string, string> }
  >()
  const keys: string[] = []
  /** Fields of a type Shiro does not have, which come over as text. */
  const textFields: string[] = []
  for (const f of list(((project.CustomMetaDataSettings as X | undefined) ?? {}).MetaDataField)) {
    const id = String(f['@ID'])
    const title = text(f.Title) || id
    const options = new Map<string, string>()
    for (const o of list(((f.ListOptions as X | undefined) ?? {}).Option))
      options.set(String(o['@ID'] ?? text(o)), text(o))
    if (/^(pov|point of view|point de vue)$/i.test(title)) {
      fields.set(id, { title, def: null, options })
      continue
    }
    const kind = String(f['@Type'] ?? 'Text').toLowerCase()
    if (!['text', 'checkbox', 'list', 'date'].includes(kind)) textFields.push(title)
    const type: SceneFieldType =
      kind === 'checkbox'
        ? 'checkbox'
        : kind === 'list'
          ? 'list'
          : kind === 'date'
            ? 'date'
            : 'text'
    const key = fieldKey(title, keys)
    keys.push(key)
    fields.set(id, {
      title,
      def: {
        key,
        name: title,
        type,
        ...(type === 'list' ? { options: [...new Set(options.values())] } : {}),
      },
      options,
    })
  }

  // Template sheets, and the folders whose new documents use one ("Default Template for
  // Subdocuments"): such a sheet is a scene template when a Draft folder uses it, a note template
  // when another does, and a Draft folder keeps it as its own default (docs/templates/README.md,
  // “Defaults”).
  const top = list(((project.Binder as X | undefined) ?? {}).BinderItem)
  const sheets = new Map<string, string>()
  for (const f of top.filter((i) => TEMPLATE_FOLDER.test(text(i.Title))))
    for (const c of list(((f.Children as X | undefined) ?? {}).BinderItem))
      if (text(c.Title)) sheets.set(sheetUuid(c), text(c.Title))
  const usedAs = new Map<string, 'scene' | 'note'>()
  const walkDefaults = (items: X[], where: 'draft' | 'other') => {
    for (const i of items) {
      const sheet = subdocumentTemplate(i)
      if (sheet && sheets.has(sheet) && usedAs.get(sheet) !== 'scene')
        usedAs.set(sheet, where === 'draft' ? 'scene' : 'note')
      walkDefaults(list(((i.Children as X | undefined) ?? {}).BinderItem), where)
    }
  }
  for (const i of top) walkDefaults([i], String(i['@Type']) === 'DraftFolder' ? 'draft' : 'other')
  /** The scene template a Draft folder's new scenes use, as its own default; notes have none. */
  const sheetDefault = (item: X, where: 'draft' | 'other'): Record<string, unknown> => {
    const sheet = subdocumentTemplate(item)
    const name = sheet ? sheets.get(sheet) : undefined
    if (!name || where !== 'draft' || sheetKind(name, usedAs.get(sheet)) !== 'scene') return {}
    return { template: templateId(name) }
  }
  const draft = top.find((i) => String(i['@Type']) === 'DraftFolder')
  const draftDefault = draft ? (sheetDefault(draft, 'draft').template as string | undefined) : ''
  const droppedTags = new Set<string>()

  const report: ReportItem[] = []
  const files: ImportFile[] = []
  const entries: ImportEntry[] = []
  const trash: string[] = []
  const templates: string[] = []
  const webArchives: string[] = []
  const sources: ImportEntry[] = []
  let comments = 0
  let pictures = 0
  let allText = ''
  // Documents in script mode, and in prose: a draft all in script mode is a screenplay.
  let scripts = 0
  let proseScenes = 0

  const dataDir = (uuid: string) => `${base}Files/Data/${uuid}/`
  /**
   * A document's text, notes or synopsis: in its own folder (Scrivener 3), else beside the
   * others under its number (Scrivener 2, and 1 for Windows: `Files/Docs/12.rtf`,
   * `12_notes.rtf`, `12_synopsis.txt`).
   */
  const docFile = (uuid: string, part: 'content.rtf' | 'notes.rtf' | 'synopsis.txt') => {
    const now = `${dataDir(uuid)}${part}`
    if (has.has(now)) return now
    const old = `${base}Files/Docs/${uuid}${
      part === 'content.rtf' ? '.rtf' : part === 'notes.rtf' ? '_notes.rtf' : '_synopsis.txt'
    }`
    return has.has(old) ? old : now
  }
  /** Text documents of the binder, and those whose text file was found. */
  let textItems = 0
  let textFiles = 0
  const untexted: string[] = []
  /** Paths given to files so far: two files with one title each keep a name of their own. */
  const taken = new Set<string>()
  const freeFile = (stem: string, ext: string) => {
    let path = `${stem}${ext}`
    for (let n = 2; taken.has(path.toLowerCase()); n++) path = `${stem} ${n}${ext}`
    taken.add(path.toLowerCase())
    return path
  }
  const readRtf = async (path: string) => {
    if (!has.has(path)) return ''
    // Linked comments and footnotes sit beside the text, in content.comments.
    const notesFile = path.replace(/\.rtf$/i, '.comments')
    const linked = has.has(notesFile) ? readLinkedNotes(await read(notesFile)) : undefined
    const r = rtfToMarkdown(await read(path), { linked })
    comments += r.comments
    pictures += r.pictures
    return r.markdown
  }

  const snapshotsOf = async (uuid: string) => {
    const dir = `${base}Snapshots/${uuid}.snapshots/`
    const index = `${dir}index.xml`
    const out: { at: string; name?: string; body: string }[] = []
    if (has.has(index)) {
      const x = parser.parse(await read(index)) as X
      const snaps = list(((x.SnapshotIndexes ?? x.Snapshots ?? {}) as X).Snapshot)
      for (const s of snaps) {
        const file = text(s.Filename)
        const body = await readRtf(`${dir}${file}`)
        const date = String(s['@Date'] ?? '')
        const name = text(s.Title)
        out.push({ at: scrivDate(date), ...(name && name !== 'Untitled' ? { name } : {}), body })
      }
    } else {
      for (const f of source.files.filter((p) => p.startsWith(dir) && p.endsWith('.rtf')).sort()) {
        const stamp = /(\d{4}-\d{2}-\d{2})-(\d{2})-(\d{2})-(\d{2})/.exec(f)
        out.push({
          at: stamp
            ? `${stamp[1]}T${stamp[2]}:${stamp[3]}:${stamp[4]}Z`
            : new Date(0).toISOString(),
          body: await readRtf(f),
        })
      }
    }
    return out.sort((a, b) => a.at.localeCompare(b.at))
  }

  const metaOf = (item: X, synopsis: string): Record<string, unknown> => {
    const md = (item.MetaData ?? {}) as X
    const meta: Record<string, unknown> = {}
    if (synopsis) meta.synopsis = synopsis
    const label = labels.get(text(md.LabelID))
    if (label && text(md.LabelID) !== '-1') meta.label = label
    const status = statuses.get(text(md.StatusID))
    if (status && text(md.StatusID) !== '-1') meta.status = status
    if (text(md.IncludeInCompile) === 'No') meta.compile = false
    const kws = list<unknown>((item.Keywords as X | undefined)?.KeywordID)
      .map((k) => keywords.get(text(k)))
      .filter(Boolean)
    if (kws.length) meta.keywords = kws
    for (const m of list(((md.CustomMetaData as X | undefined) ?? {}).MetaDataItem)) {
      const id = text(m.FieldID)
      const value = text(m.Value)
      if (!value) continue
      const f = fields.get(id)
      if (!f) {
        if (/^(pov|point of view|point de vue)$/i.test(id)) meta.pov = `[[${value}]]`
        else {
          const key = fieldKey(id, [...keys, ...Object.keys(meta)])
          meta[key] = value
        }
        continue
      }
      if (!f.def) {
        meta.pov = `[[${value}]]`
        continue
      }
      const raw = f.def.type === 'list' ? (f.options.get(value) ?? value) : value
      const v = fieldMeta(f.def, f.def.type === 'date' ? raw.slice(0, 10) : raw)
      if (v !== undefined) meta[f.def.key] = v
    }
    return meta
  }

  const convert = async (item: X, where: 'draft' | 'other'): Promise<ImportNode | null> => {
    const type = String(item['@Type'] ?? 'Text')
    const uuid = String(item['@UUID'] ?? item['@ID'] ?? '')
    const title = text(item.Title)
    const dir = dataDir(uuid)
    const children = (
      await Promise.all(
        list(((item.Children as X | undefined) ?? {}).BinderItem).map((c) => convert(c, where)),
      )
    ).filter((x): x is ImportNode => !!x)
    const synopsisFile = docFile(uuid, 'synopsis.txt')
    const synopsis = has.has(synopsisFile) ? (await read(synopsisFile)).trim() : ''
    if (type === 'Folder' || type === 'DraftFolder' || type === 'ResearchFolder') {
      const notes = await readRtf(docFile(uuid, 'notes.rtf'))
      const body = await readRtf(docFile(uuid, 'content.rtf'))
      // A folder with its own text keeps it as a first scene.
      const own: ImportNode[] = body.trim()
        ? [
            {
              title,
              kind: where === 'draft' ? 'scene' : 'note',
              body: withNotes(body, notes),
              meta: metaOf(item, synopsis),
              children: [],
            },
          ]
        : []
      return {
        title,
        kind: 'folder',
        meta: sheetDefault(item, where),
        children: [...own, ...children],
      }
    }
    if (type === 'Text') {
      textItems++
      if (has.has(docFile(uuid, 'content.rtf'))) textFiles++
      else untexted.push(title)
      let body = await readRtf(docFile(uuid, 'content.rtf'))
      allText += `${body}\n`
      const notes = await readRtf(docFile(uuid, 'notes.rtf'))
      const snapshots = await snapshotsOf(uuid)
      // Script mode: one element a paragraph becomes Fountain, and the scene a screenplay's.
      const script = where === 'draft' && looksLikeScript(body)
      if (script) {
        body = scriptFromParagraphs(body)
        scripts++
      } else if (where === 'draft' && body.trim()) proseScenes++
      return {
        title,
        kind: where === 'draft' ? 'scene' : 'note',
        body: script
          ? notes.trim()
            ? `${body}\n[[${notes.trim()}]]\n`
            : body
          : withNotes(body, notes),
        meta: { ...metaOf(item, synopsis), ...(script ? { format: 'screenplay' } : {}) },
        children,
        ...(snapshots.length ? { snapshots } : {}),
      }
    }
    if (type === 'WebArchive') {
      // A saved web page becomes a Source that keeps the page as it looked, pictures inside.
      const file = source.files.find(
        (p) => p.startsWith(dir) && /\/content\.(webarchive|html?|mht)$/i.test(p),
      )
      const made = new Date(scrivDate(String(item['@Created'] ?? '')))
      const day = made.getTime() > 0 ? made : new Date()
      let page: { html: string; url: string } | null = null
      if (file?.endsWith('.webarchive')) {
        const a = readWebArchive(await source.read(file))
        if (a) page = { html: webArchivePage(a, day), url: a.url }
      } else if (file && /\.html?$/i.test(file)) {
        const html = decodePage(await source.read(file))
        const url = /<base[^>]+href=["']([^"']+)/i.exec(html)?.[1] ?? ''
        page = { html: singleFilePage(html, url || 'about:blank', [], { at: day }), url }
      }
      const notes = await readRtf(`${dir}notes.rtf`)
      const name = title || 'Untitled'
      const url = page?.url && /^https?:/i.test(page.url) ? page.url : ''
      sources.push({
        kind: 'source',
        name,
        body: notes,
        data: {
          csl: {
            type: 'webpage',
            title: name,
            ...(url ? { URL: url } : {}),
            accessed: cslDay(clipDay(day)),
          },
          ...(synopsis ? { summary: synopsis } : {}),
        },
        ...(page
          ? {
              media: [
                { name: pageCopyName(safe(name), day), data: new TextEncoder().encode(page.html) },
              ],
            }
          : {}),
      })
      webArchives.push(title)
      return children.length ? { title, kind: 'folder', meta: {}, children } : null
    }
    // PDF, Image, Media and other files: copied into Research/.
    const content = source.files.find((p) => p.startsWith(dir) && /\/content\.[^/]+$/.test(p))
    if (content) {
      const ext = content.slice(content.lastIndexOf('.'))
      files.push({
        path: freeFile(`Research/${safe(title)}`, ext),
        data: await source.read(content),
      })
    }
    return children.length ? { title, kind: 'folder', meta: {}, children } : null
  }

  const manuscript: ImportNode[] = []
  const notes: ImportNode[] = []
  for (const item of list(((project.Binder as X | undefined) ?? {}).BinderItem)) {
    const type = String(item['@Type'] ?? '')
    const title = text(item.Title)
    if (type === 'DraftFolder') {
      const n = await convert(item, 'draft')
      if (n) manuscript.push(...n.children)
    } else if (type === 'TrashFolder') {
      for (const c of list(((item.Children as X | undefined) ?? {}).BinderItem))
        trash.push(text(c.Title))
    } else if (TEMPLATE_FOLDER.test(title)) {
      // Template sheets become Shiro templates (docs/templates): a character or setting sheet an
      // entry template, its headings and "Label:" lines fields; a note sheet a note template, a
      // scene sheet a scene template, their text prompts. A sheet a folder uses for its new
      // documents is of the kind that folder holds.
      for (const c of list(((item.Children as X | undefined) ?? {}).BinderItem)) {
        const name = text(c.Title)
        const n = await convert(c, 'other')
        if (!name || !n) continue
        const t = templateFromSheet(name, n.body ?? '', usedAs.get(sheetUuid(c)))
        files.push({ path: t.path, data: new TextEncoder().encode(t.text), text: t.text })
        templates.push(name)
        for (const tag of t.dropped) droppedTags.add(tag)
      }
    } else {
      const n = await convert(item, 'other')
      if (!n) continue
      notes.push(n)
      const kind = WORLD_FOLDERS.find(([re]) => re.test(title))?.[1]
      if (kind) {
        const walk = (ns: ImportNode[]) => {
          for (const c of ns) {
            if (c.kind === 'folder') walk(c.children)
            else {
              // Kept as a note unless the writer asks for the entry (importNotes).
              c.entry = true
              entries.push({
                kind,
                name: c.title,
                body: c.body ?? '',
                data: c.meta.synopsis ? { description: c.meta.synopsis } : {},
              })
            }
          }
        }
        walk(n.children)
      }
    }
  }

  if (
    source.files.some(
      (f) => f.startsWith(`${base}Settings/Compile Formats/`) || /compile\.xml$/i.test(f),
    )
  )
    report.push({ key: 'compileFormats' })
  if (trash.length) report.push({ key: 'trash', count: trash.length, items: trash })
  if (nestedKeywords.length)
    report.push({ key: 'nestedKeywords', count: nestedKeywords.length, items: nestedKeywords })
  if (templates.length) report.push({ key: 'templates', count: templates.length, items: templates })
  if (textFields.length)
    report.push({ key: 'textFields', count: textFields.length, items: textFields })
  if (droppedTags.size)
    report.push({ key: 'templateTags', count: droppedTags.size, items: [...droppedTags] })
  if (webArchives.length)
    report.push({ key: 'webArchives', count: webArchives.length, items: webArchives })
  // Not one document's text was found: the project keeps it somewhere this reader does not know.
  // Said plainly, so the writer does not take a book of empty scenes for their import.
  if (textItems && !textFiles)
    report.push({ key: 'unreadable', count: untexted.length, items: untexted })
  if (comments) report.push({ key: 'comments', count: comments })
  if (pictures) report.push({ key: 'pictures', count: pictures })
  if (/<Alias|ExternalSyncFolder|LinkedFile/i.test(scrivxText)) report.push({ key: 'aliases' })

  return {
    kind: 'scrivener',
    title: plainTitle(
      source.name.endsWith('.scriv')
        ? source.name
        : scrivx
            .split('/')
            .pop()!
            .replace(/\.scrivx$/i, ''),
    ),
    language: guessLanguage(allText),
    type: 'novel',
    ...(scripts && !proseScenes ? { format: 'screenplay' as const } : {}),
    manuscript: shapeManuscript(manuscript),
    notes,
    entries,
    ...(sources.length ? { sources } : {}),
    fields: [...fields.values()].flatMap((f) => (f.def ? [f.def] : [])),
    files,
    labels: [...new Set([...labels.entries()].filter(([id]) => id !== '-1').map(([, v]) => v))],
    ...(Object.keys(labelColors).length ? { labelColors } : {}),
    statuses: [...new Set([...statuses.entries()].filter(([id]) => id !== '-1').map(([, v]) => v))],
    keywords: [...new Set(keywords.values())],
    ...(draftDefault ? { defaults: { scene: draftDefault } } : {}),
    report,
  }
}

/** The binder folder that holds the template sheets. */
const TEMPLATE_FOLDER = /^(template sheets|templates|modèles|modèles de documents)$/i

const SHEET_KINDS: [RegExp, EntryKind][] = [
  [/character|personnage|cast/i, 'character'],
  [/setting|place|location|lieu|décor/i, 'place'],
  [/item|object|objet/i, 'item'],
]
const NOTE_SHEET =
  /(^|[^\p{L}])(notes?|research|ideas?|recherches?|idées?|world ?building)([^\p{L}]|$)/iu
const SCENE_SHEET = /(^|[^\p{L}])(scenes?|scènes?|chapters?|chapitres?)([^\p{L}]|$)/iu

const sheetUuid = (item: X) => String(item['@UUID'] ?? item['@ID'] ?? '')

/**
 * The template sheet a folder's new documents use (Default Template for Subdocuments), by its
 * UUID: read from any element or attribute of the item, or of its metadata, whose name says
 * subdocument and template, as the name Scrivener writes was not seen in a real project.
 */
function subdocumentTemplate(item: X): string {
  for (const x of [item, (item.MetaData ?? {}) as X])
    for (const [k, v] of Object.entries(x)) {
      if (!/sub-?documents?/i.test(k) || !/template/i.test(k)) continue
      const id =
        typeof v === 'object' && v ? text((v as X)['@UUID'] ?? (v as X)['@ID'] ?? v) : text(v)
      if (id) return id
    }
  return ''
}

/**
 * What a sheet is: an entry template when its name says a kind of entry (a character, a
 * setting), a scene or a note template when it says so, else what the folders that use it hold,
 * else a scene template.
 */
function sheetKind(name: string, usedAs?: 'scene' | 'note'): EntryKind | 'scene' | 'note' {
  const kind = SHEET_KINDS.find(([re]) => re.test(name))?.[1]
  if (kind) return kind
  if (SCENE_SHEET.test(name)) return 'scene'
  if (NOTE_SHEET.test(name)) return 'note'
  return usedAs ?? 'scene'
}

/**
 * Scrivener's placeholder tags (`<$author>`, `<$projecttitle>`, and the same with `template_`
 * before them) as the variables of docs/templates/README.md, “Variables”, where one says exactly
 * the same. Taken from Scrivener's list of placeholders: none was seen in a real template.
 */
const SCRIVENER_TAGS: Record<string, string> = {
  author: '{{author}}',
  fullname: '{{author}}',
  projecttitle: '{{book.title}}',
  title: '{{title}}',
  year: '{{date:YYYY}}',
}

/**
 * Text with Scrivener's tags as variables, and the tags that have none, dropped. The text is
 * Markdown from RTF, which escapes a tag's `<` and `_` (`&lt;$template\_author>`).
 */
export function scrivenerTags(s: string): { text: string; dropped: string[] } {
  const dropped: string[] = []
  const out = s.replace(
    /(?:<|&lt;)\$((?:[A-Za-z_]|\\_)(?:[\w:-]|\\_)*)[^>]*>/g,
    (raw, n: string) => {
      const name = n.replace(/\\_/g, '_')
      const v = SCRIVENER_TAGS[name.toLowerCase().replace(/^template_/, '')]
      if (v) return v
      const tag = raw.replace(/^&lt;/, '<').replace(/\\_/g, '_')
      if (!dropped.includes(tag)) dropped.push(tag)
      return ''
    },
  )
  return { text: dropped.length ? out.replace(/[ \t]{2,}/g, ' ') : out, dropped }
}

/** A paragraph that is a heading: Markdown's, or a short line in bold and nothing else. */
function headingOf(p: string): string | null {
  const t = p.trim()
  const md = /^#{1,6}\s+(.+)$/.exec(t)
  if (md) return md[1]!.trim()
  const bold = /^(?:\*\*|__)([^*_\n]{1,60}?):?(?:\*\*|__):?$/.exec(t)
  return bold ? bold[1]!.trim() : null
}

const paragraphsOf = (s: string) =>
  s
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)

/** A label as a field's key, or '' when it makes none. */
function fieldOf(label: string): string {
  const key = templateId(label).replace(/-/g, '_')
  return /^[a-z][a-z0-9_]*$/.test(key) ? key : ''
}

/**
 * A Scrivener template sheet as a Shiro template file, and where it goes in the project. None of
 * the sheet is kept as text: a character or setting sheet's headings and "Label:" lines are its
 * fields, the line after one with no prompt of its own is its prompt, and the rest are prompts; a
 * scene or note sheet's headings stay headings and its paragraphs become prompts. Scrivener's tags
 * become variables, or are dropped (`dropped`).
 */
export function templateFromSheet(
  name: string,
  body: string,
  /** What the folders that use the sheet for their new documents hold. */
  usedAs?: 'scene' | 'note',
): { path: string; text: string; kind: 'scene' | 'note' | 'entry'; dropped: string[] } {
  const id = templateId(name)
  const { text: tagged, dropped } = scrivenerTags(body)
  const kind = sheetKind(name, usedAs)
  if (kind === 'scene' || kind === 'note') {
    const md = paragraphsOf(tagged)
      .map((p) => {
        const h = headingOf(p)
        return h ? `## ${h}` : p
      })
      .join('\n\n')
    return {
      path: `${TEMPLATE_DIRS[kind]}/${id}.md`,
      text: templateSource({ kind, name, body: md }),
      kind,
      dropped,
    }
  }
  const data: Record<string, unknown> = {}
  const prompts: Record<string, string> = {}
  const rest: string[] = []
  /** The field that the next line, when it is no field, is the prompt of. */
  let open = ''
  for (const para of paragraphsOf(tagged)) {
    const h = headingOf(para)
    if (h && fieldOf(h)) {
      open = fieldOf(h)
      data[open] = ''
      continue
    }
    for (const line of para.split('\n')) {
      const m = /^\s*(?:\*\*)?([^:*]{1,40}?)(?:\*\*)?\s*:\s*(.*)$/.exec(line)
      const key = m ? fieldOf(m[1]!) : ''
      if (m && key) {
        data[key] = ''
        const prompt = m[2]!.trim()
        if (prompt) prompts[key] = prompt
        open = prompt ? '' : key
      } else if (line.trim() && open) {
        prompts[open] = line.trim()
        open = ''
      } else if (line.trim()) rest.push(line.trim())
    }
  }
  if (Object.keys(prompts).length) data.prompts = prompts
  return {
    path: `${TEMPLATE_DIRS.entry}/${id}.md`,
    text: templateSource({ kind: 'entry', name, entryKind: kind, data, body: rest.join('\n\n') }),
    kind: 'entry',
    dropped,
  }
}

function withNotes(body: string, notes: string): string {
  return notes.trim() ? `${body}\n\n%%${notes.trim()}%%` : body
}

function safe(s: string): string {
  return s.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'file'
}

/** "2023-04-01 10:12:33 +0200" to ISO. */
function scrivDate(s: string): string {
  const m = /(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})\s*([+-]\d{2})(\d{2})?/.exec(s)
  if (!m) return new Date(0).toISOString()
  const d = new Date(`${m[1]}T${m[2]}${m[3]}:${m[4] ?? '00'}`)
  return Number.isNaN(d.getTime()) ? new Date(0).toISOString() : d.toISOString()
}
