// `shiro template`: export a template of the writer's from My library as a .shirotemplate, and
// import one (docs/templates/README.md, “Sharing by file”). The same functions as the app's Export
// template… and Import template…, on the desktop app's library file. `share` and `unshare` are
// Share link and Stop sharing, on Shiro Cloud with the writer's token, as `shiro plugin publish`
// is.
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { homedir, platform } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import {
  checkTemplateShare,
  nextSharedVersion,
  packTemplate,
  parseManifest,
  planTemplateImport,
  readTemplateFile,
  readTemplateShare,
  templateFileNameFor,
  templateSharePackage,
  writerTemplatePackage,
  writerTemplates,
  TEMPLATE_FILE_EXTENSION,
  type PluginPackage,
  type TemplateShareProblem,
} from '@shiro/sdk'
import type { AppTemplateCount, AppTemplateNote, AppTemplateReport, TemplateApp } from '@shiro/core'
import type { TemplateShareLink } from '@shiro/core'
import { readPluginFolder } from './plugin.js'
import { VERSION } from './version.js'

interface Io {
  out: (line: string) => void
  err: (line: string) => void
}

/** The desktop app's id, which names its data folder (src-tauri/tauri.conf.json). */
const APP_ID = 'com.meetshiro.app'

/**
 * The desktop app's library of plugins, where the writer's own templates are (plugins spec
 * section 3.2): `plugins.json` in its data folder, as Tauri places it on each system.
 */
export function libraryFile(env: NodeJS.ProcessEnv = process.env): string {
  if (env.SHIRO_LIBRARY) return resolve(env.SHIRO_LIBRARY)
  const home = homedir()
  const data =
    platform() === 'darwin'
      ? join(home, 'Library', 'Application Support')
      : platform() === 'win32'
        ? (env.APPDATA ?? join(home, 'AppData', 'Roaming'))
        : (env.XDG_DATA_HOME ?? join(home, '.local', 'share'))
  return join(data, APP_ID, 'plugins.json')
}

/** A plugin as the app keeps it in its library. */
interface LibraryEntry {
  manifest: unknown
  files: Record<string, string>
  [key: string]: unknown
}

async function readLibrary(file: string): Promise<LibraryEntry[]> {
  const text = await readFile(file, 'utf8').catch(() => null)
  if (text === null) return []
  const v = JSON.parse(text) as unknown
  if (!Array.isArray(v)) throw new Error(`${file} is not a library of plugins`)
  return v as LibraryEntry[]
}

/** The library's plugins whose manifest reads, as packages. */
const packages = (lib: LibraryEntry[]): PluginPackage[] =>
  lib.flatMap((p) => {
    const m = parseManifest(p.manifest)
    return m.ok ? [{ manifest: m.manifest, files: p.files ?? {} }] : []
  })

/** Why an import was refused, in words. */
export function shareProblemLine(p: TemplateShareProblem): string {
  switch (p.code) {
    case 'not-zip':
      return 'It is not a .shirotemplate: the zip cannot be read'
    case 'too-large':
      return `It is larger than ${Math.round(p.max / 1_000_000)} MB`
    case 'too-many':
      return `It holds more than ${p.max} files`
    case 'outside':
      return `A file in it would land outside its folder: ${p.file}`
    case 'not-text':
      return `A file in it is not text: ${p.file}`
    case 'no-template':
      return 'Nothing in it is a template'
    case 'manifest':
      return `shiro-plugin.json: ${p.detail}`
    case 'more-than-templates':
      return `It brings more than templates (${p.layers.join(', ')}): a template carries no code`
    case 'check':
      return p.file ? `${p.file}: ${p.detail}` : p.detail
    case 'xml-entity':
      return `A file in it declares XML entities, which Shiro never reads: ${p.file}`
    case 'unreadable':
      return `Shiro cannot read ${p.file} as a template`
  }
}

const APPS: Record<TemplateApp, string> = {
  scrivener: 'Scrivener',
  novelcrafter: 'Novelcrafter',
  sudowrite: 'Sudowrite',
}
const COUNTS: Record<AppTemplateCount, [string, string]> = {
  chapters: ['chapter', 'chapters'],
  scenes: ['scene title', 'scene titles'],
  notes: ['note title', 'note titles'],
  labels: ['label', 'labels'],
  statuses: ['status', 'statuses'],
  keywords: ['keyword', 'keywords'],
  fields: ['field', 'fields'],
  sceneTemplates: ['scene template', 'scene templates'],
  noteTemplates: ['note template', 'note templates'],
  entryTemplates: ['entry template', 'entry templates'],
  folderDefaults: ['folder default', 'folder defaults'],
}

/** What did not come across from another app's template, in words, as the app says it. */
function noteLine(n: AppTemplateNote): string {
  const many = (count: number, one: string, more: string) => `${count} ${count === 1 ? one : more}`
  switch (n.code) {
    case 'tag':
      return `${n.item}: no Shiro variable says the same, left out`
    case 'compile':
      return 'Compile formats: Shiro has none like them. Choose a preset in Publish'
    case 'text-field':
      return `${n.item}: Shiro has no field of its type, so it is a text field`
    case 'text':
      return `The text of ${many(n.count, 'document is', 'documents is')} yours, and a template never carries it`
    case 'files':
      return `${many(n.count, 'research file', 'research files')}, left out`
    case 'cast':
      return `${many(n.count, 'character, place or note', 'characters, places and notes')} of yours, left out: a template starts with none`
    case 'flat-keywords':
      return `${many(n.count, 'keyword inside another, now beside it', 'keywords inside others, now beside them')}: Shiro’s keywords are one list`
    case 'kind':
      return `${n.item}: Shiro has no kind like it, so it is a Lore template`
  }
}

/** The import report of another app's template: what came across, then what did not. */
export function appReportText(r: AppTemplateReport): string[] {
  const came = (Object.entries(r.counts) as [AppTemplateCount, number][]).flatMap(([k, n]) =>
    n ? [`  ${n} ${COUNTS[k][n === 1 ? 0 : 1]}`] : [],
  )
  return [
    `From ${APPS[r.app]}:`,
    ...came,
    ...(r.notes.length
      ? [
          'Not carried over, or carried over differently:',
          ...r.notes.map((n) => `  ${noteLine(n)}`),
        ]
      : ['Everything came across.']),
  ]
}

/** A copy's name: "Romance (copy)"; Japanese takes full-width brackets and no space. */
const COPY = {
  en: '{name} (copy)',
  fr: '{name} (copie)',
  de: '{name} (Kopie)',
  es: '{name} (copia)',
  hi: '{name} (कॉपी)',
  ja: '{name}（コピー）',
}
const copyName = (name: string, language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') =>
  COPY[language].replace('{name}', () => name)

export async function templateCommand(
  action: string | undefined,
  args: string[],
  values: { out?: string; replace?: boolean; 'keep-both'?: boolean },
  io: Io,
  env: NodeJS.ProcessEnv = process.env,
  doFetch: typeof fetch = fetch,
): Promise<number> {
  const file = libraryFile(env)
  /** A template of the writer's by id, a book template first, as an id names one on the shelf. */
  const mine = (lib: PluginPackage[], id: string) =>
    writerTemplates(lib)
      .filter((t) => t.id === id)
      .sort((a, b) => Number(b.kind === 'book') - Number(a.kind === 'book'))[0] ?? null
  const missing = (lib: PluginPackage[], id: string) => {
    const ids = writerTemplates(lib).map((t) => t.id)
    io.err(
      `No template of yours is called ${id}.${ids.length ? ` Yours: ${ids.join(', ')}.` : ''} (Library: ${file})`,
    )
    return 1
  }
  /** Shiro Cloud with the writer's token, or null after saying how to give one. */
  const cloud = () => {
    const token = env.SHIRO_TOKEN
    if (!token) {
      io.err('Sharing needs your Shiro account: set SHIRO_TOKEN, or use Share link in the app.')
      return null
    }
    const api = `${env.SHIRO_API ?? 'https://api.meetshiro.com'}/v1`
    const headers = {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      'x-shiro-client': `cli/${VERSION}`,
    }
    return (path: string, method = 'GET', body?: unknown) =>
      doFetch(`${api}${path}`, {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      })
  }
  switch (action) {
    case 'share':
    case 'unshare': {
      const id = args[0]
      if (!id) {
        io.err(`Which template? Usage: shiro template ${action} <id>`)
        return 2
      }
      const lib = packages(await readLibrary(file))
      const t = mine(lib, id)
      const pkg = t ? templateSharePackage(lib, t.kind, id) : null
      if (!pkg) return missing(lib, id)
      const call = cloud()
      if (!call) return 2
      const listed = await call('/template-shares').catch(() => null)
      if (!listed?.ok) {
        io.err(`Shiro Cloud did not answer (${listed?.status ?? 'offline'}).`)
        return 1
      }
      const link = ((await listed.json()) as TemplateShareLink[]).find(
        (l) => l.pluginId === pkg.manifest.id,
      )
      if (action === 'unshare') {
        if (!link) {
          io.out(`${id} is not shared.`)
          return 0
        }
        const r = await call(`/template-shares/${encodeURIComponent(link.token)}`, 'DELETE')
        if (!r.ok) {
          io.err(`Shiro Cloud refused (${r.status}).`)
          return 1
        }
        io.out(`Stopped sharing ${id}: the link no longer works. Books made from it keep theirs.`)
        return 0
      }
      // Shared already: a new version at the same link, one past the one shared.
      const sent = link ? nextSharedVersion(pkg, link.listing.semver) : pkg
      const checked = checkTemplateShare(sent)
      if (!checked.ok) {
        for (const p of checked.problems) io.out(`error: ${shareProblemLine(p)}`)
        io.err('Not shared: Shiro would refuse this template.')
        return 1
      }
      const body = { manifest: sent.manifest, files: sent.files }
      const r = link
        ? await call(`/template-shares/${encodeURIComponent(link.token)}`, 'PUT', body)
        : await call('/template-shares', 'POST', body)
      if (!r.ok) {
        io.err(`Shiro Cloud refused it (${r.status}).`)
        return 1
      }
      const done = (await r.json()) as TemplateShareLink
      io.out(
        link ? `Updated ${id} to ${sent.manifest.version}, at the same link:` : `Shared ${id}:`,
      )
      io.out(done.url)
      return 0
    }
    case 'export': {
      const id = args[0]
      if (!id) {
        io.err('Which template? Usage: shiro template export <id> [--out <path>]')
        return 2
      }
      const lib = packages(await readLibrary(file))
      // A book template first, as an id names one on the shelf; else the item template.
      const kinds = writerTemplates(lib)
        .filter((t) => t.id === id)
        .sort((a, b) => Number(b.kind === 'book') - Number(a.kind === 'book'))
      const pkg = kinds[0] ? writerTemplatePackage(lib, kinds[0].kind, id) : null
      if (!pkg) {
        const ids = writerTemplates(lib).map((t) => t.id)
        io.err(
          `No template of yours is called ${id}.${ids.length ? ` Yours: ${ids.join(', ')}.` : ''} (Library: ${file})`,
        )
        return 1
      }
      const name = templateFileNameFor(id)
      let out = resolve(name)
      if (values.out) {
        const there = await stat(values.out).catch(() => null)
        out =
          there?.isDirectory() || /[\\/]$/.test(values.out)
            ? resolve(values.out, name)
            : resolve(values.out)
      }
      await mkdir(dirname(out), { recursive: true })
      await writeFile(out, packTemplate(pkg))
      io.out(`Wrote ${out}`)
      return 0
    }
    case 'import': {
      const path = args[0]
      if (!path) {
        io.err(
          `What to import? Usage: shiro template import <${TEMPLATE_FILE_EXTENSION} | template.md | folder | .scrivtemplate | Novelcrafter .zip | codex .csv>`,
        )
        return 2
      }
      if (values.replace && values['keep-both']) {
        io.err('Choose one: --replace or --keep-both.')
        return 2
      }
      const at = resolve(path)
      const info = await stat(at).catch(() => null)
      if (!info) {
        io.err(`${at} is not there.`)
        return 1
      }
      // A file is read by its content: a .shirotemplate, a template's Markdown, or another app's.
      const share = info.isDirectory()
        ? readTemplateShare({ files: await readPluginFolder(at) }, 'Me')
        : await readTemplateFile(at, new Uint8Array(await readFile(at)), 'Me')
      if (!share.ok) {
        for (const p of share.problems) io.out(`error: ${shareProblemLine(p)}`)
        io.err('Not imported: Shiro would refuse this template.')
        return 1
      }
      const entries = await readLibrary(file)
      const plan = planTemplateImport(packages(entries), share.pkg, {
        author: 'Me',
        copyName,
        ...(values.replace ? { keep: 'replace' as const } : {}),
        ...(values['keep-both'] ? { keep: 'both' as const } : {}),
      })
      if ('clashes' in plan) {
        for (const c of plan.clashes) io.out(`${c.name} (${c.kind} ${c.id}) is already yours.`)
        io.err('Nothing imported. Run it again with --replace, or --keep-both to give it a new id.')
        return 1
      }
      const now = new Date().toISOString()
      const idOf = (p: LibraryEntry) => String((p.manifest as { id?: unknown }).id)
      const entry = (p: PluginPackage, prev?: LibraryEntry): LibraryEntry => ({
        ...(prev ?? { enabled: true, offIn: [] }),
        manifest: p.manifest,
        files: p.files,
        origin: 'file',
        source: 'library',
        installedAt: now,
      })
      // Replaced where it stands, so the library keeps its order; new ones at its end.
      const next: LibraryEntry[] = entries
        .filter((p) => !plan.remove.includes(idOf(p)))
        .map((p) => {
          const put = plan.put.find((x) => x.manifest.id === idOf(p))
          return put ? entry(put, p) : p
        })
      for (const p of plan.put)
        if (!entries.some((x) => idOf(x) === p.manifest.id)) next.push(entry(p))
      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, JSON.stringify(next))
      if (share.report) for (const line of appReportText(share.report)) io.out(line)
      io.out(
        `Imported ${share.templates.map((t) => t.name || t.id).join(', ')} into My library as ${plan.ids.map((x) => x.id).join(', ')}.`,
      )
      return 0
    }
    default:
      io.err('Usage: shiro template export|import|share|unshare')
      return 2
  }
}
