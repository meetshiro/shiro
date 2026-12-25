import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { createApp } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import type { LineIo } from '@shiro/ai'
import { BackendKey, type Backend } from '../src/backend/types'
import { messages } from '../src/i18n'
import { CONNECTOR_PRESETS, presetOf, useConnectorsStore } from '../src/stores/connectors'

// Settings › Connectors: the ready-made connectors a writer adds in one click.

function app(backend: Backend) {
  const a = createApp({})
  a.provide(BackendKey, backend)
  const pinia = createPinia()
  a.use(pinia)
  setActivePinia(pinia)
  return <T>(fn: () => T) => a.runWithContext(fn)
}

/** A desktop backend whose local commands are recorded and answer as an MCP server with no tools. */
function desktop() {
  const spawned: { command: string; args: string[] }[] = []
  const server = (): LineIo => {
    let out: ((line: string) => void) | null = null
    return {
      write(line) {
        const m = JSON.parse(line) as { id?: number; method: string }
        if (m.id === undefined) return
        const result =
          m.method === 'initialize'
            ? { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'test' } }
            : m.method === 'tools/list'
              ? { tools: [] }
              : {}
        queueMicrotask(() => out?.(JSON.stringify({ jsonrpc: '2.0', id: m.id, result })))
      },
      onLine(cb) {
        out = cb
        return () => (out = null)
      },
      close() {},
    }
  }
  const backend = Object.assign(new MemoryBackend({}), {
    mcpProcess: {
      async spawn(command: string, args: string[]) {
        spawned.push({ command, args })
        return server()
      },
    },
  })
  return { backend, spawned }
}

beforeEach(() => localStorage.clear())

describe('connector presets', () => {
  it('each has a title, a line on what it is for and a prompt to try, in English and French', () => {
    for (const lang of ['en', 'fr'] as const) {
      const presets = (
        messages[lang] as unknown as {
          settings: { connectors: { presets: Record<string, Record<string, string>> } }
        }
      ).settings.connectors.presets
      for (const p of CONNECTOR_PRESETS) {
        expect(presets[p.id], `${lang} ${p.id}`).toBeDefined()
        for (const k of ['title', 'desc', 'prompt']) expect(presets[p.id]![k], k).toBeTruthy()
        if (p.note) expect(presets[p.id]!.note, `${lang} ${p.id} note`).toBeTruthy()
      }
    }
  })

  it('a remote preset is https and a local one a command, never both', () => {
    for (const p of CONNECTOR_PRESETS) {
      expect(!!p.url !== !!p.command, p.id).toBe(true)
      if (p.url) expect(p.url).toMatch(/^https:\/\//)
    }
  })

  it('adds one in a click, then says it is there', async () => {
    const { backend, spawned } = desktop()
    const connectors = app(backend)(() => useConnectorsStore())
    const zotero = CONNECTOR_PRESETS.find((p) => p.id === 'zotero')!
    expect(connectors.presetAdded(zotero)).toBe(false)
    const c = await connectors.addPreset(zotero, 'Zotero')
    expect(c).toMatchObject({ name: 'Zotero', command: 'uvx', args: ['zotero-mcp'] })
    expect(spawned[0]).toEqual({ command: 'uvx', args: ['zotero-mcp'] })
    expect(connectors.presetAdded(zotero)).toBe(true)
    expect(presetOf(c)?.id).toBe('zotero')
  })

  it('counts Zotero as added when the Zotero plugin brought the same server', () => {
    localStorage.setItem(
      'shiro.connectors',
      JSON.stringify([
        {
          id: 'com.meetshiro.zotero/zotero',
          name: 'Zotero',
          command: 'uvx',
          args: ['zotero-mcp'],
          auth: 'none',
          plugin: 'com.meetshiro.zotero',
          onIn: [],
          addedAt: '',
        },
      ]),
    )
    const connectors = app(desktop().backend)(() => useConnectorsStore())
    const zotero = CONNECTOR_PRESETS.find((p) => p.id === 'zotero')!
    expect(connectors.presetAdded(zotero)).toBe(true)
    // Its row takes the Zotero logo and prompt too.
    expect(presetOf(connectors.list[0]!)?.id).toBe('zotero')
  })

  it('a research folder takes its path as one argument, and can be added for many folders', async () => {
    const { backend, spawned } = desktop()
    const connectors = app(backend)(() => useConnectorsStore())
    const folder = CONNECTOR_PRESETS.find((p) => p.id === 'folder')!
    await expect(connectors.addPreset(folder, 'Research folder', '  ')).rejects.toThrow()
    const a = await connectors.addPreset(folder, 'Research folder', '/Users/ines/My Research')
    const b = await connectors.addPreset(folder, 'Research folder', '~/Interviews')
    expect(spawned[0]!.args).toEqual([
      '-y',
      '@modelcontextprotocol/server-filesystem',
      '/Users/ines/My Research',
    ])
    expect(a.id).not.toBe(b.id)
    expect(presetOf(b)?.id).toBe('folder')
    // A custom connector is no preset, whatever it runs.
    expect(presetOf({ id: 'c1', command: 'npx', args: ['-y', 'other'] })).toBeUndefined()
    expect(connectors.presetAdded(folder)).toBe(false)
    expect(connectors.list).toHaveLength(2)
  })
})
