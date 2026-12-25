import type { BinderNode, PassDef, SceneFieldDef } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  columnMetaKey,
  faceColumns,
  listColumns,
  shownColumns,
  sortScenes,
  type ListContext,
} from '../src/components/board/listColumns'

const tension: SceneFieldDef = { key: 'tension', name: 'Tension', type: 'rating' }
const shift: SceneFieldDef = { key: 'shift', name: 'Value shift', type: 'shift' }
const mood: SceneFieldDef = { key: 'mood', name: 'Mood', type: 'list', options: ['Calm', 'Dread'] }
const line = { id: 'line', name: 'Line pass', checklist: [] } as unknown as PassDef

const ctx = (over: Partial<ListContext> = {}): ListContext => ({
  fields: [tension, shift, mood],
  passes: [line],
  keywords: true,
  structure: false,
  lonePov: false,
  ...over,
})
const scene = (id: string, meta: Record<string, unknown>, words = 0, title = id) => ({
  node: { id, kind: 'scene', title, words, meta, children: [], path: id } as unknown as BinderNode,
})

describe('List columns', () => {
  it('knows tension and value shift from the other fields', () => {
    const all = listColumns(ctx())
    expect(all.find((c) => c.id === 'field:tension')?.kind).toBe('tension')
    expect(all.find((c) => c.id === 'field:shift')?.kind).toBe('shift')
    expect(all.find((c) => c.id === 'field:mood')?.kind).toBe('field')
    expect(all.find((c) => c.id === 'pass:line')?.kind).toBe('pass')
    // A book beat is only offered to a book with a structure.
    expect(all.some((c) => c.kind === 'beat')).toBe(false)
    expect(listColumns(ctx({ structure: true })).some((c) => c.kind === 'beat')).toBe(true)
  })

  it('names the detail each column shows, as the scene keeps it', () => {
    const key = (id: string) => columnMetaKey(listColumns(ctx()).find((c) => c.id === id)!)
    expect(key('status')).toBe('status')
    expect(key('synopsis')).toBe('synopsis')
    expect(key('place')).toBe('location')
    expect(key('storyTime')).toBe('story_time')
    expect(key('field:mood')).toBe('mood')
    expect(key('field:tension')).toBe('tension')
    // Not a detail of the scene's own: an agent's change never washes it.
    expect(key('number')).toBeNull()
    expect(key('words')).toBeNull()
    expect(key('pass:line')).toBeNull()
  })

  it('shows what each face needs, the number and title first', () => {
    const c = ctx()
    const all = listColumns(c)
    expect(faceColumns('plot', all, c)).toEqual([
      'number',
      'title',
      'synopsis',
      'field:tension',
      'field:shift',
      'keywords',
      'cast',
    ])
    expect(faceColumns('revise', all, c)).toEqual([
      'number',
      'title',
      'status',
      'pass:line',
      'edited',
      'words',
    ])
    expect(faceColumns('all', all, c)).toContain('pov')
    // One point of view across the book: All details leaves its column out, Continuity keeps it.
    const lone = ctx({ lonePov: true })
    expect(faceColumns('all', all, lone)).not.toContain('pov')
    expect(faceColumns('continuity', all, lone)).toContain('pov')
  })

  it('keeps the writer’s columns, leaving out those the project no longer has', () => {
    const c = ctx()
    const all = listColumns(c)
    const shown = shownColumns('all', ['words', 'field:gone', 'status', 'title'], all, c)
    expect(shown.map((x) => x.id)).toEqual(['number', 'title', 'words', 'status'])
  })

  it('sorts high to low with scenes that have no value last, the book’s order between equals', () => {
    const c = ctx()
    const col = listColumns(c).find((x) => x.id === 'field:tension')!
    const scenes = [
      scene('a', { tension: 3 }),
      scene('b', {}),
      scene('c', { tension: 8 }),
      scene('d', { tension: 3 }),
    ]
    const numbers = new Map(scenes.map((s, i) => [s.node.id, i + 1]))
    const sortCtx = { numbers, statuses: [], labels: [], editedAt: () => null }
    const ids = (dir: 'asc' | 'desc') =>
      sortScenes(scenes, { column: col.id, dir }, col, sortCtx).map((s) => s.node.id)
    expect(ids('desc')).toEqual(['c', 'a', 'd', 'b'])
    expect(ids('asc')).toEqual(['a', 'd', 'c', 'b'])
  })

  it('sorts statuses and choices by their order in the project, not by name', () => {
    const c = ctx()
    const all = listColumns(c)
    const status = all.find((x) => x.id === 'status')!
    const moodCol = all.find((x) => x.id === 'field:mood')!
    const scenes = [
      scene('a', { status: 'Revised', mood: 'Dread' }),
      scene('b', { status: 'To do', mood: 'Calm' }),
    ]
    const sortCtx = {
      numbers: new Map([
        ['a', 1],
        ['b', 2],
      ]),
      statuses: ['To do', 'First draft', 'Revised'],
      labels: [],
      editedAt: () => null,
    }
    expect(
      sortScenes(scenes, { column: 'status', dir: 'asc' }, status, sortCtx).map((s) => s.node.id),
    ).toEqual(['b', 'a'])
    expect(
      sortScenes(scenes, { column: 'field:mood', dir: 'asc' }, moodCol, sortCtx).map(
        (s) => s.node.id,
      ),
    ).toEqual(['b', 'a'])
  })
})
