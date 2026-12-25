import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { MemoryFs, vaultsZip } from '../src'

describe('vaultsZip', () => {
  it('puts each project in its own folder, and a series around its books', async () => {
    const lone = new MemoryFs()
    await lone.write('.shiro/project.json', '{"title":"The Long Shift"}')
    await lone.write('Manuscript/One.md', 'First.')
    const series = new MemoryFs()
    await series.write('.shiro/series.json', '{"name":"The Tide Keepers"}')
    await series.write('World/Characters/Mara.md', 'Mara.')
    await series.write('Low Water/Manuscript/Two.md', 'Not twice.')
    const book = new MemoryFs()
    await book.write('Manuscript/Two.md', 'Second.')

    const zip = unzipSync(
      await vaultsZip([
        { fs: lone, folder: 'The Long Shift' },
        { fs: series, folder: 'The Tide Keepers', skip: ['Low Water'] },
        { fs: book, folder: 'The Tide Keepers/Low Water' },
      ]),
    )
    expect(Object.keys(zip).sort()).toEqual([
      'The Long Shift/.shiro/project.json',
      'The Long Shift/Manuscript/One.md',
      'The Tide Keepers/.shiro/series.json',
      'The Tide Keepers/Low Water/Manuscript/Two.md',
      'The Tide Keepers/World/Characters/Mara.md',
    ])
    expect(strFromU8(zip['The Tide Keepers/Low Water/Manuscript/Two.md']!)).toBe('Second.')
  })
})
