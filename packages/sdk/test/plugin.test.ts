import { MessageChannel } from 'node:worker_threads'
import { describe, expect, it, vi } from 'vitest'
import {
  createPluginHost,
  definePlugin,
  checkPackage,
  hostAllowed,
  loadPackage,
  needsReview,
  parseManifest,
  pluginCategories,
  pluginLayers,
  runsCode,
  scriptOf,
  sandboxScript,
  ShiroClient,
  type HostServices,
  type PluginManifest,
  type Port,
  type UiNode,
} from '../src'

const base = {
  id: 'com.example.word-cloud',
  name: 'Word cloud',
  version: '0.1.0',
  description: 'The words you use most.',
  author: 'Ines',
  repository: 'https://github.com/example/word-cloud',
  main: 'main.js',
}

function manifest(over: Partial<PluginManifest> = {}): PluginManifest {
  const r = parseManifest({
    ...base,
    permissions: ['read', 'suggest'],
    contributes: {
      commands: [{ id: 'top-words', title: 'Top words', titleFr: 'Mots fréquents' }],
      exporters: [{ id: 'csv', title: 'Word list', extension: 'csv', mime: 'text/csv' }],
    },
    ...over,
  })
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return r.manifest
}

/** Node's MessagePort speaks `on('message')`; the SDK expects the browser's event API. */
function ports(): [Port, Port] {
  const { port1, port2 } = new MessageChannel()
  const wrap = (p: typeof port1): Port => {
    const map = new Map<unknown, (d: unknown) => void>()
    return {
      postMessage: (m) => p.postMessage(m),
      addEventListener: (_t, l) => {
        const f = (data: unknown) => l({ data })
        map.set(l, f)
        p.on('message', f)
      },
      removeEventListener: (_t, l) => {
        p.off('message', map.get(l)!)
        p.close()
      },
    }
  }
  return [wrap(port1), wrap(port2)]
}

function services(over: Partial<HostServices> = {}): HostServices {
  return {
    project: async () => ({
      id: 'p',
      title: 'Tide',
      type: 'novel',
      language: 'en',
      words: 3,
      scenes: 1,
    }),
    outline: async () => [
      {
        id: 's1',
        title: 'Arrival',
        chapter: 'One',
        chapterId: 'c1',
        n: 1,
        words: 3,
        locked: false,
      },
    ],
    scene: async (id) => ({ id, title: 'Arrival', body: 'the sea the sea', meta: {} }),
    suggest: async () => 'proposal-1',
    fetch: async () => ({ status: 200, headers: {}, body: 'ok' }),
    ai: async () => 'An answer',
    notify: async () => {},
    approveHost: async () => true,
    ...over,
  }
}

describe('manifest', () => {
  it('accepts a complete manifest', () => {
    expect(manifest().contributes.commands![0]!.titleFr).toBe('Mots fréquents')
  })

  it('lists every problem at once', () => {
    const r = parseManifest({
      id: 'Bad Id',
      version: '1',
      main: '../escape.js',
      permissions: ['read', 'root', 'network'],
      contributes: { exporters: [{ id: 'x', title: 'X', extension: '.csv', mime: 'csv' }] },
    })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.errors).toEqual(
      expect.arrayContaining([
        '"id" is not valid: Bad Id',
        '"version" is not valid: 1',
        '"main" must be a .js file inside the plugin: ../escape.js',
        '"name" is required',
        'Unknown permission: root',
        'The network permission needs the hosts the plugin will reach',
        'Exporter "x" needs an extension like "fdx"',
      ]),
    )
  })

  it('matches hosts exactly or by subdomain', () => {
    expect(hostAllowed(['api.example.com'], 'api.example.com')).toBe(true)
    expect(hostAllowed(['api.example.com'], 'evil.com')).toBe(false)
    expect(hostAllowed(['*.example.com'], 'a.example.com')).toBe(true)
    expect(hostAllowed(['*.example.com'], 'example.com')).toBe(false)
    expect(hostAllowed(['*.example.com'], 'badexample.com')).toBe(false)
  })
})

describe('plugins and the host', () => {
  it('runs a command that reads the book and suggests a change', async () => {
    const [host, plugin] = ports()
    const s = services({ suggest: vi.fn(async () => 'proposal-7') })
    const h = createPluginHost(manifest(), host, s)
    let answer = ''
    definePlugin((shiro) => {
      shiro.commands.register('top-words', async () => {
        const [first] = await shiro.outline()
        const scene = await shiro.scene(first!.id)
        const r = await shiro.suggest([{ scene: scene.id, find: 'the sea', replace: 'the tide' }])
        answer = r.proposal
      })
    }, plugin)
    await h.ready
    expect(h.registered).toMatchObject({ commands: ['top-words'], exporters: [], tools: [] })
    await h.runCommand('top-words')
    expect(answer).toBe('proposal-7')
    expect(s.suggest).toHaveBeenCalledWith(expect.objectContaining({ id: base.id }), [
      { scene: 's1', find: 'the sea', replace: 'the tide' },
    ])
    h.stop()
  })

  it('refuses what the manifest did not ask for', async () => {
    const [host, plugin] = ports()
    const h = createPluginHost(manifest({ permissions: ['read'] }), host, services())
    const errors: string[] = []
    definePlugin((shiro) => {
      shiro.commands.register('top-words', async () => {
        for (const f of [
          () => shiro.suggest([{ scene: 's1', find: 'a', replace: 'b' }]),
          () => shiro.ai('Hello'),
          () => shiro.fetch('https://api.example.com'),
        ])
          await f().catch((e: Error) => errors.push(e.message))
      })
      // Not declared in the manifest: ignored.
      shiro.commands.register('sneaky', () => {})
    }, plugin)
    await h.ready
    expect(h.registered!.commands).toEqual(['top-words'])
    await expect(h.runCommand('sneaky')).rejects.toThrow('No command sneaky')
    await h.runCommand('top-words')
    expect(errors).toEqual([
      'Word cloud did not ask for the suggest permission',
      'Word cloud did not ask for the ai permission',
      'Word cloud did not ask for the network permission',
    ])
    h.stop()
  })

  it('reaches only listed hosts over https, once the writer allows each', async () => {
    const [host, plugin] = ports()
    const approveHost = vi.fn(async (_p: PluginManifest, h: string) => h === 'api.example.com')
    const fetch = vi.fn(async () => ({ status: 200, headers: {}, body: 'ok' }))
    const h = createPluginHost(
      manifest({
        permissions: ['network'],
        hosts: ['api.example.com', 'cdn.example.com'],
        contributes: { commands: [{ id: 'go', title: 'Go' }] },
      }),
      host,
      services({ approveHost, fetch }),
    )
    const seen: string[] = []
    definePlugin((shiro) => {
      shiro.commands.register('go', async () => {
        for (const u of [
          'https://api.example.com/a',
          'https://api.example.com/b',
          'http://api.example.com/c',
          'https://evil.example/d',
          'https://cdn.example.com/e',
        ])
          seen.push(
            await shiro.fetch(u).then(
              (r) => r.body,
              (e: Error) => e.message,
            ),
          )
      })
    }, plugin)
    await h.runCommand('go')
    expect(seen).toEqual([
      'ok',
      'ok',
      'Plugins reach the network over https only',
      'evil.example is not in Word cloud’s manifest',
      'The writer did not allow cdn.example.com',
    ])
    expect(approveHost).toHaveBeenCalledTimes(2)
    expect(fetch).toHaveBeenCalledTimes(2)
    h.stop()
  })

  it('asks the writer once for requests to a new host that start together', async () => {
    const [host, plugin] = ports()
    let answer: (ok: boolean) => void = () => {}
    const approveHost = vi.fn(() => new Promise<boolean>((resolve) => (answer = resolve)))
    const fetch = vi.fn(async (url: string) => ({ status: 200, headers: {}, body: url }))
    const h = createPluginHost(
      manifest({
        permissions: ['network'],
        hosts: ['api.example.com'],
        contributes: { commands: [{ id: 'go', title: 'Go' }] },
      }),
      host,
      services({ approveHost, fetch }),
    )
    let seen: string[] = []
    definePlugin((shiro) => {
      shiro.commands.register('go', async () => {
        seen = await Promise.all(
          ['https://api.example.com/a', 'https://api.example.com/b'].map((u) =>
            shiro.fetch(u).then((r) => r.body),
          ),
        )
      })
    }, plugin)
    const run = h.runCommand('go')
    await new Promise((r) => setTimeout(r, 20))
    expect(approveHost).toHaveBeenCalledTimes(1)
    answer(true)
    await run
    expect(seen).toEqual(['https://api.example.com/a', 'https://api.example.com/b'])
    h.stop()
  })

  it('fails a call to a script that never got ready, in time, and pauses it after three', async () => {
    vi.useFakeTimers()
    try {
      // A worker whose script threw before `definePlugin`: it posts nothing, ever.
      const dead = { postMessage() {}, addEventListener() {}, removeEventListener() {} }
      const onPaused = vi.fn()
      const h = createPluginHost(manifest(), dead, services(), { onPaused })
      const ends: string[] = []
      for (let i = 0; i < 3; i++) {
        const run = h.runCommand('top-words').then(
          () => 'answered',
          (e: Error) => e.message,
        )
        await vi.advanceTimersByTimeAsync(31_000)
        ends.push(await run)
      }
      expect(ends).toEqual(Array(3).fill('Word cloud did not answer in time'))
      expect(onPaused).toHaveBeenCalledTimes(1)
      expect(h.paused).toBe(true)
      h.stop()
    } finally {
      vi.useRealTimers()
    }
  })

  it('runs an exporter and returns its file', async () => {
    const [host, plugin] = ports()
    const h = createPluginHost(manifest(), host, services())
    definePlugin((shiro) => {
      shiro.exporters.register('csv', async () => {
        const s = await shiro.scene('s1')
        const counts = new Map<string, number>()
        for (const w of s.body.split(/\s+/)) counts.set(w, (counts.get(w) ?? 0) + 1)
        return { data: [...counts].map(([w, n]) => `${w},${n}`).join('\n') }
      })
    }, plugin)
    expect(await h.runExporter('csv')).toEqual({ data: 'the,2\nsea,2' })
    h.stop()
  })
})

describe('API client', () => {
  it('sends the token and reports errors', async () => {
    const calls: [string, RequestInit][] = []
    const client = new ShiroClient({
      token: 't1',
      base: 'http://127.0.0.1:7341/api/v1/',
      fetch: async (url, init) => {
        calls.push([String(url), init!])
        return String(url).endsWith('/tools/nope')
          ? new Response(JSON.stringify({ error: 'Unknown tool' }), { status: 400 })
          : new Response(JSON.stringify({ text: 'done' }), { status: 200 })
      },
    })
    expect(await client.tool('count', { scope: 'book' })).toEqual({ text: 'done' })
    expect(calls[0]![0]).toBe('http://127.0.0.1:7341/api/v1/tools/count')
    expect((calls[0]![1].headers as Record<string, string>).authorization).toBe('Bearer t1')
    expect(calls[0]![1].body).toBe('{"scope":"book"}')
    await expect(client.tool('nope')).rejects.toMatchObject({
      status: 400,
      message: 'Unknown tool',
    })
  })
})

describe('plugin packages', () => {
  const url = 'https://example.com/word-cloud/shiro-plugin.json'

  it('installs from a link: the manifest, then every file it names', async () => {
    const files: Record<string, unknown> = {
      [url]: {
        ...base,
        id: 'com.example.word-cloud',
        permissions: ['read'],
        main: 'dist/main.js',
        actions: ['actions/noir.md'],
        contributes: { commands: [{ id: 'top-words', title: 'Top words' }] },
      },
      'https://example.com/word-cloud/dist/main.js': 'console.log("</script>")',
      'https://example.com/word-cloud/actions/noir.md': '---\nid: noir\n---\n',
    }
    const f = (async (u: string) => {
      const v = files[u]
      if (v === undefined) return new Response('', { status: 404 })
      return typeof v === 'string' ? new Response(v) : Response.json(v)
    }) as unknown as typeof fetch
    const p = await loadPackage(url, f, 'com.example.word-cloud')
    expect(Object.keys(p.files).sort()).toEqual(['actions/noir.md', 'dist/main.js'])
    expect(pluginLayers(p.manifest)).toEqual(['actions', 'script'])
    await expect(loadPackage(url, f, 'com.other.plugin')).rejects.toThrow('another plugin')
    await expect(loadPackage('http://example.com/x.json', f)).rejects.toThrow('https only')

    const code = scriptOf(p)!
    const src = sandboxScript(code)
    expect(src).toContain('"fetch"')
    expect(src.endsWith(code)).toBe(true)
  })

  it('takes every way to the network away before the plugin’s code starts', async () => {
    const vm = await import('node:vm')
    const here = () => undefined
    const navigator = { language: 'en', storage: {}, locks: {}, sendBeacon: here }
    const self: Record<string, unknown> = {
      fetch: here,
      XMLHttpRequest: here,
      WebSocket: here,
      WebSocketStream: here,
      EventSource: here,
      FontFace: here,
      fonts: {},
      indexedDB: {},
      navigator,
      postMessage: here,
      addEventListener: here,
    }
    self.self = self
    self.globalThis = self
    const seen = `globalThis.left = Object.fromEntries([
      'fetch', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream', 'EventSource', 'FontFace', 'fonts', 'indexedDB',
    ].map((k) => [k, typeof self[k]]).concat([
      ['navigator.storage', typeof navigator.storage], ['navigator.locks', typeof navigator.locks],
      ['navigator.sendBeacon', typeof navigator.sendBeacon], ['navigator.language', navigator.language],
      ['postMessage', typeof postMessage],
    ]))`
    vm.runInContext(sandboxScript(seen), vm.createContext(self))
    expect(self.left).toEqual({
      fetch: 'undefined',
      XMLHttpRequest: 'undefined',
      WebSocket: 'undefined',
      WebSocketStream: 'undefined',
      EventSource: 'undefined',
      FontFace: 'undefined',
      fonts: 'undefined',
      indexedDB: 'undefined',
      'navigator.storage': 'undefined',
      'navigator.locks': 'undefined',
      'navigator.sendBeacon': 'undefined',
      // What a plugin may read, and how it talks to Shiro, stay.
      'navigator.language': 'en',
      postMessage: 'function',
    })
  })

  it('takes a plugin of skills and actions with no script, and says what needs a review', () => {
    const r = parseManifest({
      ...base,
      main: undefined,
      skills: ['skills/noir'],
      actions: ['actions/noir.md'],
      permissions: [],
      contributes: {},
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(pluginCategories(r.manifest)).toEqual(['skills', 'actions'])
    expect(needsReview(r.manifest)).toBe(false)
    expect(runsCode(r.manifest)).toBe(false)
    const ui = parseManifest({
      ...base,
      permissions: ['read', 'ui'],
      contributes: { panels: [{ id: 'map', title: 'Map', location: 'view', html: 'map.html' }] },
    })
    expect(ui.ok && needsReview(ui.manifest)).toBe(true)
  })

  it('names what each contribution needs', () => {
    const r = parseManifest({
      ...base,
      main: undefined,
      permissions: [],
      contributes: {
        tools: [{ id: 'look', title: 'Look' }],
        panels: [{ id: 'p', title: 'P', location: 'moon' }],
        connectors: [{ id: 'z', title: 'Zotero', url: 'http://localhost' }],
      },
    })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.errors).toEqual(
      expect.arrayContaining([
        'Tool "look" needs a description for the model',
        'Panel "p" needs a location: side, view, sheet, dialog, board',
        'Connector "z" must use an https url',
      ]),
    )
    expect(checkPackage({ manifest: manifest(), files: {} })).toEqual([
      'The manifest names main.js, which is missing',
    ])
  })
})

describe('the full plugin API', () => {
  const full = (over: Record<string, unknown> = {}) =>
    manifest({
      permissions: ['read', 'suggest', 'comment', 'ai', 'storage', 'ui'],
      contributes: {
        analyzers: [{ id: 'adverbs', title: 'Adverbs' }],
        variables: [{ id: 'glossary', title: 'Glossary' }],
        tools: [
          { id: 'lookup', title: 'Look up', description: 'Looks up a word.', readOnly: true },
        ],
        panels: [{ id: 'casebook', title: 'Casebook', location: 'side' }],
      },
      ...over,
    } as Partial<PluginManifest>)

  it('runs analyzers, variables, tools and component panels, and streams AI text', async () => {
    const [host, plugin] = ports()
    const kept: Record<string, unknown> = {}
    const s = services({
      ai: vi.fn(async (_p, o) => {
        o.onText?.('Hal')
        o.onText?.('Half')
        return 'Half'
      }),
      comments: async () => [],
      storageGet: async (_m, k) => kept[k],
      storageSet: async (_m, k, v) => void (kept[k] = v),
    })
    const h = createPluginHost(full(), host, s)
    const streamed: string[] = []
    let clicked = 0
    definePlugin((shiro) => {
      shiro.analyzers.register('adverbs', async (place) => [
        { scene: place.scene!, quote: 'quickly', note: 'An adverb.' },
      ])
      shiro.variables.register('glossary', async () => {
        await shiro.storage.set('terms', ['tide'])
        return `Terms: ${((await shiro.storage.get<string[]>('terms')) ?? []).join(', ')}`
      })
      shiro.tools.register('lookup', async (input) => {
        const t = await shiro.ai.stream({ kind: 'analyze', prompt: String(input) }, (x) =>
          streamed.push(x),
        )
        return { word: input, meaning: t }
      })
      shiro.panels.register('casebook', (ui) =>
        ui.list({ items: [ui.item({ title: 'Rousse', run: () => void clicked++ })] }),
      )
    }, plugin)
    await h.ready
    expect(await h.runAnalyzer('adverbs', { scene: 's1' })).toEqual([
      { scene: 's1', quote: 'quickly', note: 'An adverb.' },
    ])
    expect(await h.variable('glossary')).toBe('Terms: tide')
    expect(await h.runTool('lookup', 'tide')).toEqual({ word: 'tide', meaning: 'Half' })
    await vi.waitFor(() => expect(streamed).toEqual(['Hal', 'Half']))
    const tree = (await h.renderPanel('casebook')) as Extract<UiNode, { type: 'list' }>
    const item = tree.items[0] as Extract<UiNode, { type: 'item' }>
    expect(item.title).toBe('Rousse')
    await h.panelAction('casebook', item.action!)
    expect(clicked).toBe(1)
    h.stop()
  })

  it('keeps a plugin’s store under 1 MB', async () => {
    const [host, plugin] = ports()
    const h = createPluginHost(full(), host, services({ storageSet: async () => {} }))
    definePlugin((shiro) => {
      shiro.variables.register('glossary', async () => {
        await shiro.storage.set('big', 'x'.repeat(1_100_000))
        return ''
      })
    }, plugin)
    await h.ready
    await expect(h.variable('glossary')).rejects.toThrow('at most 1 MB')
    h.stop()
  })

  it('pauses a plugin that keeps failing', async () => {
    // Only calls that never answer, so the short timeout fails each one however busy the machine.
    const [host, plugin] = ports()
    const paused = vi.fn()
    const h = createPluginHost(full(), host, services(), { timeout: 50, onPaused: paused })
    definePlugin((shiro) => {
      shiro.tools.register('lookup', () => new Promise(() => {}))
    }, plugin)
    await h.ready
    await expect(h.runTool('lookup', 1)).rejects.toThrow('did not answer in time')
    await expect(h.runTool('lookup', 2)).rejects.toThrow('did not answer in time')
    expect(paused).not.toHaveBeenCalled()
    await expect(h.runTool('lookup', 3)).rejects.toThrow('did not answer in time')
    expect(paused).toHaveBeenCalledOnce()
    await expect(h.runTool('lookup', 4)).rejects.toThrow('paused')
    h.stop()
  })

  it('needs comment to leave comments, and passes events only to plugins that asked', async () => {
    const [host, plugin] = ports()
    const add = vi.fn(async () => 'c1')
    const h = createPluginHost(
      full({
        permissions: ['read', 'ui'],
        contributes: { panels: [{ id: 'casebook', title: 'Casebook', location: 'side' }] },
      }),
      host,
      services({ addComment: add }),
    )
    const seen: unknown[] = []
    let refused = ''
    definePlugin((shiro) => {
      shiro.on('scene-saved', (d) => void seen.push(d))
      shiro.panels.register('casebook', async (ui) => {
        await shiro.comments
          .add({ scene: 's1', quote: '', text: 'Hi' })
          .catch((e: Error) => (refused = e.message))
        return ui.empty({ title: 'Nothing' })
      })
    }, plugin)
    await h.ready
    await h.renderPanel('casebook')
    expect(refused).toMatch(/comment permission/)
    expect(add).not.toHaveBeenCalled()
    await vi.waitFor(() => {
      h.emit('scene-saved', { scene: 's1' })
      expect(seen).toContainEqual({ scene: 's1' })
    })
    h.stop()
  })
})

describe('the plugin runtime', () => {
  it('is built from definePlugin, and every sandboxed script gets it', async () => {
    // @ts-expect-error a plain ESM script
    const { runtimeSource } = await import('../scripts/runtime.mjs')
    const { readFileSync } = await import('node:fs')
    expect(readFileSync(new URL('../src/runtime.ts', import.meta.url), 'utf8')).toBe(
      await runtimeSource(),
    )
    expect(sandboxScript('definePlugin(() => {})')).toContain('definePlugin=')
  })
})

describe('@shiro/sdk/test', () => {
  it('runs a plugin against a fake Shiro, with the app’s permission checks', async () => {
    const { testPlugin } = await import('../src/testing')
    const manifest = {
      id: 'com.example.count',
      name: 'Count',
      version: '0.1.0',
      description: 'Counts scenes.',
      author: 'Ines',
      repository: 'https://github.com/example/count',
      main: 'main.js',
      permissions: ['read', 'storage'],
      contributes: { commands: [{ id: 'count', title: 'Count' }] },
    }
    const t = await testPlugin(
      manifest,
      (shiro) => {
        shiro.commands.register('count', async () => {
          const rows = await shiro.outline()
          await shiro.storage.set('last', rows.length)
          await shiro.notify(`${rows.length} scenes`)
          await shiro.ai.complete({ prompt: 'x' }).catch((e: Error) => shiro.notify(e.message))
        })
      },
      { scenes: [{ title: 'Arrival', body: 'The tide went out.' }] },
    )
    await t.host.runCommand('count')
    expect(t.notes[0]).toBe('1 scenes')
    // No `ai` permission: refused, as in the app.
    expect(t.notes[1]).toMatch(/ai/)
    expect(t.storage.get('last')).toBe(1)
  })
})

describe('checkers', () => {
  const checker = (rules: unknown[] = [{ id: 'a-an', title: 'A or an', category: 'grammar' }]) => ({
    ...base,
    permissions: ['read'],
    contributes: {
      checkers: [{ id: 'grammar', title: 'Grammar', languages: ['en', 'fr'], rules }],
    },
  })

  it('declares languages and rules, and needs read and a script', () => {
    const r = parseManifest(
      checker([
        { id: 'a-an', title: 'A or an', category: 'grammar', description: 'Before a vowel.' },
        { id: 'passive', title: 'Passive voice', category: 'style', off: true },
      ]),
    )
    expect(r.ok && r.manifest.contributes.checkers![0]!.rules).toEqual([
      { id: 'a-an', title: 'A or an', description: 'Before a vowel.', category: 'grammar' },
      { id: 'passive', title: 'Passive voice', category: 'style', off: true },
    ])
    expect(r.ok && pluginCategories(r.manifest)).toEqual(['tools'])
    const bad = parseManifest({
      ...checker([{ id: 'x', title: 'X', category: 'mood' }]),
      main: undefined,
      permissions: [],
    })
    expect(!bad.ok && bad.errors).toEqual(
      expect.arrayContaining([
        'Rule "x" needs a category: grammar, style, typography',
        'Checkers need the read permission',
      ]),
    )
    const none = parseManifest({
      ...checker(),
      contributes: { checkers: [{ id: 'g', title: 'G', languages: ['it'], rules: [] }] },
    })
    expect(!none.ok && none.errors).toContain(
      'Checker "g" needs the languages it checks: en, fr, de, es',
    )
  })

  it('keeps only issues inside their paragraph that name a declared rule', async () => {
    const [host, plugin] = ports()
    const m = parseManifest(checker())
    if (!m.ok) throw new Error(m.errors.join())
    const h = createPluginHost(m.manifest, host, services())
    let seen: unknown
    definePlugin((shiro) => {
      shiro.checkers.register('grammar', (r) => {
        seen = r
        return [
          {
            paragraph: 0,
            start: 0,
            end: 1,
            rule: 'a-an',
            message: 'Use “an”.',
            replacements: ['an'],
          },
          { paragraph: 0, start: 2, end: 99, rule: 'a-an', message: 'Past the end.' },
          { paragraph: 1, start: 0, end: 1, rule: 'a-an', message: 'No such paragraph.' },
          { paragraph: 0, start: 0, end: 1, rule: 'unknown', message: 'Undeclared rule.' },
        ]
      })
    }, plugin)
    await h.ready
    const issues = await h.runChecker('grammar', {
      language: 'en',
      locale: 'fr',
      paragraphs: ['a apple'],
    })
    expect(seen).toEqual({ language: 'en', locale: 'fr', paragraphs: ['a apple'] })
    expect(issues).toEqual([
      { paragraph: 0, start: 0, end: 1, rule: 'a-an', message: 'Use “an”.', replacements: ['an'] },
    ])
    await expect(
      h.runChecker('style', { language: 'en', locale: 'en', paragraphs: [] }),
    ).rejects.toThrow(/No checker style/)
    h.stop()
  })
})
