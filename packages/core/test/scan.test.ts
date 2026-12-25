import { describe, expect, it } from 'vitest'
import {
  applyWorldProposal,
  changedFields,
  MemoryFs,
  readWorldScan,
  World,
  type WorldProposal,
} from '../src'

const proposal = (p: Partial<WorldProposal>): WorldProposal => ({
  id: 'p',
  action: 'new',
  kind: 'character',
  name: 'Ada Quill',
  fields: {},
  scene: 's',
  sceneTitle: 'Scene',
  quote: 'q',
  state: 'waiting',
  ...p,
})

describe('World review queue', () => {
  it('creates a new entry and updates fields as of a book', async () => {
    const w = await World.open(new MemoryFs(), 'World')
    await w.create('character', 'Mara Vey', { aliases: ['Mara'], age: 27 })
    const id = await applyWorldProposal(w, proposal({ fields: { role: 'Ferry pilot' } }), 2)
    expect(w.get(id)!.data.role).toBe('Ferry pilot')
    expect(changedFields(w, { name: 'Mara', fields: { age: '27', eyes: 'grey' } }, 2)).toEqual({
      eyes: 'grey',
    })
    await applyWorldProposal(
      w,
      proposal({ action: 'update', name: 'Mara', fields: { age: '29' } }),
      2,
    )
    expect(w.find('Mara Vey')!.data.age).toEqual({ 1: 27, 2: '29' })
  })

  it('reads the scan file and survives a broken one', () => {
    expect(readWorldScan('{"scanned":{"a":"h"}}')).toEqual({ scanned: { a: 'h' }, queue: [] })
    expect(readWorldScan(null)).toEqual({ scanned: {}, queue: [] })
  })
})
