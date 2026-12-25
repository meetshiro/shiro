import { docCard, readWhiteboard, writeWhiteboard, type Entry } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  brainstormAround,
  BUILTIN_SKILLS,
  DEFAULT_GUARDS,
  HOSTED_MODELS,
  newChangeSet,
  runTool,
  ScriptedAdapter,
  type ModelHandle,
  type ToolCtx,
} from '../src'
import { makeBook, sceneId } from './helpers'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({ adapter, id: 'm', name: 'M', profile })
const at = (x: number, y: number) => ({ x, y, width: 240, height: 140 })

describe('brainstorm on a whiteboard', () => {
  it('sends the card, its arrows and the outline, and keeps a few distinct ideas', async () => {
    const b = await makeBook('fr')
    const harbour = docCard({ vault: b.vault }, b.vault.node(sceneId(b, 'The Harbour'))!, at(0, 0))
    const c = {
      nodes: [
        harbour,
        { id: 'n', type: 'text' as const, text: 'Who moved the ferry?', ...at(400, 0) },
      ],
      edges: [{ id: 'e', fromNode: harbour.id, toNode: 'n', label: 'asks' }],
    }
    const a = new ScriptedAdapter([
      {
        text: JSON.stringify({
          ideas: [
            'Joss hid the ferry.',
            ' joss hid the ferry. ',
            '',
            'The storm lasts three days.',
            7,
          ],
        }),
      },
    ])
    const ideas = await brainstormAround(handle(a), b, c, harbour.id)
    expect(ideas).toEqual(['Joss hid the ferry.', 'The storm lasts three days.'])
    const prompt = JSON.stringify(a.requests[0]!.messages)
    expect(prompt).toContain('scene \\"The Harbour\\"')
    expect(prompt).toContain('→ note: Who moved the ferry? (asks)')
    expect(prompt).toContain('1. [Chapter 1] The Harbour')
    expect(prompt).toContain('Write in French')
  })

  it('returns nothing when the answer is not JSON', async () => {
    const b = await makeBook()
    const n = { id: 'n', type: 'text' as const, text: 'Idea', ...at(0, 0) }
    const a = new ScriptedAdapter([{ text: 'Sorry.' }])
    expect(await brainstormAround(handle(a), b, { nodes: [n], edges: [] }, 'n')).toEqual([])
  })
})

describe('the whiteboard tool', () => {
  const ctx = (b: Awaited<ReturnType<typeof makeBook>>, mode: ToolCtx['mode']): ToolCtx => ({
    book: b,
    mode,
    changes: newChangeSet('t', 'm'),
    guards: DEFAULT_GUARDS,
    skills: BUILTIN_SKILLS,
    loaded: [],
  })

  it('reads, adds, connects, groups and takes cards off, telling the app', async () => {
    const b = await makeBook()
    let told = 0
    b.hooks = { canvasChanged: () => told++ }
    const board: Entry = await b.world!.create('whiteboard', 'Plot')
    const c = ctx(b, 'auto')
    expect((await runTool('whiteboard', { action: 'read' }, c)).content).toBe(
      'The whiteboard "Plot" is empty.',
    )
    expect(
      (await runTool('whiteboard', { action: 'add', kind: 'scene', ref: 'The Harbour' }, c))
        .isError,
    ).toBeFalsy()
    await runTool(
      'whiteboard',
      { action: 'add', kind: 'note', text: 'A storm', near: 'The Harbour' },
      c,
    )
    await runTool('whiteboard', { action: 'add', kind: 'entry', ref: 'Mara Vey' }, c)
    await runTool(
      'whiteboard',
      { action: 'connect', from: 'The Harbour', to: 'A storm', label: 'then' },
      c,
    )
    await runTool(
      'whiteboard',
      { action: 'group', cards: ['The Harbour', 'A storm'], label: 'Chapter 1' },
      c,
    )
    const read = (await runTool('whiteboard', { action: 'read' }, c)).content
    expect(read).toContain('scene "The Harbour"')
    expect(read).toContain('note: A storm')
    expect(read).toContain('character "Mara Vey"')
    expect(read).toContain('group "Chapter 1"')
    expect(read).toContain('The Harbour → A storm (then)')
    const canvas = await readWhiteboard(b.world!, board)
    expect(canvas.nodes[0]!.type).toBe('group')
    // The note sits beside the scene, not on it.
    const [scene, note] = [canvas.nodes[1]!, canvas.nodes[2]!]
    expect(
      Math.abs(note.x - scene.x) >= scene.width || Math.abs(note.y - scene.y) >= scene.height,
    ).toBe(true)
    await runTool('whiteboard', { action: 'remove', cards: ['A storm'] }, c)
    const after = await readWhiteboard(b.world!, board)
    expect(after.nodes).toHaveLength(3)
    expect(after.edges).toEqual([])
    expect(told).toBe(6)
    expect(b.vault.documents().some((d) => d.title === 'The Harbour')).toBe(true)
    expect(
      (await runTool('whiteboard', { action: 'move', card: 'Nowhere', x: 0, y: 0 }, c)).isError,
    ).toBe(true)
  })

  it('asks the writer in Manual before changing a whiteboard', async () => {
    const b = await makeBook()
    const board = await b.world!.create('whiteboard', 'Plot')
    await writeWhiteboard(b.world!, board, {
      nodes: [{ id: 'n', type: 'text', text: 'Idea', ...at(0, 0) }],
      edges: [],
    })
    const input = { action: 'move' as const, card: 'Idea', x: 100, y: 50 }
    const c = ctx(b, 'manual')
    await runTool('whiteboard', input, c)
    expect(c.pause?.question).toBe('Move Idea on the whiteboard Plot?')
    expect((await readWhiteboard(b.world!, board)).nodes[0]!.x).toBe(0)
    await runTool('whiteboard', input, {
      ...ctx(b, 'manual'),
      approved: [{ tool: 'whiteboard', input }],
    })
    expect((await readWhiteboard(b.world!, board)).nodes[0]).toMatchObject({ x: 100, y: 50 })
  })
})
