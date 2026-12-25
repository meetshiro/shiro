import { describe, expect, it } from 'vitest'
import {
  isPrivatePath,
  MemoryFs,
  movePrivateFiles,
  parsePrivateDoc,
  privateDocName,
  PrivateRoutedFs,
} from '../src'

describe('private files of a cloud project', () => {
  it('routes conversations, drafts and private comments to the writer’s own store', async () => {
    const shared = new MemoryFs()
    const mine = new MemoryFs()
    const fs = new PrivateRoutedFs(shared, mine)
    await fs.write('.shiro/conversations/a.json', '{}')
    await fs.write('.shiro/private/comments.json', '[]')
    await fs.write('.shiro/comments.json', '[]')
    await fs.write('Manuscript/One.md', 'Text')
    expect(await mine.exists('.shiro/conversations/a.json')).toBe(true)
    expect(await shared.exists('.shiro/conversations/a.json')).toBe(false)
    expect(await shared.exists('.shiro/comments.json')).toBe(true)
    const names = (await fs.list('.shiro')).map((e) => e.name)
    expect(names).toEqual(['comments.json', 'conversations', 'private'])
    expect(await fs.read('.shiro/conversations/a.json')).toBe('{}')
  })

  it('moves what older builds kept in the shared document', async () => {
    const shared = new MemoryFs()
    const mine = new MemoryFs()
    await shared.write('.shiro/conversations/a.json', '{"id":"a"}')
    await shared.write('.shiro/drafts/s.json', '{}')
    await shared.write('.shiro/comments.json', '[]')
    expect(await movePrivateFiles(shared, mine)).toBe(2)
    expect(await mine.read('.shiro/conversations/a.json')).toBe('{"id":"a"}')
    expect(await shared.exists('.shiro/conversations/a.json')).toBe(false)
    expect(await shared.exists('.shiro/comments.json')).toBe(true)
  })

  it('leaves files shared, and keeps both copies when they differ', async () => {
    const shared = new MemoryFs()
    const mine = new MemoryFs()
    await shared.write('.shiro/conversations/a.json', '{"id":"a","v":2}')
    await mine.write('.shiro/conversations/a.json', '{"id":"a","v":1}')
    await shared.writeBytes('.shiro/conversations/scan.png', new Uint8Array([1, 2, 3]))
    expect(await movePrivateFiles(shared, mine)).toBe(1)
    expect(await mine.read('.shiro/conversations/a.json')).toBe('{"id":"a","v":1}')
    expect(await mine.read('.shiro/conversations/a (2).json')).toBe('{"id":"a","v":2}')
    expect(await shared.readBytes('.shiro/conversations/scan.png')).toEqual(
      new Uint8Array([1, 2, 3]),
    )
  })

  it('refuses a file in a private path, which would not survive a reload', async () => {
    const fs = new PrivateRoutedFs(new MemoryFs(), new MemoryFs())
    await expect(fs.writeBytes('.shiro/drafts/x.png', new Uint8Array([1]))).rejects.toThrow()
    // Nor moved there: the shared copy stays.
    await fs.writeBytes('assets/x.png', new Uint8Array([1]))
    await expect(fs.rename('assets/x.png', '.shiro/drafts/x.png')).rejects.toThrow()
    expect(await fs.exists('assets/x.png')).toBe(true)
  })

  it('names private documents per project and writer', () => {
    expect(privateDocName('p1', 'u1')).toBe('p1/private/u1')
    expect(parsePrivateDoc('p1/private/u1')).toEqual({ project: 'p1', user: 'u1' })
    expect(parsePrivateDoc('p1')).toBeNull()
    expect(isPrivatePath('.shiro/drafts/x.json')).toBe(true)
    expect(isPrivatePath('.shiro/draftsx')).toBe(false)
  })
})
