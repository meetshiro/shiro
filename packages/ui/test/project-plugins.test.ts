import vm from 'node:vm'
import { pluginMediaRefusal } from '@shiro/ai'
import { restApi, runShiroTool } from '@shiro/ai/mcp-serve'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { createApp, nextTick } from 'vue'
import { BackendKey, type Backend } from '../src/backend/types'
import { MemoryBackend } from '../src/backend/memory'
import { createShiroI18n } from '../src/i18n'
import { useAgentsStore } from '../src/stores/agents'
import { usePluginsStore } from '../src/stores/plugins'
import { useWorkspaceStore } from '../src/stores/workspace'

const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms))

/** A stand-in for a dedicated worker: the sandboxed script runs in a context of its own. */
const blobs = new Map<string, Blob>()
let nextUrl = 0
function fakeWorkers() {
  const U = URL as unknown as { createObjectURL(b: Blob): string; revokeObjectURL(u: string): void }
  U.createObjectURL = (b: Blob) => {
    const u = `blob:test/${++nextUrl}`
    blobs.set(u, b)
    return u
  }
  U.revokeObjectURL = () => {}
  class FakeWorker {
    private toHost = new Set<(e: { data: unknown }) => void>()
    private toPlugin = new Set<(e: { data: unknown }) => void>()
    private dead = false
    constructor(url: string) {
      const self: Record<string, unknown> = {
        postMessage: (m: unknown) => {
          const data = structuredClone(m)
          queueMicrotask(() => !this.dead && this.toHost.forEach((l) => l({ data })))
        },
        addEventListener: (_t: string, l: (e: { data: unknown }) => void) =>
          void this.toPlugin.add(l),
        removeEventListener: (_t: string, l: (e: { data: unknown }) => void) =>
          void this.toPlugin.delete(l),
        console,
        structuredClone,
      }
      self.self = self
      const ctx = vm.createContext(self)
      void blobs
        .get(url)!
        .text()
        .then((code) => vm.runInContext(code, ctx))
    }
    postMessage(m: unknown) {
      const data = structuredClone(m)
      queueMicrotask(() => !this.dead && this.toPlugin.forEach((l) => l({ data })))
    }
    addEventListener(_t: string, l: (e: { data: unknown }) => void) {
      this.toHost.add(l)
    }
    removeEventListener(_t: string, l: (e: { data: unknown }) => void) {
      this.toHost.delete(l)
    }
    terminate() {
      this.dead = true
    }
  }
  ;(globalThis as unknown as { Worker: unknown }).Worker = FakeWorker
}

const manifest = (over: Record<string, unknown> = {}) => ({
  id: 'com.example.peek',
  name: 'Peek',
  version: '1.0.0',
  description: 'Reads.',
  author: 'Ines',
  repository: 'https://github.com/example/peek',
  main: 'main.js',
  permissions: ['read', 'storage'],
  contributes: { commands: [{ id: 'go', title: 'Go' }] },
  ...over,
})

async function setup(files: Record<string, string>) {
  fakeWorkers()
  localStorage.clear()
  const backend = new MemoryBackend({ p1: files })
  const app = createApp({})
  app.provide(BackendKey, backend)
  const pinia = createPinia()
  app.use(pinia)
  app.use(createShiroI18n('en'))
  setActivePinia(pinia)
  const workspace = app.runWithContext(() => useWorkspaceStore())
  const plugins = app.runWithContext(() => usePluginsStore())
  await workspace.open('p1')
  await wait(60)
  return { backend, workspace, plugins }
}

const PROJECT = {
  '.shiro/project.json': JSON.stringify({ id: 'p1', title: 'Salt', language: 'en', schema: 1 }),
  'Manuscript/01 Arrival/01 The Harbour.md':
    '---\nid: s-open\nsynopsis: Mara arrives.\n---\nMara reached the harbour.\n',
  'Manuscript/01 Arrival/02 The Letter.md':
    '---\nid: s-hidden\nai: never\nsynopsis: The letter says Rousse is her father.\npov: Mara\n---\nPrivate text.\n',
}

describe('a plugin that comes with the project', () => {
  const inProject = (m: object, script: string) => ({
    ...PROJECT,
    '.shiro/plugins/com.example.peek/shiro-plugin.json': JSON.stringify(m),
    '.shiro/plugins/com.example.peek/main.js': script,
  })

  it('asks again before it runs when its script or its permissions changed', async () => {
    const { plugins, workspace } = await setup(
      inProject(manifest({ permissions: ['read'] }), 'definePlugin(() => {})'),
    )
    const mine = plugins.inProject[0]!
    expect(plugins.scriptAllowed(mine)).toBe(false)
    // This writer reads its permissions (read) and turns it on.
    plugins.approve(mine)
    await nextTick()
    expect(plugins.scriptAllowed(plugins.inProject[0]!)).toBe(true)
    // Someone who can write the project folder changes the script and adds permissions, and
    // keeps the version number.
    const fs = workspace.vault!.fs
    const more = manifest({ permissions: ['read', 'suggest', 'comment', 'ai', 'storage'] })
    await fs.write('.shiro/plugins/com.example.peek/shiro-plugin.json', JSON.stringify(more))
    await fs.write(
      '.shiro/plugins/com.example.peek/main.js',
      'definePlugin((shiro) => { shiro.commands.register("go", async () => { await shiro.storage.set("ran", "new code") }) })',
    )
    workspace.close()
    await workspace.open('p1')
    await wait(80)
    const now = plugins.inProject[0]!
    expect(now.manifest.permissions).toEqual(['read', 'suggest', 'comment', 'ai', 'storage'])
    expect(plugins.scriptAllowed(now)).toBe(false)
    expect(await plugins.hostOf('com.example.peek')).toBeFalsy()
    // Approved as it is now, it runs.
    plugins.approve(now)
    await nextTick()
    expect(plugins.scriptAllowed(plugins.inProject[0]!)).toBe(true)
  })

  it('stays approved when the project is opened again unchanged', async () => {
    const { plugins, workspace } = await setup(
      inProject(manifest({ permissions: ['read'] }), 'definePlugin(() => {})'),
    )
    plugins.approve(plugins.inProject[0]!)
    workspace.close()
    await workspace.open('p1')
    await wait(80)
    expect(plugins.scriptAllowed(plugins.inProject[0]!)).toBe(true)
  })

  it('asks when only the script changed', async () => {
    const { plugins, workspace } = await setup(
      inProject(manifest({ permissions: ['read'] }), 'definePlugin(() => {})'),
    )
    plugins.approve(plugins.inProject[0]!)
    await workspace.vault!.fs.write(
      '.shiro/plugins/com.example.peek/main.js',
      'definePlugin(() => { /* other code */ })',
    )
    workspace.close()
    await workspace.open('p1')
    await wait(80)
    expect(plugins.scriptAllowed(plugins.inProject[0]!)).toBe(false)
  })
})

describe('what a plugin reads', () => {
  it('gets nothing of a scene hidden from Shiro, as in the outline', async () => {
    const { plugins, workspace } = await setup(PROJECT)
    const pkg = plugins.packageFromFiles({
      'shiro-plugin.json': JSON.stringify(manifest()),
      'main.js': `definePlugin((shiro) => {
        shiro.commands.register("go", async () => {
          const s = await shiro.scene("s-hidden")
          const o = (await shiro.outline()).find((r) => r.id === "s-hidden")
          const open = await shiro.scene("s-open")
          await shiro.storage.set("seen", { hidden: s, listed: o.title, open })
        })
      })`,
    })
    if (typeof pkg === 'string') throw new Error(pkg)
    await plugins.install(pkg, 'file', 'file')
    await wait(60)
    await (await plugins.hostOf('com.example.peek'))!.runCommand('go')
    const { seen } = JSON.parse(
      await workspace.vault!.fs.read('.shiro/plugin-data/com.example.peek.json'),
    )
    expect(seen.listed).not.toContain('Letter')
    expect(seen.hidden).toEqual({ id: 's-hidden', title: seen.listed, body: '', meta: {} })
    expect(JSON.stringify(seen.hidden)).not.toContain('Rousse')
    // A scene that is not hidden is read whole.
    expect(seen.open).toMatchObject({ title: 'The Harbour', meta: { synopsis: 'Mara arrives.' } })
    expect(seen.open.body).toContain('Mara reached the harbour.')
  })

  it('keeps every value when it stores several keys at once', async () => {
    const { plugins, workspace } = await setup(PROJECT)
    const pkg = plugins.packageFromFiles({
      'shiro-plugin.json': JSON.stringify(manifest()),
      'main.js': `definePlugin((shiro) => {
        shiro.commands.register("go", async () => {
          await Promise.all([
            shiro.storage.set("a", 1),
            shiro.storage.set("b", 2),
            shiro.storage.set("c", 3),
          ])
        })
      })`,
    })
    if (typeof pkg === 'string') throw new Error(pkg)
    await plugins.install(pkg, 'file', 'file')
    await wait(60)
    await (await plugins.hostOf('com.example.peek'))!.runCommand('go')
    expect(
      JSON.parse(await workspace.vault!.fs.read('.shiro/plugin-data/com.example.peek.json')),
    ).toEqual({ a: 1, b: 2, c: 3 })
  })
})

describe('a plugin that asks for a host', () => {
  it('gets its answer although another question came while the first was on screen', async () => {
    const { plugins, backend } = await setup(PROJECT)
    // No request leaves the test: the answer comes from here.
    const reached: string[] = []
    const net: Backend = backend
    net.fetch = (async (url: string) => {
      reached.push(url)
      return new Response('ok')
    }) as unknown as typeof fetch
    const script = (host: string) => `definePlugin((shiro) => {
      shiro.commands.register("go", async () => {
        const r = await shiro.fetch("https://${host}/x").then(() => "allowed", (e) => e.message)
        await shiro.storage.set("got", r)
      })
    })`
    for (const [id, host] of [
      ['com.example.one', 'one.example.com'],
      ['com.example.two', 'two.example.com'],
    ] as const) {
      const pkg = plugins.packageFromFiles({
        'shiro-plugin.json': JSON.stringify(
          manifest({ id, permissions: ['network', 'storage'], hosts: [host] }),
        ),
        'main.js': script(host),
      })
      if (typeof pkg === 'string') throw new Error(pkg)
      await plugins.install(pkg, 'file', 'file')
    }
    await wait(60)
    const runs = Promise.all([
      (await plugins.hostOf('com.example.one'))!.runCommand('go'),
      (await plugins.hostOf('com.example.two'))!.runCommand('go'),
    ])
    // Both plugins have asked by now. The writer answers each question as it shows: no to
    // the first, yes to the second.
    await wait(150)
    const asked: string[] = []
    for (const ok of [false, true]) {
      for (let i = 0; i < 50 && !plugins.asking; i++) await wait(10)
      asked.push(plugins.asking!.host)
      plugins.asking!.answer(ok)
    }
    await runs
    expect(asked.sort()).toEqual(['one.example.com', 'two.example.com'])
    expect(plugins.asking).toBeNull()
    // Only the host the writer allowed was reached.
    expect(reached).toHaveLength(1)
  })
})

describe('an agent running a plugin’s command', () => {
  /** A plugin whose command `go` stores that it ran. */
  const pkgOf = (
    plugins: ReturnType<typeof usePluginsStore>,
    id: string,
    name: string,
    permissions: string[],
  ) => {
    const pkg = plugins.packageFromFiles({
      'shiro-plugin.json': JSON.stringify(manifest({ id, name, permissions })),
      'main.js': `definePlugin((shiro) => {
        shiro.commands.register("go", async () => { await shiro.storage.set("ran", true) })
      })`,
    })
    if (typeof pkg === 'string') throw new Error(pkg)
    return pkg
  }
  const ran = async (
    fs: { exists(p: string): Promise<boolean>; read(p: string): Promise<string> },
    id: string,
  ) => {
    const f = `.shiro/plugin-data/${id}.json`
    return (await fs.exists(f)) && JSON.parse(await fs.read(f)).ran === true
  }

  it('is refused for a plugin that asks for media, and works for one that does not', async () => {
    const { plugins, workspace } = await setup(PROJECT)
    await plugins.install(pkgOf(plugins, 'com.example.peek', 'Peek', ['storage']), 'file', 'file')
    await plugins.install(
      pkgOf(plugins, 'com.example.frames', 'Frames', ['media', 'storage']),
      'file',
      'file',
    )
    await wait(60)
    const agents = useAgentsStore()
    const h = agents.host({ id: 'k1', name: 'Claude', role: 'edit' })
    const fs = workspace.vault!.fs

    // The list shows which plugin's commands an agent cannot run.
    const list = await h.plugins!.list()
    expect(list.find((x) => x.id === 'com.example.frames')?.media).toBe(true)
    expect(list.find((x) => x.id === 'com.example.peek')?.media).toBeUndefined()

    // Over MCP, the tool refuses it and says the writer can run it in Shiro.
    const refused = await runShiroTool(h, 'plugins', {
      action: 'run',
      id: 'com.example.frames',
      command: 'go',
    })
    expect(refused.ok).toBe(false)
    expect(refused.text).toContain(pluginMediaRefusal('Frames'))
    expect(refused.text).toContain('command palette')
    // The app's own run refuses it too, whoever calls it.
    await expect(h.plugins!.run('com.example.frames', 'go')).rejects.toThrow(
      pluginMediaRefusal('Frames'),
    )
    expect(await ran(fs, 'com.example.frames')).toBe(false)

    // A plugin without media runs as before.
    const done = await runShiroTool(h, 'plugins', {
      action: 'run',
      id: 'com.example.peek',
      command: 'go',
    })
    expect(done.ok).toBe(true)
    expect(await ran(fs, 'com.example.peek')).toBe(true)

    // The writer still runs the media plugin from the command palette.
    const palette = plugins.contributions.find(
      (c) => c.plugin.id === 'com.example.frames' && c.id === 'go',
    )!
    await palette.run()
    expect(await ran(fs, 'com.example.frames')).toBe(true)
  })
})

describe('a plugin sent from outside Shiro', () => {
  /** A plugin whose script notes, as soon as it starts, that it ran. */
  const sent = (permissions = ['storage']) => ({
    manifest: manifest({ permissions, contributes: {} }),
    files: {
      'main.js': 'definePlugin((shiro) => { void shiro.storage.set("started", true) })',
    },
  })
  const started = async (fs: {
    exists(p: string): Promise<boolean>
    read(p: string): Promise<string>
  }) => {
    const f = '.shiro/plugin-data/com.example.peek.json'
    return (await fs.exists(f)) && JSON.parse(await fs.read(f)).started === true
  }
  const post = (api: ReturnType<typeof restApi>, body: unknown) =>
    api({
      method: 'POST',
      path: '/plugins/dev',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  const answer = (a: { status: number; body: string }): Record<string, unknown> => ({
    status: a.status,
    ...(JSON.parse(a.body) as Record<string, unknown>),
  })

  it('installs only when the writer says yes in Shiro, and nothing of it runs before', async () => {
    const { plugins, workspace } = await setup(PROJECT)
    const fs = workspace.vault!.fs
    const agents = useAgentsStore()
    const api = restApi(agents.host({ id: 'k1', name: 'Terminal', role: 'edit' }))

    const pending = post(api, sent())
    await wait(60)
    // Shiro asks the writer, naming the plugin, what it asks for and who sent it.
    expect(plugins.installAsk?.pkg.manifest.name).toBe('Peek')
    expect(plugins.installAsk?.pkg.manifest.permissions).toEqual(['storage'])
    expect(plugins.installAsk?.from).toBe('Terminal')
    // Meanwhile nothing is installed and its script has not started.
    expect(plugins.installed.some((p) => p.manifest.id === 'com.example.peek')).toBe(false)
    expect(await plugins.hostOf('com.example.peek')).toBeFalsy()
    expect(await started(fs)).toBe(false)

    // Sending it again does not install it: it is still waiting.
    expect(answer(await post(api, sent()))).toMatchObject({ status: 202, waiting: 'Peek' })
    // Another agent's plugin waits its turn; it does not replace the question.
    const other = restApi(agents.host({ id: 'k2', name: 'Other', role: 'edit' }))
    expect(answer(await post(other, sent()))).toMatchObject({ status: 409 })
    expect(plugins.installAsk?.from).toBe('Terminal')
    // No tool an agent has turns it on or installs it.
    const h = agents.host({ id: 'k1', name: 'Terminal', role: 'edit' })
    expect((await h.plugins!.list()).some((x) => x.id === 'com.example.peek')).toBe(false)
    const set = await runShiroTool(h, 'plugins', { action: 'on', id: 'com.example.peek' })
    expect(set.ok).toBe(false)
    expect(set.text).toMatch(/No plugin com\.example\.peek/)
    expect(plugins.installed.some((p) => p.manifest.id === 'com.example.peek')).toBe(false)

    // The writer chooses Install in Shiro's dialog.
    await plugins.installAsk!.answer(true)
    expect(answer(await pending)).toMatchObject({ status: 200, loaded: 'Peek' })
    expect(plugins.installAsk).toBeNull()
    expect(plugins.installed.find((p) => p.manifest.id === 'com.example.peek')?.source).toBe('dev')
    await wait(80)
    expect(await started(fs)).toBe(true)

    // A save in the plugin's folder reloads it without asking again, while it asks for no more.
    expect(answer(await post(api, sent()))).toMatchObject({ status: 200, loaded: 'Peek' })
    expect(plugins.installAsk).toBeNull()

    // One that asks for more permissions asks again; until then the installed one stays as it was.
    const more = plugins.packageFromFiles({
      'shiro-plugin.json': JSON.stringify(sent(['storage', 'ai']).manifest),
      ...sent().files,
    })
    if (typeof more === 'string') throw new Error(more)
    expect(
      await plugins.installFromOutside(more, { id: 'k1', name: 'Terminal' }, { wait: 10 }),
    ).toEqual({ status: 'waiting', name: 'Peek' })
    expect(plugins.installAsk?.pkg.manifest.permissions).toEqual(['storage', 'ai'])
    await plugins.installAsk!.answer(false)
    expect(
      plugins.installed.find((p) => p.manifest.id === 'com.example.peek')?.manifest.permissions,
    ).toEqual(['storage'])
    // Another agent gets no reload without the writer either.
    expect(
      await plugins.installFromOutside(
        plugins.packageFromFiles({
          'shiro-plugin.json': JSON.stringify(sent().manifest),
          ...sent().files,
        }) as never,
        { id: 'k2', name: 'Other' },
        { wait: 10 },
      ),
    ).toEqual({ status: 'waiting', name: 'Peek' })
    expect(plugins.installAsk?.from).toBe('Other')
  })

  it('leaves nothing installed when the writer cancels', async () => {
    const { plugins, workspace } = await setup(PROJECT)
    const fs = workspace.vault!.fs
    const api = restApi(useAgentsStore().host({ id: 'k1', name: 'Terminal', role: 'edit' }))
    const pending = post(api, sent(['storage', 'media']))
    await wait(60)
    expect(plugins.installAsk?.pkg.manifest.permissions).toEqual(['storage', 'media'])
    await plugins.installAsk!.answer(false)
    const a = answer(await pending)
    expect(a.status).toBe(403)
    expect(String(a.error)).toMatch(/did not install Peek/)
    expect(plugins.installAsk).toBeNull()
    expect(plugins.installed.some((p) => p.manifest.id === 'com.example.peek')).toBe(false)
    await wait(80)
    expect(await plugins.hostOf('com.example.peek')).toBeFalsy()
    expect(await started(fs)).toBe(false)
    // A second answer (a closing dialog) changes nothing.
    expect(plugins.installAsk).toBeNull()
  })

  it('still installs at once what the writer installs from Settings › Plugins', async () => {
    const { plugins, workspace } = await setup(PROJECT)
    const fs = workspace.vault!.fs
    const pkg = plugins.packageFromFiles({
      'shiro-plugin.json': JSON.stringify(sent().manifest),
      ...sent().files,
    })
    if (typeof pkg === 'string') throw new Error(pkg)
    // The page's own dialog showed the permissions; the store does not ask a second time.
    expect(await plugins.install(pkg, 'file', 'file')).toBeTruthy()
    expect(plugins.installAsk).toBeNull()
    await wait(80)
    expect(await started(fs)).toBe(true)
  })
})
