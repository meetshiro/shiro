import { applyOp, type ChangeSet } from '@shiro/ai'
import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { createApp } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import { useShiroStore } from '../src/stores/shiro'
import { useWorkspaceStore } from '../src/stores/workspace'

// A chapter or scene Shiro adds from the chat (applied in Manual, or landing in Auto) shows at
// once on every view that reads the book's outline: With AI's beats, the Board, Write's outline.
// They redraw when the workspace's version ticks.

const project = {
  '.shiro/project.json': JSON.stringify({
    id: 'P',
    title: 'Sit',
    type: 'nonfiction',
    language: 'en',
    schema: 1,
  }),
  'Manuscript/01 Beginning/01 First.md': '---\nid: s1\n---\n',
}

async function setup() {
  const app = createApp({})
  app.provide(BackendKey, new MemoryBackend({ P: project }) as unknown as Backend)
  app.use(createPinia())
  return app.runWithContext(async () => {
    const workspace = useWorkspaceStore()
    expect(await workspace.open('P')).toBe(true)
    return { workspace, shiro: useShiroStore() }
  })
}

function changes(ops: ChangeSet['ops']): ChangeSet {
  return {
    id: 'c',
    title: '',
    state: 'proposed',
    ops,
    opState: ops.map(() => 'waiting'),
    findings: [],
  } as unknown as ChangeSet
}

describe('structure changes from the chat', () => {
  it('a new chapter and its scenes tick the workspace', async () => {
    const { workspace, shiro } = await setup()
    const b = shiro.book()!
    const cs = changes([
      { kind: 'create-chapter', chapter: '', title: 'Keeping the practice' },
      { kind: 'create-scene', scene: '', title: 'A daily habit', parent: '', parentOp: 0 },
    ])
    const before = workspace.version
    expect(await applyOp(b, cs, 0)).toBe('applied')
    expect(workspace.version).toBeGreaterThan(before)
    const mid = workspace.version
    expect(await applyOp(b, cs, 1)).toBe('applied')
    expect(workspace.version).toBeGreaterThan(mid)
    const titles = workspace.vault!.outline().chapters.map((c) => c.title)
    expect(titles).toContain('Keeping the practice')
  })

  it('a renamed scene ticks the workspace', async () => {
    const { workspace, shiro } = await setup()
    const b = shiro.book()!
    const cs = changes([{ kind: 'rename', scene: 's1', before: 'First', after: 'Sitting' }])
    const before = workspace.version
    expect(await applyOp(b, cs, 0)).toBe('applied')
    expect(workspace.version).toBeGreaterThan(before)
  })
})
