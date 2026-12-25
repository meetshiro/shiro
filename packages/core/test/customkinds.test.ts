import { describe, expect, it } from 'vitest'
import {
  MemoryFs,
  World,
  createCustomKind,
  customKindFolder,
  customKindId,
  customKindOf,
  liftCustomKinds,
  readCustomKinds,
  removeCustomKind,
} from '../src'

describe('custom kinds', () => {
  it('keys a kind by its name, never one of Shiro’s or one taken', () => {
    expect(customKindId('Spells & Charms')).toBe('spells-charms')
    expect(customKindId('Character')).toBe('character-2')
    expect(customKindId('Ship', ['ship'])).toBe('ship-2')
    expect(customKindId('   ')).toBe('kind')
  })

  it('keeps kinds as files, and its entries read as custom with the kind back', async () => {
    const fs = new MemoryFs()
    const ship = await createCustomKind(fs, 'Ships', { icon: 'ship' })
    await createCustomKind(fs, 'Artefacts')
    const kinds = await readCustomKinds(fs)
    expect(kinds.map((k) => k.name)).toEqual(['Artefacts', 'Ships'])
    expect(kinds[1]).toEqual({ id: 'ships', name: 'Ships', icon: 'ship' })

    const w = await World.open(fs, 'World')
    const e = await w.create(
      'custom',
      'Albatross',
      { type: ship.id },
      { folder: customKindFolder(ship) },
    )
    expect(e.kind).toBe('custom')
    expect(e.folder).toBe('Ships')
    expect(customKindOf(e, kinds)?.name).toBe('Ships')
    // Moving it to another folder of the writer's keeps its kind.
    await w.createFolder('Fleet')
    const moved = await w.move(e.id, '', 'Fleet')
    expect(customKindOf(moved, kinds)?.id).toBe('ships')

    await removeCustomKind(fs, 'ships')
    const left = await readCustomKinds(fs)
    expect(left.map((k) => k.id)).toEqual(['artefacts'])
    expect(customKindOf(moved, left)).toBeNull()
  })

  it('moves a book’s kinds up to its series, keeping the series’ own under the same key', async () => {
    const book = new MemoryFs()
    const series = new MemoryFs()
    await createCustomKind(book, 'Faction', { icon: 'flag' })
    await createCustomKind(book, 'Ship')
    await createCustomKind(series, 'Ship', { icon: 'anchor' })
    expect(await liftCustomKinds(book, series)).toEqual(['faction'])
    expect((await readCustomKinds(series)).map((k) => [k.id, k.icon])).toEqual([
      ['faction', 'flag'],
      ['ship', 'anchor'],
    ])
    expect(await readCustomKinds(book)).toEqual([])
    expect(await liftCustomKinds(book, series)).toEqual([])
  })
})
