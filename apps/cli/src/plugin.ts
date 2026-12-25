// `shiro plugin`: make, check, pack and add plugins from the command line (plugins spec section 13).
// The checks are the gallery's own: the manifest, every file it names, actions, skills and code.
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { checkSkill, pluginContent, skillAsPlugin } from '@shiro/ai'
import type { VaultFs } from '@shiro/core'
import {
  checkPluginCode,
  parseManifest,
  pluginLayers,
  reviewRoute,
  type PluginPackage,
  type PluginProblem,
} from '@shiro/sdk'
import { zipSync, strToU8 } from 'fflate'
import { problemLine } from './skill.js'
import { VERSION } from './version.js'

interface Io {
  out: (line: string) => void
  err: (line: string) => void
}

/** The layer a new plugin starts with (docs/plugins/spec.md section 2). */
export const LAYERS = ['action', 'skill', 'structure', 'template', 'script', 'panel'] as const
type Layer = (typeof LAYERS)[number]

/** Every text file under a folder, by path relative to it; dependencies and dot folders left out. */
export async function readPluginFolder(dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  const walk = async (d: string) => {
    for (const e of await readdir(d, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue
      const p = join(d, e.name)
      if (e.isDirectory()) await walk(p)
      else if (/\.(json|md|ya?ml|txt|js|mjs|html|css|svg)$/i.test(e.name))
        out[relative(dir, p).split('\\').join('/')] = await readFile(p, 'utf8')
    }
  }
  await walk(dir)
  return out
}

/** A folder as a package: its manifest and the files it names, or a bare skill folder. */
export function packageOf(files: Record<string, string>): PluginPackage | string[] {
  if (!files['shiro-plugin.json'] && files['SKILL.md']) {
    const s = skillAsPlugin(files)
    if (!s) return ['SKILL.md needs a name and a description']
    const m = parseManifest(s.manifest)
    return m.ok ? { manifest: m.manifest, files } : m.errors
  }
  let json: unknown
  try {
    json = JSON.parse(files['shiro-plugin.json'] ?? '')
  } catch {
    return ['shiro-plugin.json is missing or not valid JSON']
  }
  const m = parseManifest(json)
  if (!m.ok) return m.errors
  const rest = Object.fromEntries(Object.entries(files).filter(([f]) => f !== 'shiro-plugin.json'))
  return { manifest: m.manifest, files: rest }
}

/** Everything the gallery would say about a package. */
export function checkPlugin(pkg: PluginPackage): PluginProblem[] {
  const out = checkPluginCode(pkg)
  const c = pluginContent(pkg)
  for (const f of c.problems)
    for (const p of f.problems)
      out.push({ level: p.level, code: 'action', file: f.file, detail: p.message })
  for (const s of c.skills) {
    const dir = (pkg.manifest.skills ?? []).find((d) =>
      pkg.files[`${d === '.' ? '' : `${d.replace(/\/$/, '')}/`}SKILL.md`]?.includes(
        // Plugin skills are named `<plugin id>/<name>`; the SKILL.md holds the bare name.
        `name: ${s.name.slice(s.name.lastIndexOf('/') + 1)}`,
      ),
    )
    const prefix = !dir || dir === '.' ? '' : `${dir.replace(/\/$/, '')}/`
    const files = Object.fromEntries(
      Object.entries(pkg.files)
        .filter(([f]) => f.startsWith(prefix) && !f.slice(prefix.length).includes('/'))
        .map(([f, v]) => [f.slice(prefix.length), v]),
    )
    for (const p of checkSkill(files, 'project').problems)
      out.push({
        level: p.level,
        code: `skill:${p.code}`,
        file: `${prefix}${p.file ?? 'SKILL.md'}`,
        detail: problemLine(p).replace(/^(error|warning): /, ''),
      })
  }
  return out
}

const line = (p: PluginProblem) =>
  `${p.level}: ${p.file ? `${p.file}: ` : ''}${p.detail ?? p.code}${p.detail && !p.code.startsWith('skill:') && p.code !== 'action' && p.code !== 'package' ? ` (${p.code})` : ''}`

function scaffold(kind: Layer, name: string): Record<string, string> {
  const id = `com.example.${name}`
  const title = name.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase())
  const manifest: Record<string, unknown> = {
    id,
    name: title,
    version: '0.1.0',
    description: 'What it does, in one sentence.',
    author: 'Your name',
    repository: `https://github.com/you/${name}`,
    license: 'MIT',
    languages: ['en'],
    ai: kind !== 'panel' && kind !== 'structure' && kind !== 'template',
    permissions: [],
    contributes: {},
  }
  const files: Record<string, string> = {
    'README.md': `# ${title}\n\nWhat it does, how to use it, and what it asks for.\n`,
  }
  if (kind === 'action') {
    manifest.actions = [`actions/${name}.md`]
    files[`actions/${name}.md`] =
      `---\nid: ${name}\nkind: rewrite\ntitle: ${title}\ndescription: What the action does.\n---\n\nRewrite the passage in a sharper voice. Keep every name and fact.\n\n{{selection}}\n`
  } else if (kind === 'skill') {
    manifest.skills = [`skills/${name}`]
    files[`skills/${name}/SKILL.md`] =
      `---\nname: ${name}\ntitle: ${title}\ndescription: Use when the writer asks for this.\nkind: craft\nlanguages: [en]\n---\n\nThe rules Shiro follows when this skill is on.\n`
  } else if (kind === 'structure') {
    manifest.structures = [`structures/${name}.md`]
    files[`structures/${name}.md`] =
      `---\nstructure: book\nname: ${title}\nparts:\n  - { name: Beginning, to: 25 }\n  - { name: Middle, to: 75 }\n  - { name: End, to: 100 }\n---\n\n## Opening · 0%\n\nWhere the story starts.\n\n## Turn · 25%\n\nThe change that sets it going.\n\n## Crisis · 75%\n\nThe lowest point.\n\n## Resolution · 95%\n\nWhat the world looks like after.\n`
  } else if (kind === 'template') {
    // A scene template, and a book template that starts a book with it (docs/templates).
    manifest.templates = [`templates/${name}.md`, `templates/${name}-book`]
    files[`templates/${name}.md`] =
      `---\ntemplate: scene\nname: ${title}\ndescription: What the scene is for.\n---\n\n> A question the writer answers in the scene.\n\n> Another one.\n`
    files[`templates/${name}-book/template.md`] =
      `---\ntemplate: book\nname: ${title} book\ndescription: The book this template starts.\nfiction: true\nformat: prose\nstructure: three-act\ntarget: 80000\n---\n`
    files[`templates/${name}-book/binder.yaml`] =
      `chapters:\n  - title: Chapter 1\n    scenes:\n      - { title: Opening, template: ${name} }\n`
  } else if (kind === 'script') {
    manifest.main = 'main.js'
    manifest.permissions = ['read']
    manifest.contributes = { commands: [{ id: 'count', title: 'Count the scenes' }] }
    files['main.js'] =
      `// Built with @shiro/sdk: bundle definePlugin into this file before you publish.\ndefinePlugin((shiro) => {\n  shiro.commands.register('count', async () => {\n    const rows = await shiro.outline()\n    await shiro.notify(\`\${rows.length} scenes\`)\n  })\n})\n`
  } else {
    manifest.main = 'main.js'
    manifest.permissions = ['read', 'ui']
    manifest.contributes = { panels: [{ id: 'board', title, location: 'side' }] }
    files['main.js'] =
      `definePlugin((shiro) => {\n  shiro.panels.register('board', async (ui) => {\n    const rows = await shiro.outline()\n    return ui.list({ items: rows.map((r) => ui.item({ title: r.title, subtitle: r.synopsis ?? '' })) })\n  })\n})\n`
  }
  files['shiro-plugin.json'] = `${JSON.stringify(manifest, null, 2)}\n`
  return files
}

export async function pluginCommand(
  action: string | undefined,
  args: string[],
  values: { out?: string; layer?: string; template?: string; force?: boolean; json?: boolean },
  io: Io,
  open: (dir: string) => Promise<VaultFs>,
  doFetch: typeof fetch = fetch,
): Promise<number> {
  switch (action) {
    case 'new': {
      const name = args[0]
      if (!name || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) {
        io.err(
          'Give the plugin a name in lowercase words joined by dashes: shiro plugin new my-plugin',
        )
        return 2
      }
      // --template is the flag's old name, still accepted and no longer documented.
      const kind = (values.layer ?? values.template ?? 'action') as Layer
      if (!LAYERS.includes(kind)) {
        io.err(`Unknown layer: ${kind}. Layers: ${LAYERS.join(', ')}.`)
        return 2
      }
      const dir = resolve(values.out ?? name)
      if (!values.force && (await stat(dir).catch(() => null))) {
        io.err(`${dir} already exists. Use --force to write into it.`)
        return 1
      }
      for (const [f, text] of Object.entries(scaffold(kind, name))) {
        await mkdir(join(dir, f, '..'), { recursive: true })
        await writeFile(join(dir, f), text)
      }
      io.out(
        `Made ${dir}, starting with its ${kind} layer. Check it with: shiro plugin check ${dir}`,
      )
      return 0
    }
    case 'check': {
      const dir = args[0]
      if (!dir) {
        io.err('Which folder? Usage: shiro plugin check <folder>')
        return 2
      }
      const pkg = packageOf(await readPluginFolder(resolve(dir)))
      if (Array.isArray(pkg)) {
        for (const e of pkg) io.out(`error: ${e}`)
        return 1
      }
      const problems = checkPlugin(pkg)
      const route = reviewRoute(pkg, problems)
      if (values.json) {
        io.out(
          JSON.stringify(
            { id: pkg.manifest.id, layers: pluginLayers(pkg.manifest), route, problems },
            null,
            2,
          ),
        )
        return route === 'refused' ? 1 : 0
      }
      for (const p of problems) io.out(line(p))
      io.out(
        `${pkg.manifest.name} ${pkg.manifest.version}: ${pluginLayers(pkg.manifest).join(', ')}. ${
          route === 'refused'
            ? 'The gallery would refuse it.'
            : route === 'review'
              ? 'The gallery would send it to a person on the Shiro team first.'
              : 'The gallery would list it after the checks.'
        }`,
      )
      return route === 'refused' ? 1 : 0
    }
    case 'pack': {
      const dir = args[0]
      if (!dir) {
        io.err('Which folder? Usage: shiro plugin pack <folder>')
        return 2
      }
      const files = await readPluginFolder(resolve(dir))
      const pkg = packageOf(files)
      if (Array.isArray(pkg) || checkPlugin(pkg).some((p) => p.level === 'error')) {
        io.err('The plugin has errors. Run shiro plugin check first.')
        return 1
      }
      const zip = zipSync(
        Object.fromEntries(Object.entries(files).map(([f, t]) => [f, strToU8(t)])),
        { level: 9 },
      )
      const name = `${pkg.manifest.id}-${pkg.manifest.version}.zip`
      const out = values.out
        ? resolve(values.out, values.out.endsWith('.zip') ? '' : name)
        : resolve(name)
      await writeFile(out, zip)
      io.out(`Wrote ${out}`)
      return 0
    }
    case 'add': {
      const [project, dir] = args
      if (!project || !dir) {
        io.err('Usage: shiro plugin add <project> <folder>')
        return 2
      }
      const pkg = packageOf(await readPluginFolder(resolve(dir)))
      if (Array.isArray(pkg) || checkPlugin(pkg).some((p) => p.level === 'error')) {
        io.err('The plugin has errors. Run shiro plugin check first.')
        return 1
      }
      const fs = await open(project)
      const base = `.shiro/plugins/${pkg.manifest.id}`
      await fs.write(`${base}/shiro-plugin.json`, `${JSON.stringify(pkg.manifest, null, 2)}\n`)
      for (const [f, text] of Object.entries(pkg.files)) await fs.write(`${base}/${f}`, text)
      io.out(
        `Added ${pkg.manifest.name} to the project.${pkg.manifest.main ? ' Its script runs once each writer turns it on in Settings, Plugins.' : ''}`,
      )
      return 0
    }
    case 'dev':
    case 'publish': {
      const dir = args[0]
      if (!dir) {
        io.err(`Which folder? Usage: shiro plugin ${action} <folder>`)
        return 2
      }
      const pkg = packageOf(await readPluginFolder(resolve(dir)))
      if (Array.isArray(pkg) || checkPlugin(pkg).some((p) => p.level === 'error')) {
        io.err('The plugin has errors. Run shiro plugin check first.')
        return 1
      }
      const token = process.env.SHIRO_TOKEN
      if (action === 'dev') {
        // The desktop app's local server (Settings, Agents) takes the package and reloads it.
        const base = process.env.SHIRO_LOCAL ?? 'http://127.0.0.1:7341'
        if (!token) {
          io.err(
            'Set SHIRO_TOKEN to a token from Settings, Agents, local server, then run this again.',
          )
          return 2
        }
        const send = async () => {
          const files = await readPluginFolder(resolve(dir))
          const p = packageOf(files)
          if (Array.isArray(p)) return io.err(p.join('\n'))
          const r = await doFetch(`${base}/api/v1/plugins/dev`, {
            method: 'POST',
            headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
            body: JSON.stringify(p),
          }).catch(() => null)
          if (!r) return io.err('Shiro is not answering. Is the local server on?')
          // Shiro installs it only once the writer says yes in its own dialog (202 until then).
          const said = (await r.json().catch(() => ({}))) as { error?: string }
          if (r.status === 202)
            return io.out(
              `Waiting for you to approve ${p.manifest.name} in Shiro. Nothing of it runs until you choose Install there.`,
            )
          if (r.ok) return io.out(`Loaded ${p.manifest.name} into Shiro.`)
          io.err(said.error ?? `Shiro refused ${p.manifest.name} (${r.status}).`)
        }
        await send()
        if (process.env.SHIRO_ONCE) return 0
        const { watch } = await import('node:fs')
        let t: ReturnType<typeof setTimeout> | undefined
        watch(resolve(dir), { recursive: true }, () => {
          clearTimeout(t)
          t = setTimeout(() => void send(), 300)
        })
        io.out('Watching for changes. Press Ctrl+C to stop.')
        await new Promise(() => {})
        return 0
      }
      const api = process.env.SHIRO_API ?? 'https://api.meetshiro.com'
      if (!token) {
        io.err(
          'Publishing needs your Shiro account: set SHIRO_TOKEN, or install the folder in Shiro (Settings, Plugins) and choose Submit to the gallery.',
        )
        return 2
      }
      const headers = {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        // Which app is asking (core, sync/client.ts).
        'x-shiro-client': `cli/${VERSION}`,
      }
      const saved = await doFetch(`${api}/v1/plugins`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ manifest: pkg.manifest, files: pkg.files }),
      })
      if (!saved.ok) {
        io.err(`Shiro Cloud refused the plugin (${saved.status}).`)
        return 1
      }
      const lib = (await saved.json()) as { id: string }
      const sub = await doFetch(`${api}/v1/gallery/plugins`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ plugin: lib.id }),
      })
      if (!sub.ok) {
        io.err(`The gallery refused it (${sub.status}). Run shiro plugin check for the reasons.`)
        return 1
      }
      const r = (await sub.json()) as { listing: { status: string } }
      io.out(
        r.listing.status === 'pending'
          ? 'Submitted. A person on the Shiro team reads it before it is listed.'
          : 'Submitted. It is in the gallery.',
      )
      return 0
    }
    default:
      io.err('Usage: shiro plugin new|check|pack|add|dev|publish')
      return 2
  }
}
