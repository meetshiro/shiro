// Command dispatch for the `shiro` CLI (spec section 13): compile, export, stats, validate and back
// up any Shiro project or Markdown folder, and serve it to an agent over MCP.
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import {
  addCapture,
  AUTHOR_KINDS,
  BACKUP_KEEP,
  compileFile,
  FORMATS,
  listInbox,
  outlineCsv,
  PRESETS,
  projectSettings,
  readPublish,
  vaultZip,
  verifyReport,
  worldCsv,
  worldJson,
  type Format,
  type PresetId,
  isCarnet,
} from '@shiro/core'
import { createShiroMcp, runExport } from '@shiro/ai'
import { ALTERNATIVES_HELP, alternativesCommand } from './alternatives.js'
import { backupProject, listBackups, restoreBackup } from './backup.js'
import { captureCommand } from './desk.js'
import { NodeFs } from './nodefs.js'
import { openProject, openSeries } from './project.js'
import { stats, validate } from './report.js'
import { LAYERS, pluginCommand } from './plugin.js'
import { skillCommand } from './skill.js'
import { templateCommand } from './template.js'
import { libraryFonts, typstPdf } from './typst.js'
import { VERSION } from './version.js'

export { VERSION }

export interface Io {
  out: (line: string) => void
  err: (line: string) => void
}

const WHAT = ['zip', 'world-json', 'world-csv', 'outline-csv'] as const
type What = (typeof WHAT)[number]

const HELP = `shiro ${VERSION}

Usage: shiro <command> <project> [options]

A project is a Shiro project folder or any folder of Markdown files. A folder Shiro has not
opened is read as a book when it has a Manuscript folder, else as a Carnet (pages in folders);
reading it leaves nothing in the folder, and Shiro keeps what it is once a command writes there.

Commands:
  compile <project>   Compile the book to a file
      --preset <id>     ${PRESETS.join(', ')} (default: ebook)
      --format <fmt>    ${FORMATS.join(', ')} (default: the preset's)
      --out <path>      File or folder to write (default: the current folder)
      --alternatives <name>  Print the scene alternatives of this name where scenes have one
      --edition <id>    Compile one of the book's editions (its style, stores, box set or bible)
      --store <id>      With --edition: only this store's EPUB (kindle, kobo, apple, google, bn, other)
      --all             Every edition on the list (Export all)
  export <project>    Export the project's data
      --what <kind>     ${WHAT.join(', ')} (default: zip)
      --out <path>      File or folder to write (default: the current folder)
  stats <project>     Words, chapters, scenes and statuses (a Carnet: words and pages)
      --json            Print JSON
  validate <project>  Check front matter, links and the cover; exits 1 on errors
      --json            Print JSON
  backup <project>    Zip the project into a backup folder, as the desktop app does
      --to <folder>     The backup folder; it must exist (an external drive, a synced folder)
      --keep <n>        Copies to keep, besides one a day for the 30 days before (default: ${BACKUP_KEEP})
      --json            Print JSON
  backup --list <folder>           The copies in a backup folder, by project
      --json            Print JSON
  restore <zip>       Unpack a backup as a new project folder; never overwrites one
      --into <folder>   Where the folder goes (default: the current folder)
  skill check <source>             Check a skill (a folder, a SKILL.md, a .zip or a link) as
                                   Import does; exits 1 on errors. Add it in Settings › Skills
      --json            Print JSON
  plugin new <name>                Make a plugin folder with one layer to start from
      --layer <l>       ${LAYERS.join(', ')} (default: action)
  plugin check <folder>            Run the gallery's checks; exits 1 on errors
  plugin pack <folder>             Zip the plugin for sharing
  plugin add <project> <folder>    Put the plugin in a project's .shiro/plugins
  plugin dev <folder>              Load it into the desktop app and reload on save (SHIRO_TOKEN)
  plugin publish <folder>          Submit it to the gallery (SHIRO_TOKEN)
  template export <id>             Save a template of yours from My library as a .shirotemplate
      --out <path>      File or folder to write (default: the current folder)
  template import <path>           Add a .shirotemplate, a template file or a plugin folder to
                                   My library, after the gallery's checks; quit the app first.
                                   Also a Scrivener .scrivtemplate, a Novelcrafter export or a
                                   codex .csv
      --replace         Replace a template of yours with the same id
      --keep-both       Keep yours, and give the imported one a new id
  template share <id>              Share a template of yours by link, or publish a new version
                                   at its link if it is shared (SHIRO_TOKEN)
  template unshare <id>            Stop sharing it: the link stops working (SHIRO_TOKEN)
                        (My library is the desktop app's plugins.json; SHIRO_LIBRARY sets another)
${ALTERNATIVES_HELP}
  verify <report>     Check a process report's signature (Publish, Authorship record);
                      exits 1 if it was changed after it was signed
      --json            Print JSON
  inbox <project>     What waits in the project's Inbox, newest first
      --add <text>      Keep a thought for later (with --url, --file, or both)
      --url <link>      Keep a link with it
      --file <path>     Keep a file with it: a photo, a recording, a PDF (repeat for several)
      --json            Print JSON
  capture [text]      Open the desktop app's capture window, from any app, with this text in it
      --voice           Start recording a voice memo at once
                        (reaches the running app by its shiro://capture link; SHIRO_APP names
                        the app's own program to start it directly instead)
  mcp <project>       Serve the project to an agent over MCP (stdio)
      --client <name>   The agent's name for proposals and history (default: Agent)
      --suggest         The agent suggests only: it has no tool that changes the book, and
                        each change waits as a proposal you apply or reject in Shiro (by default
                        it edits, History keeps each change, and it can suggest one instead)
      --out <folder>    Where compiled files go (default: the current folder)
  help                Show this help
  version             Print the version`

const kb = (n: number) =>
  n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`

/** A file name, or a folder to put `name` in. */
async function target(out: string | undefined, name: string): Promise<string> {
  if (!out) return resolve(name)
  if (out.endsWith('/') || out.endsWith('\\')) {
    await mkdir(out, { recursive: true })
    return resolve(out, name)
  }
  // A folder that is there is a folder, with or without a slash after its name.
  const there = await stat(out).catch(() => null)
  return there?.isDirectory() ? resolve(out, name) : resolve(out)
}

async function main(
  command: string,
  args: string[],
  io: Io,
  doFetch?: typeof fetch,
): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      preset: { type: 'string' },
      format: { type: 'string' },
      out: { type: 'string' },
      what: { type: 'string' },
      json: { type: 'boolean' },
      client: { type: 'string' },
      force: { type: 'boolean' },
      layer: { type: 'string' },
      template: { type: 'string' },
      to: { type: 'string' },
      keep: { type: 'string' },
      list: { type: 'boolean' },
      into: { type: 'string' },
      from: { type: 'string' },
      note: { type: 'string' },
      drop: { type: 'boolean' },
      alternatives: { type: 'string' },
      edition: { type: 'string' },
      store: { type: 'string', multiple: true },
      all: { type: 'boolean' },
      add: { type: 'string' },
      url: { type: 'string' },
      file: { type: 'string', multiple: true },
      replace: { type: 'boolean' },
      'keep-both': { type: 'boolean' },
      suggest: { type: 'boolean' },
    },
  })
  if (command === 'plugin') {
    const [action, ...rest] = positionals
    return pluginCommand(
      action,
      rest,
      values,
      io,
      async (dir) => (await openProject(dir)).vault.fs,
      doFetch,
    )
  }
  if (command === 'template') {
    const [action, ...rest] = positionals
    return templateCommand(action, rest, values, io, process.env, doFetch)
  }
  if (command === 'skill') {
    const [action, ...rest] = positionals
    return skillCommand(action, rest, values, io, doFetch)
  }
  const [path] = positionals
  if (command === 'verify') {
    if (!path) {
      io.err('Which report? Usage: shiro verify <report.json>')
      return 2
    }
    return verify(path, !!values.json, io)
  }
  if (command === 'backup' && values.list) {
    if (!path) {
      io.err('Which backup folder? Usage: shiro backup --list <folder>')
      return 2
    }
    const sets = await listBackups(path)
    if (values.json) io.out(JSON.stringify(sets, null, 2))
    else if (!sets.length) io.out('No backups in this folder')
    else
      for (const s of sets) {
        io.out(`${s.title}: ${s.copies.length} ${s.copies.length === 1 ? 'copy' : 'copies'}`)
        for (const c of s.copies) io.out(`  ${c.stamp}  ${kb(c.size)}  ${c.file}`)
      }
    return 0
  }
  if (command === 'restore') {
    if (!path) {
      io.err('Which backup? Usage: shiro restore <zip> [--into <folder>]')
      return 2
    }
    io.out(await restoreBackup(path, values.into ?? '.'))
    return 0
  }
  if (!path) {
    io.err(`Which project? Usage: shiro ${command} <project>`)
    return 2
  }
  if (command === 'backup') {
    if (!values.to) {
      io.err('Where to? Usage: shiro backup <project> --to <folder>')
      return 2
    }
    const keep = values.keep === undefined ? BACKUP_KEEP : Number(values.keep)
    if (!Number.isInteger(keep) || keep < 1) {
      io.err(`--keep takes a whole number of copies, at least 1: ${values.keep}`)
      return 2
    }
    const r = await backupProject(path, values.to, keep)
    if (values.json) io.out(JSON.stringify(r))
    else io.out(r.made ? `Backed up to ${r.file}` : `Unchanged since ${r.file}`)
    return 0
  }
  // Reading a folder Shiro has not opened leaves nothing in it; a command that writes there
  // (an agent's server, a capture) keeps what the folder was taken for.
  const writes =
    command === 'mcp' ||
    (command === 'inbox' && (values.add !== undefined || !!values.url || !!values.file?.length))
  const book = await openProject(path, (note) => io.err(note), { keep: writes })
  const v = book.vault
  // A Carnet is pages in folders: nothing in it is a book to compile or an outline to export.
  const carnet = isCarnet(v.project)
  if (
    carnet &&
    (command === 'compile' || (command === 'export' && values.what === 'outline-csv'))
  ) {
    io.err(
      `${v.project.title} is a Carnet, not a book: there is nothing to ${command === 'compile' ? 'compile' : 'export as an outline'}.`,
    )
    return 1
  }
  if (command === 'alternatives') return alternativesCommand(v, positionals.slice(1), values, io)

  switch (command) {
    case 'compile': {
      if (values.edition || values.all) {
        const outDir = values.out ?? '.'
        const r = await runExport(
          {
            book: async () => book,
            series: () => openSeries(path),
            fonts: libraryFonts,
            typstPdf,
            everyStore: true,
            async save(files) {
              const out: string[] = []
              for (const f of files) {
                // Several files go in a folder.
                const dir = files.length > 1 && !/[\\/]$/.test(outDir) ? `${outDir}/` : outDir
                const file = await target(dir, f.name)
                await writeFile(file, f.data)
                out.push(file)
              }
              return out
            },
          },
          {
            action: 'export',
            ...(values.all ? { all: true } : { edition: values.edition }),
            ...(values.store?.length ? { stores: values.store } : {}),
          },
        )
        if (r.isError) {
          io.err(r.text)
          return 1
        }
        io.out(r.text)
        return /^(Saved|Exported) /m.test(r.text) ? 0 : 1
      }
      const preset = (values.preset ?? 'ebook') as PresetId
      if (!PRESETS.includes(preset)) {
        io.err(`Unknown preset: ${preset}. Presets: ${PRESETS.join(', ')}.`)
        return 2
      }
      const format = values.format as Format | undefined
      if (format && !FORMATS.includes(format)) {
        io.err(`Unknown format: ${format}. Formats: ${FORMATS.join(', ')}.`)
        return 2
      }
      const base = await projectSettings(v, preset)
      const settings = {
        ...base,
        ...(format ? { format } : {}),
        ...(values.alternatives !== undefined ? { alternatives: values.alternatives } : {}),
      }
      const out = await compileFile(
        { vault: v, world: book.world, settings, publish: readPublish(v.project), series: null },
        { typstPdf, fonts: libraryFonts },
      )
      const file = await target(values.out, out.name)
      await writeFile(file, out.data)
      io.out(`${file}${out.pages ? ` (${out.pages} pages)` : ''}`)
      return 0
    }
    case 'export': {
      const what = (values.what ?? 'zip') as What
      if (!WHAT.includes(what)) {
        io.err(`Unknown export: ${what}. Choose ${WHAT.join(', ')}.`)
        return 2
      }
      const title = v.project.title.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Project'
      const world = book.world
      const [name, data]: [string, string | Uint8Array] =
        what === 'zip'
          ? [`${title}.zip`, await vaultZip(v.fs, title)]
          : what === 'outline-csv'
            ? [`${title} outline.csv`, outlineCsv(v)]
            : what === 'world-json'
              ? [`${title} ${world?.root ?? 'World'}.json`, world ? worldJson(world) : '[]\n']
              : [`${title} ${world?.root ?? 'World'}.csv`, world ? worldCsv(world) : '']
      const file = await target(values.out, name)
      await writeFile(file, data)
      io.out(file)
      return 0
    }
    case 'stats': {
      const s = stats(v, book.world)
      if (values.json) {
        io.out(JSON.stringify(s, null, 2))
        return 0
      }
      io.out(`${s.title}: ${s.words.toLocaleString('en')} words`)
      if (s.pages !== undefined) {
        io.out(`${s.pages} page${s.pages === 1 ? '' : 's'}`)
        return 0
      }
      io.out(
        `${s.parts ? `${s.parts} parts, ` : ''}${s.chapters} chapters, ${s.scenes} scenes, ${s.notes} notes, ${s.world} entries`,
      )
      const st = Object.entries(s.status).filter(([, n]) => n > 0)
      if (st.length) io.out(`Status: ${st.map(([k, n]) => `${k} ${n}`).join(', ')}`)
      for (const c of s.perChapter)
        io.out(`  ${c.title}: ${c.words.toLocaleString('en')} words, ${c.scenes} scenes`)
      return 0
    }
    case 'inbox': {
      if (values.add !== undefined || values.url || values.file?.length) {
        const files = await Promise.all(
          (values.file ?? []).map(async (f) => ({ name: basename(f), data: await readFile(f) })),
        )
        const it = await addCapture(v.fs, {
          text: values.add ?? '',
          source: 'cli',
          ...(values.url ? { url: values.url } : {}),
          ...(files.length ? { files } : {}),
        })
        if (!it) {
          io.err('Nothing to keep: give --add <text>, --url or --file.')
          return 2
        }
        io.out(values.json ? JSON.stringify(it, null, 2) : `Kept in the Inbox: ${it.path}`)
        return 0
      }
      const items = await listInbox(v.fs)
      if (values.json) {
        io.out(JSON.stringify(items, null, 2))
        return 0
      }
      if (!items.length) io.out('The Inbox is empty')
      for (const it of items) {
        const files = it.attachments.length
          ? `  [${it.attachments.length} file${it.attachments.length === 1 ? '' : 's'}]`
          : ''
        io.out(
          `${it.at.slice(0, 16).replace('T', ' ')}  ${it.kind.padEnd(5)}  ${it.title || it.url || ''}${files}`,
        )
      }
      return 0
    }
    case 'validate': {
      const problems = await validate(v, book.world)
      const errors = problems.filter((p) => p.level === 'error').length
      if (values.json) io.out(JSON.stringify(problems, null, 2))
      else {
        for (const p of problems) io.out(`${p.level}: ${p.path}: ${p.message}`)
        io.out(
          problems.length
            ? `${errors} errors, ${problems.length - errors} warnings`
            : 'No problems found',
        )
      }
      return errors ? 1 : 0
    }
    case 'mcp': {
      const outDir = resolve(values.out ?? '.')
      const server = createShiroMcp(
        {
          client: values.client ?? 'Agent',
          // The agent edits as the writer would, and the project's history keeps what it did, or
          // suggests a change it chooses to; with --suggest, it suggests every change, and the
          // writer applies or rejects each in Shiro.
          ...(values.suggest ? { suggests: true } : {}),
          // Read again on every call: the writer keeps writing in Shiro while the agent works.
          async book() {
            const b = await openProject(path)
            b.vault.history.enabled = true
            return b
          },
          captureSource: 'cli',
          // The media tool's import brings in files from links the agent gives.
          fetch: globalThis.fetch.bind(globalThis),
          typstPdf,
          fonts: libraryFonts,
          series: () => openSeries(path),
          async saveExport(name, data) {
            const fs = new NodeFs(outDir)
            await fs.writeBytes(name, data)
            return join(outDir, name)
          },
        },
        VERSION,
      )
      const { StdioServerTransport } = await import('@modelcontextprotocol/server/stdio')
      await server.connect(new StdioServerTransport())
      io.err(`Shiro MCP server for ${v.project.title} on stdio`)
      // Runs until the agent closes the connection.
      await new Promise<void>((done) => {
        server.server.onclose = () => done()
      })
      return 0
    }
    default:
      io.err(`Unknown command: ${command}. Run "shiro help" to see the commands.`)
      return 2
  }
}

/** `shiro verify`: whether a process report is exactly as Shiro signed it, and what it says. */
async function verify(path: string, json: boolean, io: Io): Promise<number> {
  let data: unknown
  try {
    data = JSON.parse(await readFile(resolve(path), 'utf8'))
  } catch {
    io.err(`Not a JSON file: ${path}`)
    return 1
  }
  const { valid, fingerprint, report } = await verifyReport(data)
  if (json) {
    io.out(JSON.stringify({ valid, fingerprint, report }, null, 2))
    return valid ? 0 : 1
  }
  if (!report) {
    io.err('Not a Shiro process report.')
    return 1
  }
  io.out(
    valid
      ? 'Signature valid.'
      : 'Signature does not match: the report was changed after it was signed.',
  )
  io.out(`${report.book.title || 'Untitled'}, made ${report.made}`)
  if (fingerprint) io.out(`Signed with key ${fingerprint}`)
  io.out(`${report.words} words`)
  for (const k of AUTHOR_KINDS)
    if (report.tally[k])
      io.out(
        `  ${k}: ${report.tally[k]} (${Math.round((100 * report.tally[k]) / (report.words || 1))}%)`,
      )
  io.out(
    `${report.process.sessions} writing sessions, ${report.process.activeMinutes} minutes, ${report.process.changes} saved changes`,
  )
  const broken = report.scenes.filter((s) => !s.log.intact).length
  if (broken) io.out(`${broken} scene logs did not check out when the report was made.`)
  return valid ? 0 : 1
}

/** Runs one command; tests pass `doFetch` for imports from a link. */
export async function run(argv: string[], io: Io, doFetch?: typeof fetch): Promise<number> {
  const [command = 'help', ...rest] = argv
  switch (command) {
    case 'help':
    case '--help':
    case '-h':
      io.out(HELP)
      return 0
    case 'version':
    case '--version':
    case '-v':
      io.out(VERSION)
      return 0
    // No project to open: the capture window is the desktop app's.
    case 'capture':
      return captureCommand(rest, io)
  }
  if (
    ![
      'compile',
      'export',
      'stats',
      'validate',
      'inbox',
      'mcp',
      'skill',
      'plugin',
      'template',
      'backup',
      'restore',
      'verify',
      'alternatives',
    ].includes(command)
  ) {
    io.err(`Unknown command: ${command}. Run "shiro help" to see the commands.`)
    return 2
  }
  try {
    return await main(command, rest, io, doFetch)
  } catch (e) {
    io.err((e as Error).message)
    return 1
  }
}
