import { describe, expect, it } from 'vitest'
import { agentPlace, placeOf } from '../src/mcp/meta'

const call = (name: string, args: unknown = {}, id = 1) => ({
  jsonrpc: '2.0',
  id,
  method: 'tools/call',
  params: { name, arguments: args },
})

describe('where an agent works in the book', () => {
  it('reads a scene, a note, a chapter or a Notebook page', () => {
    expect(placeOf('read', { what: 'scene', id: 'Salt flats' })).toEqual({
      kind: 'scene',
      ref: 'Salt flats',
      part: 'text',
    })
    expect(placeOf('read', { what: 'note', id: 'n1' })?.kind).toBe('scene')
    expect(placeOf('read', { what: 'chapter', id: 'Chapter 2' })?.kind).toBe('chapter')
    expect(placeOf('read', { what: 'entry', id: 'Mara Vey' })).toEqual({
      kind: 'entry',
      ref: 'Mara Vey',
    })
    expect(placeOf('read', { what: 'outline' })).toBeNull()
    expect(placeOf('read', { what: 'scene' })).toBeNull()
  })
  it('reads a chapter a page at a time, outlines one chapter, searches one', () => {
    expect(placeOf('read', { what: 'chapter', id: 'Chapter 2', from: 6 })).toEqual({
      kind: 'chapter',
      ref: 'Chapter 2',
      part: 'text',
      from: 6,
    })
    // The first page, and anything that is no scene number, is the chapter itself.
    for (const from of [1, 0, -3, 2.5, '4', 20_000, null])
      expect(placeOf('read', { what: 'chapter', id: 'Chapter 2', from })).toEqual({
        kind: 'chapter',
        ref: 'Chapter 2',
        part: 'text',
      })
    // A scene's `from` is a paragraph, not a page of a chapter.
    expect(placeOf('read', { what: 'scene', id: 's1', from: 6 })).not.toHaveProperty('from')
    expect(placeOf('read', { what: 'outline', id: 'Part One' })).toEqual({
      kind: 'chapter',
      ref: 'Part One',
    })
    expect(placeOf('search', { mode: 'text', query: 'salt', chapter: '3' })?.kind).toBe('chapter')
    expect(placeOf('replace_all', { scope: 'chapter', chapter: '3', apply: false })?.ref).toBe('3')
  })
  it('names what a call makes by its title, found once it is in the book', () => {
    expect(
      placeOf('structure', { action: 'create', chapter: 'Chapter 1', title: 'Low Tide' }),
    ).toEqual({ kind: 'scene', ref: 'Low Tide', part: 'details' })
    expect(placeOf('structure', { action: 'create_chapter', title: 'Chapter 5' })?.ref).toBe(
      'Chapter 5',
    )
    // A rename's title is the new name: the scene is the one it names.
    expect(placeOf('structure', { action: 'rename', scene: 's1', title: 'New' })?.ref).toBe('s1')
    expect(placeOf('structure', { action: 'rename', title: 'New' })).toBeNull()
    expect(placeOf('note', { action: 'create', title: 'New' })?.ref).toBe('New')
    expect(placeOf('note', { action: 'create_folder', title: 'Ideas' })).toBeNull()
  })
  it('names the place of a suggested change, and of labels given to scenes', () => {
    expect(placeOf('suggest', { action: 'replace', scene: 's1', old: 'a', new: 'b' })).toEqual({
      kind: 'scene',
      ref: 's1',
      part: 'text',
    })
    expect(
      placeOf('suggest', { tool: 'structure', input: { action: 'set', scene: 's2', fields: {} } }),
    ).toEqual({ kind: 'scene', ref: 's2', part: 'details' })
    expect(
      placeOf('suggest', {
        changes: [
          { action: 'insert', scene: 's1', anchor: 'a', text: 'b' },
          { tool: 'entries', input: { action: 'update', name: 'Mara Vey' } },
          { tool: 'goals', input: { action: 'set' } },
        ],
      }),
    ).toEqual({ kind: 'entry', ref: 'Mara Vey' })
    // Never a suggestion inside a suggestion, nor anything that is no change.
    expect(placeOf('suggest', { tool: 'suggest', input: { scene: 's1' } })).toBeNull()
    expect(placeOf('suggest', { changes: ['s1', null, 4], tool: 'edit', input: 'x' })).toBeNull()
    expect(placeOf('labels', { action: 'assign', name: 'Subplot', scenes: ['s1', 's2'] })).toEqual({
      kind: 'scene',
      ref: 's2',
      part: 'details',
    })
    expect(placeOf('labels', { action: 'create', name: 'Subplot' })).toBeNull()
    expect(placeOf('media', { action: 'insert', scene: 's1', entry: 'The harbour' })?.ref).toBe(
      's1',
    )
  })
  it('changes a scene’s text or its details, and Notebook pages', () => {
    expect(placeOf('edit', { action: 'replace', scene: 's1' })).toEqual({
      kind: 'scene',
      ref: 's1',
      part: 'text',
    })
    expect(placeOf('structure', { action: 'set', scene: 's1', fields: {} })?.part).toBe('details')
    expect(placeOf('structure', { action: 'set', folder: 'Chapter 1' })?.kind).toBe('chapter')
    expect(placeOf('entries', { action: 'update', name: 'Mara Vey' })?.kind).toBe('entry')
    expect(placeOf('entries_read', { action: 'list' })).toBeNull()
    expect(placeOf('media', { action: 'attach', entry: 'The harbour' })?.ref).toBe('The harbour')
    expect(placeOf('alternatives', { action: 'create', scene: 's2' })?.ref).toBe('s2')
  })
  it('names no place for the whole book, odd values or very long ones', () => {
    expect(placeOf('replace_all', { scene: 's1' })).toBeNull()
    expect(placeOf('search', { query: 'x' })).toBeNull()
    expect(placeOf('edit', { scene: 42 })).toBeNull()
    expect(placeOf('edit', { scene: '   ' })).toBeNull()
    expect(placeOf('edit', { scene: 'x'.repeat(201) })).toBeNull()
    expect(placeOf('replace_all', { scope: 'book', chapter: '3' })).toBeNull()
  })
  it('takes the last call that names a place, from a message or a batch', () => {
    expect(
      agentPlace([
        call('read', { what: 'scene', id: 'a' }),
        call('read', { what: 'outline' }, 2),
        call('read', { what: 'entry', id: 'b' }, 3),
        call('search', { query: 'q' }, 4),
      ]),
    ).toEqual({ kind: 'entry', ref: 'b' })
    expect(agentPlace({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).toBeNull()
    expect(agentPlace(null)).toBeNull()
    expect(agentPlace(call('edit', null))).toBeNull()
    expect(agentPlace(call('edit', ['s1']))).toBeNull()
    expect(agentPlace('nonsense')).toBeNull()
  })
})
