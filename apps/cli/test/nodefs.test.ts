import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Vault } from '@shiro/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NodeFs } from '../src/nodefs.js'

let dir = ''
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'shiro-nodefs-'))
  await mkdir(join(dir, 'Manuscript'))
})
afterEach(() => rm(dir, { recursive: true, force: true }))

const scene = (id: string, body: string) => `---\nid: ${id}\ntype: scene\n---\n\n${body}\n`

describe('a project folder on disk', () => {
  it('never reads a file in another encoding as text, so never saves over it', async () => {
    // Written by an old editor in Windows-1252: not valid UTF-8.
    const latin1 = Buffer.from(
      scene('01AAAAAAAAAAAAAAAAAAAAAAAA', '\xc9t\xe9 \xe0 la mer.'),
      'latin1',
    )
    await writeFile(join(dir, 'Manuscript/01 Ete.md'), latin1)
    await writeFile(
      join(dir, 'Manuscript/02 Hiver.md'),
      scene('01BBBBBBBBBBBBBBBBBBBBBBBB', 'Déjà.'),
    )
    const fs = new NodeFs(dir)
    await expect(fs.read('Manuscript/01 Ete.md')).rejects.toThrow()
    const v = await Vault.open(fs, 'T')
    // The rest of the book opens; the file is named as one Shiro cannot read.
    expect(v.unreadable).toEqual(['Manuscript/01 Ete.md'])
    expect(v.scenes().map((n) => n.title)).toEqual(['Hiver'])
    for (const n of v.scenes()) await v.updateMeta(n.id, { status: 'Done' })
    expect((await readFile(join(dir, 'Manuscript/01 Ete.md'))).equals(latin1)).toBe(true)
  })

  it('reads UTF-8 as before, with its byte order mark if it has one', async () => {
    const text = `${String.fromCharCode(0xfeff)}${scene('A', 'Été à la mer. 海。')}`
    await writeFile(join(dir, 'Manuscript/01 Ete.md'), text)
    expect(await new NodeFs(dir).read('Manuscript/01 Ete.md')).toBe(text)
  })

  it('lists a scene linked into the project, as the desktop app lists it', async () => {
    const outside = await mkdtemp(join(tmpdir(), 'shiro-nodefs-out-'))
    try {
      await writeFile(join(outside, 'real.md'), 'A scene kept in another folder.\n')
      await symlink(join(outside, 'real.md'), join(dir, 'Manuscript/01 Linked.md'))
      await symlink(join(outside, 'gone.md'), join(dir, 'Manuscript/02 Broken.md'))
      await symlink(outside, join(dir, 'Manuscript/03 Folder'))
      const v = await Vault.open(new NodeFs(dir), 'T')
      expect(v.scenes().map((s) => s.title)).toEqual(['Linked'])
      expect(v.bodyOf(v.scenes()[0]!.id)).toBe('A scene kept in another folder.\n')
      // A linked folder is not followed, and a link that leads nowhere is left out.
      expect(v.manuscript.children).toHaveLength(1)
    } finally {
      await rm(outside, { recursive: true, force: true })
    }
  })

  it('never renames over a file that is there', async () => {
    const fs = new NodeFs(dir)
    await fs.write('a.md', 'moving')
    await fs.write('b.md', 'already here')
    await expect(fs.rename('a.md', 'b.md')).rejects.toThrow('Already exists')
    expect(await fs.read('b.md')).toBe('already here')
    expect(await fs.read('a.md')).toBe('moving')
    await fs.rename('a.md', 'c/d.md')
    expect(await fs.read('c/d.md')).toBe('moving')
  })
})
