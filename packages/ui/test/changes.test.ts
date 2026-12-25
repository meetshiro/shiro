import { ledgerPath, type StoryChange } from '@shiro/core'
import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { createApp } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type WatchFrom } from '../src/backend/types'
import { useWorkspaceStore } from '../src/stores/workspace'

const scene = (id: string, body: string) => `---\nid: ${id}\ntype: scene\n---\n\n${body}\n`

/** A book on this device whose folder another app can change, as the desktop watcher reports. */
async function open() {
  let report: ((paths: string[], from?: WatchFrom) => void) | null = null
  const backend = Object.assign(
    new MemoryBackend({
      P: {
        '.shiro/project.json': JSON.stringify({
          id: 'P',
          title: 'Salt',
          type: 'novel',
          language: 'en',
          schema: 1,
        }),
        'Manuscript/01 One/01 Harbour.md': scene('S1', 'Mara reached the harbour.'),
        'World/Characters/Mara.md': '---\nid: MARA\ntype: character\n---\n',
      },
    }),
    {
      async watch(_id: string, cb: (paths: string[], from?: WatchFrom) => void) {
        report = cb
        return () => (report = null)
      },
    },
  )
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(createPinia())
  const workspace = app.runWithContext(() => useWorkspaceStore())
  expect(await workspace.open('P')).toBe(true)
  const fs = await backend.fs('P')
  const seen: StoryChange[] = []
  workspace.vault!.changes.on((c) => seen.push(c))
  return {
    workspace,
    fs,
    seen,
    report: (paths: string[], from?: WatchFrom) => report!(paths, from),
  }
}

const until = async (ok: () => boolean, ms = 5000) => {
  const end = Date.now() + ms
  while (!ok() && Date.now() < end) await new Promise((r) => setTimeout(r, 10))
  return ok()
}

describe('the change bus in the app', () => {
  it('a scene changed in another app on disk is an event within five seconds', async () => {
    const { fs, seen, report, workspace } = await open()
    const start = Date.now()
    await fs.write('Manuscript/01 One/01 Harbour.md', scene('S1', 'Mara left the harbour.'))
    report(['Manuscript/01 One/01 Harbour.md'])
    expect(await until(() => seen.length > 0)).toBe(true)
    expect(Date.now() - start).toBeLessThan(5000)
    expect(seen[0]).toMatchObject({ scenes: ['S1'], origin: 'external', text: true })
    expect(workspace.vault!.bodyOf('S1')).toContain('left the harbour')
  })

  it('reports Shiro’s own files and entries changed outside, and the series’ folder', async () => {
    const { fs, seen, report } = await open()
    await fs.write(ledgerPath('S1'), JSON.stringify({ v: 1, scope: 'S1', readings: [] }))
    await fs.write('World/Characters/Mara.md', '---\nid: MARA\ntype: character\neyes: grey\n---\n')
    report([ledgerPath('S1'), 'World/Characters/Mara.md'])
    expect(await until(() => seen.length > 0)).toBe(true)
    expect(seen[0]).toMatchObject({
      entries: ['MARA'],
      files: [ledgerPath('S1')],
      origin: 'external',
    })
  })

  it('merges a conflict copy another sync tool made of a ledger file', async () => {
    const { fs, report, seen } = await open()
    const reading = (id: string, when: string) => ({
      id,
      by: 'writer:Q',
      subject: 'passage',
      key: 'clue',
      quote: id,
      state: 'kept',
      when,
    })
    await fs.write(
      ledgerPath('S1'),
      JSON.stringify({ v: 1, scope: 'S1', readings: [reading('a', '1')] }),
    )
    const copy = ".shiro/ledger/S1 (Quentin's conflicted copy 2026-11-02).json"
    await fs.write(copy, JSON.stringify({ v: 1, scope: 'S1', readings: [reading('b', '2')] }))
    report([copy])
    expect(await until(() => seen.length > 0)).toBe(true)
    expect(await fs.exists(copy)).toBe(false)
    const merged = JSON.parse(await fs.read(ledgerPath('S1'))) as { readings: { id: string }[] }
    expect(merged.readings.map((r) => r.id).sort()).toEqual(['a', 'b'])
  })

  it('cloud changes from another device are one event once the burst is over', async () => {
    const { fs, seen, report } = await open()
    await fs.write('Manuscript/01 One/01 Harbour.md', scene('S1', 'Typed by a co-author.'))
    report(['Manuscript/01 One/01 Harbour.md'], {
      sync: true,
      typed: ['Manuscript/01 One/01 Harbour.md'],
    })
    expect(await until(() => seen.length > 0)).toBe(true)
    expect(seen[0]).toMatchObject({ scenes: ['S1'], origin: 'co-author', text: true })
  })
})
