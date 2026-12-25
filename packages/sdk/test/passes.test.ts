import { MessageChannel } from 'node:worker_threads'
import { describe, expect, it, vi } from 'vitest'
import {
  createPluginHost,
  definePlugin,
  parseManifest,
  pluginLayers,
  whenMatches,
  type HostServices,
  type PassesInfo,
  type Port,
} from '../src'

const base = {
  id: 'com.example.sensitivity',
  name: 'Sensitivity read',
  version: '0.1.0',
  description: 'A sensitivity pass.',
  author: 'Ines',
  repository: 'https://github.com/example/sensitivity',
}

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

const services = (over: Partial<HostServices> = {}): HostServices => ({
  project: async () => ({
    id: 'p',
    title: 'T',
    type: 'novel',
    language: 'en',
    words: 0,
    scenes: 0,
  }),
  outline: async () => [],
  scene: async (id) => ({ id, title: 'S', body: '', meta: {} }),
  suggest: async () => 'p1',
  fetch: async () => ({ status: 200, headers: {}, body: '' }),
  ai: async () => '',
  notify: async () => {},
  approveHost: async () => true,
  ...over,
})

describe('contributions that follow the posture and the pass', () => {
  it('matches modes and passes, and everything without when', () => {
    expect(whenMatches(undefined, {})).toBe(true)
    expect(whenMatches({ mode: ['revise'] }, { mode: 'revise' })).toBe(true)
    expect(whenMatches({ mode: ['revise'] }, { mode: 'draft' })).toBe(false)
    expect(whenMatches({ pass: ['line', 'proof'] }, { mode: 'read', pass: 'proof' })).toBe(true)
    expect(whenMatches({ pass: ['line'] }, { mode: 'revise', pass: null })).toBe(false)
    expect(whenMatches({ mode: ['revise'], pass: ['line'] }, { mode: 'read', pass: 'line' })).toBe(
      false,
    )
  })

  it('reads when on commands, checkers, tools and panels, and refuses bad ones', () => {
    const ok = parseManifest({
      ...base,
      main: 'main.js',
      permissions: ['read', 'ui'],
      contributes: {
        commands: [{ id: 'cut', title: 'Cut', when: { mode: ['revise'], pass: ['line'] } }],
        checkers: [
          {
            id: 'filter',
            title: 'Filter words',
            languages: ['en'],
            rules: [{ id: 'felt', title: 'Felt', category: 'style' }],
            when: { pass: ['line', 'proof'] },
          },
        ],
        tools: [{ id: 'count', title: 'Count', description: 'Counts', when: { mode: ['revise'] } }],
        panels: [{ id: 'p', title: 'P', location: 'side', when: {} }],
      },
    })
    expect(ok.ok).toBe(true)
    if (!ok.ok) return
    const c = ok.manifest.contributes
    expect(c.commands![0]!.when).toEqual({ mode: ['revise'], pass: ['line'] })
    expect(c.checkers![0]!.when).toEqual({ pass: ['line', 'proof'] })
    expect(c.tools![0]!.when).toEqual({ mode: ['revise'] })
    expect(c.panels![0]!.when).toBeUndefined()
    const bad = parseManifest({
      ...base,
      main: 'main.js',
      permissions: [],
      contributes: { commands: [{ id: 'x', title: 'X', when: { mode: ['edit'], pass: 'line' } }] },
    })
    expect(bad.ok).toBe(false)
    if (!bad.ok) expect(bad.errors.join('\n')).toContain('"when" takes mode')
  })
})

describe('passes a plugin brings', () => {
  it('needs no script, and checks colour and checklist', () => {
    const r = parseManifest({
      ...base,
      permissions: [],
      contributes: {
        passes: [
          {
            id: 'sensitivity',
            title: 'Sensitivity pass',
            titleFr: 'Passe de sensibilité',
            color: 'slate',
            checklist: ['Check stereotypes', 'Check slurs in dialogue'],
            checklistFr: ['Vérifier les stéréotypes', 'Vérifier les insultes'],
            after: 'scene',
          },
        ],
      },
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.manifest.contributes.passes![0]).toMatchObject({ color: 'slate', after: 'scene' })
    expect(pluginLayers(r.manifest)).toEqual(['passes'])
    const bad = parseManifest({
      ...base,
      permissions: [],
      contributes: {
        passes: [
          { id: 'a', title: 'A', color: 'pink', checklist: ['x'] },
          { id: 'b', title: 'B', color: 'moss', checklist: [] },
          { id: 'c', title: 'C', color: 'moss', checklist: ['x'], checklistFr: ['y', 'z'] },
        ],
      },
    })
    expect(bad.ok).toBe(false)
    if (!bad.ok)
      expect(bad.errors).toEqual(
        expect.arrayContaining([
          'Pass "a" needs a color: vermilion, ochre, moss, slate, indigo, plum',
          'Pass "b" needs a checklist of 1 to 30 items',
          'Pass "c": "checklistFr" must translate each item of the checklist',
        ]),
      )
  })

  it('keeps passes, Shiro’s field, out of what plugins write', () => {
    const r = parseManifest({
      ...base,
      main: 'main.js',
      permissions: ['fields'],
      fields: ['passes'],
      contributes: { commands: [{ id: 'x', title: 'X' }] },
    })
    expect(r.ok).toBe(false)
    if (!r.ok)
      expect(r.errors).toContain('"passes" is Shiro\'s own field, which plugins cannot write')
  })
})

describe('the plugin API for passes and tasks', () => {
  const info: PassesInfo = {
    active: 'line',
    passes: [
      {
        id: 'line',
        name: 'Line pass',
        color: 'ochre',
        state: 'active',
        checklist: ['Cut filter words'],
        progress: { total: 1, todo: 0, doing: 1, done: 0, skip: 0 },
        scenes: ['s1'],
      },
    ],
    scenes: [{ id: 's1', title: 'Arrival', passes: { line: { step: 'doing', checks: [0] } } }],
  }

  it('reads passes, adds tasks, and hears when the pass changes', async () => {
    const [host, plugin] = ports()
    const addTask = vi.fn(async () => 't1')
    const r = parseManifest({
      ...base,
      main: 'main.js',
      permissions: ['read', 'comment'],
      contributes: { commands: [{ id: 'go', title: 'Go' }] },
    })
    if (!r.ok) throw new Error(r.errors.join())
    const h = createPluginHost(r.manifest, host, services({ passes: async () => info, addTask }))
    const seen: unknown[] = []
    let read: PassesInfo | null = null
    let bad = ''
    definePlugin((shiro) => {
      shiro.on('pass-changed', (d) => void seen.push(d))
      shiro.commands.register('go', async () => {
        read = await shiro.passes.list()
        await shiro.tasks.add({
          scene: 's1',
          quote: '',
          text: 'Check this',
          pass: 'line',
          due: '2026-11-08',
        })
        await shiro.tasks
          .add({ scene: 's1', quote: '', text: 'x', due: 'Friday' })
          .catch((e: Error) => (bad = e.message))
      })
    }, plugin)
    await h.ready
    await h.runCommand('go')
    expect(read).toEqual(info)
    expect(addTask).toHaveBeenCalledWith(r.manifest, {
      scene: 's1',
      quote: '',
      text: 'Check this',
      pass: 'line',
      due: '2026-11-08',
    })
    expect(bad).toMatch(/YYYY-MM-DD/)
    await vi.waitFor(() => {
      h.emit('pass-changed', { pass: 'proof' })
      expect(seen).toContainEqual({ pass: 'proof' })
    })
    h.stop()
  })

  it('needs comment to add tasks', async () => {
    const [host, plugin] = ports()
    const r = parseManifest({
      ...base,
      main: 'main.js',
      permissions: ['read'],
      contributes: { commands: [{ id: 'go', title: 'Go' }] },
    })
    if (!r.ok) throw new Error(r.errors.join())
    const addTask = vi.fn(async () => 't1')
    const h = createPluginHost(r.manifest, host, services({ addTask }))
    let refused = ''
    definePlugin((shiro) => {
      shiro.commands.register('go', async () => {
        await shiro.tasks
          .add({ scene: 's1', quote: '', text: 'x' })
          .catch((e: Error) => (refused = e.message))
      })
    }, plugin)
    await h.ready
    await h.runCommand('go')
    expect(refused).toMatch(/comment permission/)
    expect(addTask).not.toHaveBeenCalled()
    h.stop()
  })
})
