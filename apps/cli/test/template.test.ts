import { readdirSync, readFileSync, statSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { zipTexts } from '@shiro/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { run } from '../src/run'
import { libraryFile } from '../src/template'

// `shiro template export` and `import` (docs/templates/README.md, “Sharing by file”): the app's
// Export template… and Import template…, on the desktop app's library file.

let dir = ''
const was = process.env.SHIRO_LIBRARY

function capture() {
  const out: string[] = []
  const err: string[] = []
  return { io: { out: (l: string) => out.push(l), err: (l: string) => err.push(l) }, out, err }
}

const tideBook = {
  manifest: {
    id: 'my.templates.tide-book',
    name: 'Tide book',
    version: '1.0.0',
    description: 'A book template.',
    author: 'Me',
    repository: 'https://meetshiro.com',
    permissions: [],
    templates: ['tide-book'],
    contributes: {},
  },
  files: {
    'tide-book/template.md':
      '---\ntemplate: book\nname: Tide book\nsubtemplates:\n  scenes: [storm]\n---\n',
    'tide-book/template.fr.md':
      '---\ntemplate: book\nname: Le livre des marées\nsubtemplates:\n  scenes: [storm]\n---\n',
    'tide-book/scenes/storm.md': '---\ntemplate: scene\nname: Storm\n---\n\n> What goes?\n',
  },
  origin: 'file',
  source: 'library',
  installedAt: '2026-11-13T00:00:00.000Z',
  enabled: true,
  offIn: [],
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'shiro-template-'))
  process.env.SHIRO_LIBRARY = join(dir, 'data', 'plugins.json')
  await mkdir(join(dir, 'data'))
  await writeFile(process.env.SHIRO_LIBRARY, JSON.stringify([tideBook]))
})
afterEach(async () => {
  if (was === undefined) delete process.env.SHIRO_LIBRARY
  else process.env.SHIRO_LIBRARY = was
  await rm(dir, { recursive: true, force: true })
})

const library = async () =>
  JSON.parse(await readFile(process.env.SHIRO_LIBRARY!, 'utf8')) as {
    manifest: { id: string; version: string }
    files: Record<string, string>
  }[]

describe('shiro template', () => {
  it('finds the desktop app’s library in its data folder', () => {
    expect(libraryFile({ XDG_DATA_HOME: '/data' })).toMatch(
      /com\.meetshiro\.app[\\/]plugins\.json$/,
    )
    expect(libraryFile({ SHIRO_LIBRARY: '/x/lib.json' })).toMatch(/lib\.json$/)
  })

  it('exports a template of the writer’s and imports it back, asking about the id', async () => {
    const c = capture()
    expect(await run(['template', 'export', 'tide-book', '--out', dir], c.io), c.err.join()).toBe(0)
    const file = join(dir, 'tide-book.shirotemplate')
    expect((await stat(file)).size).toBeGreaterThan(0)

    // The id is already there: it asks.
    const again = capture()
    expect(await run(['template', 'import', file], again.io)).toBe(1)
    expect(again.out.join('\n')).toContain('Tide book (book tide-book) is already yours.')
    expect(again.err.join('\n')).toMatch(/--replace, or --keep-both/)

    const both = capture()
    expect(await run(['template', 'import', file, '--keep-both'], both.io)).toBe(0)
    const lib = await library()
    expect(lib.map((p) => p.manifest.id)).toEqual([
      'my.templates.tide-book',
      'my.templates.tide-book-2',
    ])
    expect(lib[1]!.files['tide-book-2/template.md']).toContain("name: 'Tide book (copy)'")
    expect(lib[1]!.files['tide-book-2/scenes/storm.md']).toBe(
      tideBook.files['tide-book/scenes/storm.md'],
    )

    expect(await run(['template', 'import', file, '--replace'], capture().io)).toBe(0)
    expect((await library()).map((p) => p.manifest.version)).toEqual(['1.0.1', '1.0.0'])
  })

  it('imports a bare template file into My templates', async () => {
    const md = join(dir, 'harbour.md')
    await writeFile(md, '---\ntemplate: scene\nname: Harbour\n---\n\n> Who waits?\n')
    expect(await run(['template', 'import', md], capture().io)).toBe(0)
    const mine = (await library()).find((p) => p.manifest.id === 'my.templates.library')!
    expect(Object.keys(mine.files)).toEqual(['scenes/harbour.md'])
  })

  it('refuses a template with a problem, saying why, and leaves the library as it was', async () => {
    const md = join(dir, 'odd.md')
    await writeFile(md, '---\ntemplate: scene\nname: Odd\n---\n\n> For {{nobody}}?\n')
    const c = capture()
    expect(await run(['template', 'import', md], c.io)).toBe(1)
    expect(c.out.join('\n')).toMatch(/^error: scenes\/odd\.md: Only \{\{pov\}\}/m)
    expect((await library()).length).toBe(1)
  })

  describe('a template from another app (docs/templates/README.md, “Templates from other apps”)', () => {
    const fixtures = fileURLToPath(
      new URL('../../../packages/core/test/fixtures/apps/', import.meta.url),
    )
    /** A fixture folder as a zip: every file in them is text. */
    const zipped = (folder: string) => {
      const files: Record<string, string> = {}
      const walk = (at: string, rel: string) => {
        for (const name of readdirSync(at)) {
          const p = join(at, name)
          if (statSync(p).isDirectory()) walk(p, `${rel}${name}/`)
          else files[`${rel}${name}`] = readFileSync(p, 'utf8')
        }
      }
      walk(join(fixtures, folder), `${folder}/`)
      return zipTexts(files)
    }
    const take = async (name: string, data: Uint8Array | string) => {
      const at = join(dir, name)
      await writeFile(at, data)
      const c = capture()
      const code = await run(['template', 'import', at], c.io)
      return { code, out: c.out.join('\n'), err: c.err.join('\n') }
    }

    it('imports a .scrivtemplate as a book template, with its report', async () => {
      const r = await take('Mystery.scrivtemplate', zipped('Mystery.scriv'))
      expect(r.code).toBe(0)
      expect(r.out).toContain('From Scrivener:\n  2 chapters\n  3 scene titles')
      expect(r.out).toContain('  <$wc>: no Shiro variable says the same, left out')
      expect(r.out).toMatch(/Imported Mystery into My library as mystery\.$/)
      expect((await library()).map((p) => p.manifest.id)).toContain('my.templates.mystery')
    })

    it('asks on an id that is the writer’s', async () => {
      expect((await take('Mystery.scrivtemplate', zipped('Mystery.scriv'))).code).toBe(0)
      const again = await take('Mystery.scrivtemplate', zipped('Mystery.scriv'))
      expect(again.code).toBe(1)
      expect(again.out).toContain('Mystery (book mystery) is already yours.')
    })

    it('imports a Novelcrafter export and a codex .csv into My templates', async () => {
      expect((await take('Heist export.zip', zipped('Heist export'))).code).toBe(0)
      const csv = await take('bible.csv', readFileSync(join(fixtures, 'sudowrite-story-bible.csv')))
      expect(csv.out).toContain('From Sudowrite:\n  3 entry templates')
      const mine = (await library()).find((p) => p.manifest.id === 'my.templates.library')!
      expect(Object.keys(mine.files).sort()).toEqual([
        'entries/novelcrafter-character.md',
        'entries/novelcrafter-lore.md',
        'entries/novelcrafter-place.md',
        'entries/sudowrite-character.md',
        'entries/sudowrite-lore.md',
        'entries/sudowrite-place.md',
      ])
    })
  })

  it('says which templates are the writer’s when the id is none of them', async () => {
    const c = capture()
    expect(await run(['template', 'export', 'nope'], c.io)).toBe(1)
    expect(c.err.join('\n')).toMatch(/No template of yours is called nope\. Yours: tide-book\./)
  })
})

describe('shiro template share and unshare', () => {
  const env = { ...process.env }
  beforeEach(() => {
    process.env.SHIRO_TOKEN = 'tok'
    process.env.SHIRO_API = 'https://api.test'
  })
  afterEach(() => {
    for (const k of ['SHIRO_TOKEN', 'SHIRO_API'])
      if (env[k] === undefined) delete process.env[k]
      else process.env[k] = env[k]
  })

  /** Shiro Cloud's share routes, in memory. */
  function fakeCloud() {
    const links: { token: string; url: string; pluginId: string; listing: { semver: string } }[] =
      []
    const calls: { method: string; path: string; body?: { manifest: { version: string } } }[] = []
    const doFetch = (async (url: string, init: RequestInit = {}) => {
      const path = new URL(url).pathname
      const method = init.method ?? 'GET'
      const body = init.body ? JSON.parse(String(init.body)) : undefined
      calls.push({ method, path, body })
      if (method === 'GET') return Response.json(links)
      if (method === 'DELETE') {
        links.splice(0)
        return new Response(null, { status: 204 })
      }
      const link = {
        token: 'abcdefghijklmnopqrstuvwx',
        url: 'https://api.test/t/abcdefghijklmnopqrstuvwx',
        pluginId: body.manifest.id,
        listing: { semver: body.manifest.version },
      }
      links.splice(0, links.length, link)
      return Response.json(link, { status: method === 'POST' ? 201 : 200 })
    }) as unknown as typeof fetch
    return { doFetch, calls }
  }

  it('shares by link, then publishes a new version at the same link, then stops', async () => {
    const cloud = fakeCloud()
    const c = capture()
    expect(await run(['template', 'share', 'tide-book'], c.io, cloud.doFetch), c.err.join()).toBe(0)
    expect(c.out).toContain('https://api.test/t/abcdefghijklmnopqrstuvwx')
    expect(cloud.calls.map((x) => `${x.method} ${x.path}`)).toEqual([
      'GET /v1/template-shares',
      'POST /v1/template-shares',
    ])
    expect(await run(['template', 'share', 'tide-book'], c.io, cloud.doFetch)).toBe(0)
    const put = cloud.calls.at(-1)!
    expect(`${put.method} ${put.path}`).toBe('PUT /v1/template-shares/abcdefghijklmnopqrstuvwx')
    expect(put.body!.manifest.version).toBe('1.0.1')
    expect(await run(['template', 'unshare', 'tide-book'], c.io, cloud.doFetch)).toBe(0)
    expect(cloud.calls.at(-1)!.method).toBe('DELETE')
  })

  it('asks for a token, and names the templates when the id is not one', async () => {
    delete process.env.SHIRO_TOKEN
    const c = capture()
    expect(await run(['template', 'share', 'tide-book'], c.io, fakeCloud().doFetch)).toBe(2)
    expect(c.err.join()).toContain('SHIRO_TOKEN')
    expect(await run(['template', 'share', 'nope'], c.io, fakeCloud().doFetch)).toBe(1)
    expect(c.err.join()).toContain('Yours: tide-book')
  })
})
