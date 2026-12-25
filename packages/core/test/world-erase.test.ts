import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { documentText, MemoryFs, unzipXml, World } from '../src'

describe('taking back a drop', () => {
  it('deletes entries for good with the files only they used', async () => {
    const fs = new MemoryFs({ 'World/.keep': '' })
    const w = await World.open(fs, 'World')
    const dir = await w.createFolderIn('', 'Interviews')
    const sub = await w.createFolderIn(dir, '2019')
    let a = await w.create('custom', 'Ines', {}, { folder: 'Interviews', shelf: '2019' })
    a = await w.addMedia(a.id, 'Ines.docx', strToU8('word'))
    let b = await w.create('lore', 'Salt')
    b = await w.addMedia(b.id, 'Map.png', strToU8('png'))
    // A board uses the same file as the dropped entry: it stays.
    const board = await w.createBoard('Maps')
    await w.saveBoard({
      ...board,
      items: [{ id: 'i', file: b.media[0]!, caption: 'Map', type: 'image' }],
    })

    await w.erase([a.id, b.id])
    expect(w.get(a.id)).toBeUndefined()
    expect(await fs.exists(a.path)).toBe(false)
    expect(await fs.exists(a.media[0]!)).toBe(false)
    expect(await fs.exists(b.media[0]!)).toBe(true)
    expect(await fs.exists('.trash/World/Interviews/2019/Ines.md')).toBe(false)

    await w.removeEmptyFolders([dir, sub])
    expect(w.allFolders()).not.toContain('Interviews')
    expect(await fs.exists('World/Interviews')).toBe(false)
  })

  it('keeps a folder that still holds something, and every kind folder', async () => {
    const fs = new MemoryFs({ 'World/.keep': '' })
    const w = await World.open(fs, 'World')
    const dir = await w.createFolderIn('', 'Notes')
    await w.create('custom', 'Kept', {}, { folder: 'Notes' })
    await w.create('lore', 'Salt')
    await w.removeEmptyFolders([dir, 'Lore'])
    expect(w.allFolders()).toEqual(expect.arrayContaining(['Notes', 'Lore']))
  })
})

describe('a zipped document', () => {
  it('is read without its pictures, and refused past the size it may unzip to', async () => {
    const doc = zipSync({
      'word/document.xml': strToU8(
        '<?xml version="1.0"?><w:document xmlns:w="w"><w:body><w:p><w:r><w:t>Hi</w:t></w:r></w:p></w:body></w:document>',
      ),
      'word/media/photo.png': new Uint8Array(4096),
    })
    expect(Object.keys(unzipXml(doc))).toEqual(['word/document.xml'])
    expect(() => unzipXml(doc, 10)).toThrow()
    expect((await documentText('a.docx', doc))?.text).toBe('Hi')
  })
})
