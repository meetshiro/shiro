import type { PluginPackage } from '@shiro/sdk'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, nextTick, reactive } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import { useTemplateLibrary } from '../src/components/templates/templateLibrary'
import { shareLines } from '../src/extras/catalogue'
import { createShiroI18n } from '../src/i18n'
import { usePluginsStore } from '../src/stores/plugins'
import { shareToken, useTemplateSharesStore } from '../src/stores/templateShares'

// Sharing a template by link (docs/templates/README.md, “Sharing by link”), with Shiro Cloud's API
// mocked: the menu's Share link, Update shared template and Stop sharing, and taking a shared
// template into My library as an import that then follows the link (4.9).

const flush = async () => {
  for (let i = 0; i < 8; i++) {
    await nextTick()
    await new Promise((r) => setTimeout(r, 0))
  }
}

const tideBook = (version = '1.0.0'): PluginPackage => ({
  manifest: {
    id: 'my.templates.tide-book',
    name: 'Tide book',
    version,
    description: 'A book by the sea.',
    author: 'Ines',
    repository: 'https://meetshiro.com',
    permissions: [],
    templates: ['tide-book'],
    contributes: {},
  },
  files: {
    'tide-book/template.md':
      '---\ntemplate: book\nname: "Tide book"\nfiction: true\nsubtemplates:\n  scenes: [storm]\n---\n',
    'tide-book/scenes/storm.md': '---\ntemplate: scene\nname: Storm\n---\n\n> What does it take?\n',
  },
})

function fakeCloud() {
  const state = reactive({ account: { id: 'u1', name: 'Ines' } as unknown })
  let n = 0
  const link = (token: string, pluginId: string, version: number, semver: string) => ({
    token,
    url: `https://api.test/t/${token}`,
    pluginId,
    listing: { id: `L-${token}`, version, hash: `h${version}`, semver },
  })
  const api = {
    plugins: vi.fn(async () => []),
    savePlugin: vi.fn(async (p: { manifest: { id: string } }) => ({ id: `c-${p.manifest.id}` })),
    deletePlugin: vi.fn(async () => {}),
    listingVersions: vi.fn(async () => []),
    templateShares: vi.fn(async () => []),
    shareTemplate: vi.fn(async (p: { manifest: { id: string; version: string } }) =>
      link(`tok${++n}abcdefghijklmnop`, p.manifest.id, 1, p.manifest.version),
    ),
    updateTemplateShare: vi.fn(
      async (token: string, p: { manifest: { id: string; version: string } }) =>
        link(token, p.manifest.id, 2, p.manifest.version),
    ),
    stopTemplateShare: vi.fn(async () => {}),
    templateShare: vi.fn(),
  }
  return { state, reachable: true, api }
}

async function setup() {
  localStorage.clear()
  const cloud = fakeCloud()
  const backend = Object.assign(new MemoryBackend({}), { cloud }) as unknown as Backend
  let library!: ReturnType<typeof useTemplateLibrary>
  const app = createApp(
    defineComponent({
      setup() {
        library = useTemplateLibrary()
        return () => null
      },
    }),
  )
  app.provide(BackendKey, backend)
  const pinia = createPinia()
  app.use(pinia)
  app.use(createShiroI18n('en'))
  setActivePinia(pinia)
  app.mount(document.createElement('div'))
  const plugins = app.runWithContext(() => usePluginsStore())
  const shares = app.runWithContext(() => useTemplateSharesStore())
  await flush()
  return { cloud, plugins, shares, library }
}

describe('what a shared template brings', () => {
  it('lists its cast, notes, kinds, styles and editions in the writer’s language', () => {
    const b = {
      cast: [{ id: 'keeper', name: 'Keeper', nameFr: 'Gardienne' }],
      notes: [],
      kinds: [{ id: 'lighthouse', name: 'Lighthouse' }],
      styles: [],
      editions: [{ id: 'store-ebook', name: 'Store ebook' }],
      presets: [],
    }
    expect(shareLines(b, 'fr')).toEqual([
      { list: 'cast', names: ['Gardienne'] },
      { list: 'kinds', names: ['Lighthouse'] },
      { list: 'editions', names: ['Store ebook'] },
    ])
    expect(shareLines(undefined, 'en')).toEqual([])
  })
})

describe('a share link', () => {
  it('is read from the link or its token alone', () => {
    expect(shareToken('https://api.meetshiro.com/t/YpDivG4gHO0t0yBB2ydJ5Ah-')).toBe(
      'YpDivG4gHO0t0yBB2ydJ5Ah-',
    )
    expect(shareToken('  YpDivG4gHO0t0yBB2ydJ5Ah-  ')).toBe('YpDivG4gHO0t0yBB2ydJ5Ah-')
    expect(shareToken('https://example.com/plugins')).toBeNull()
    expect(shareToken('short')).toBeNull()
  })
})

describe('sharing a template of the writer’s', () => {
  it('shares it, updates it one version on at the same link, and stops it', async () => {
    const { cloud, plugins, shares } = await setup()
    await plugins.changeTemplates({ put: [tideBook()], remove: [] })
    expect(shares.linkOf('book', 'tide-book')).toBeNull()

    const r = await shares.share('book', 'tide-book')
    expect(r.ok).toBe(true)
    expect(cloud.api.shareTemplate).toHaveBeenCalledWith(
      expect.objectContaining({
        manifest: expect.objectContaining({ id: 'my.templates.tide-book' }),
      }),
    )
    const link = shares.linkOf('book', 'tide-book')!
    expect(link.url).toMatch(/^https:\/\/api\.test\/t\//)

    const u = await shares.update('book', 'tide-book')
    expect(u.ok && u.link.token).toBe(link.token)
    const [token, sent] = cloud.api.updateTemplateShare.mock.calls[0]!
    expect(token).toBe(link.token)
    expect(sent.manifest.version).toBe('1.0.1')
    // The writer's own copy takes the new version too.
    expect(plugins.myTemplatePlugins[0]!.manifest.version).toBe('1.0.1')

    await shares.stop('book', 'tide-book')
    expect(cloud.api.stopTemplateShare).toHaveBeenCalledWith(link.token)
    expect(shares.linkOf('book', 'tide-book')).toBeNull()
  })

  it('shares an item template under a link of its own kind', async () => {
    const { cloud, plugins, shares } = await setup()
    await plugins.saveLibraryTemplate('scene', 'storm', '---\ntemplate: scene\nname: Storm\n---\n')
    expect((await shares.share('scene', 'storm')).ok).toBe(true)
    expect(cloud.api.shareTemplate.mock.calls[0]![0].manifest.id).toBe('my.templates.scene.storm')
  })

  it('says why a template is refused, and sends nothing', async () => {
    const { cloud, plugins, shares } = await setup()
    const p = tideBook()
    p.files['tide-book/template.md'] = p.files['tide-book/template.md']!.replace(
      'fiction: true',
      'icon: anchor',
    )
    await plugins.changeTemplates({ put: [p], remove: [] })
    const r = await shares.share('book', 'tide-book')
    expect(r.ok).toBe(false)
    expect(cloud.api.shareTemplate).not.toHaveBeenCalled()
  })
})

describe('taking a shared template', () => {
  const preview = (version = '1.0.3') => ({
    listing: { id: 'L1', version: 4, hash: 'h4' } as never,
    manifest: tideBook(version).manifest as unknown as Record<string, unknown>,
    files: tideBook().files,
  })

  it('lands in My library as an import, at the link’s version, and follows the link', async () => {
    const { cloud, plugins, library } = await setup()
    const r = await library.takeShared(preview())
    expect(r).toMatchObject({ done: true, names: ['Tide book'] })
    const p = plugins.installed.find((x) => x.manifest.id === 'my.templates.tide-book')!
    expect(p).toMatchObject({ origin: 'gallery', listing: { id: 'L1', version: 4, hash: 'h4' } })
    expect(p.manifest.version).toBe('1.0.3')
    expect(cloud.api.savePlugin).toHaveBeenLastCalledWith(
      expect.objectContaining({ installed: { listing: 'L1', version: 4, hash: 'h4' } }),
    )
    // Still the writer's own: it is in My library.
    expect(plugins.myTemplatePlugins.map((x) => x.manifest.id)).toContain('my.templates.tide-book')
  })

  it('asks Replace or Keep both on an id the writer has; a copy kept follows nothing', async () => {
    const { plugins, library } = await setup()
    await plugins.changeTemplates({ put: [tideBook('2.0.0')], remove: [] })
    const r = await library.takeShared(preview())
    if (r.done || !('clashes' in r)) throw new Error('no clash')
    expect(r.clashes).toEqual([{ kind: 'book', id: 'tide-book', name: 'Tide book' }])
    await r.resolve('both')
    const copy = plugins.installed.find((x) => x.manifest.id === 'my.templates.tide-book-2')!
    expect(copy.listing).toBeUndefined()
    expect(
      plugins.installed.find((x) => x.manifest.id === 'my.templates.tide-book')!.listing,
    ).toBeUndefined()
  })

  it('refuses one the checks refuse, as an import is refused', async () => {
    const { plugins, library } = await setup()
    const p = preview()
    p.files = { ...p.files, 'main.js': 'definePlugin(() => {})' }
    p.manifest = { ...p.manifest, main: 'main.js', permissions: ['read'] }
    const r = await library.takeShared(p)
    expect(r.done).toBe(false)
    expect('problems' in r && r.problems.length).toBeGreaterThan(0)
    expect(plugins.installed).toEqual([])
  })
})
