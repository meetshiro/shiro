// A damaged or unusual vault still opens, and nothing in it is lost: files Shiro cannot read
// are left alone, broken settings are copied aside, the trash never erases what it holds.
import { describe, expect, it } from 'vitest'
import { MemoryFs, parseFile, TRASH_LOG, Vault, World, type VaultFs } from '../src'

const scene = (id: string, body: string) => `---\nid: ${id}\ntype: scene\n---\n\n${body}\n`
const project = JSON.stringify({ id: 'P', title: 'T', type: 'novel', language: 'en', schema: 1 })

describe('a damaged vault', () => {
  it('reads front matter after a byte order mark', () => {
    const p = parseFile(String.fromCharCode(0xfeff) + scene('S1', 'Text.'))
    expect(p.data.id).toBe('S1')
    expect(p.body).toBe('Text.\n')
  })

  it('opens when one file cannot be read, leaving it untouched', async () => {
    const fs = new MemoryFs({
      '.shiro/project.json': project,
      'Manuscript/01 Good.md': scene('S1', 'Fine.'),
      'Manuscript/02 Latin1.md': 'café',
    })
    const read = fs.read.bind(fs)
    fs.read = async (p: string) => {
      if (p.endsWith('Latin1.md')) throw new Error('stream did not contain valid UTF-8')
      return read(p)
    }
    const v = await Vault.open(fs)
    expect(v.scenes().map((s) => s.id)).toEqual(['S1'])
    expect(v.unreadable).toEqual(['Manuscript/02 Latin1.md'])
    expect(fs.files.get('Manuscript/02 Latin1.md')!.text).toBe('café')
  })

  it('opens with a broken project.json, keeping a copy of it', async () => {
    const fs = new MemoryFs({
      '.shiro/project.json': '{"id": "P", "title": "Half wri',
      'Manuscript/01 Good.md': scene('S1', 'Fine.'),
    })
    const v = await Vault.open(fs, 'Fallback')
    expect(v.project.title).toBe('Fallback')
    expect(v.scenes()).toHaveLength(1)
    const aside = [...fs.files.keys()].find((k) => k.startsWith('.shiro/project.json.broken-'))
    expect(fs.files.get(aside!)!.text).toBe('{"id": "P", "title": "Half wri')
  })

  it('opens and saves with broken order and day files', async () => {
    const fs = new MemoryFs({
      '.shiro/project.json': JSON.stringify({ ...JSON.parse(project), prefixes: false }),
      '.shiro/order.json': '{"Manuscript": ["a.md"',
      '.shiro/stats/days.json': 'not json',
      'Manuscript/a.md': scene('S1', 'Fine.'),
    })
    const v = await Vault.open(fs)
    await v.saveScene('S1', 'Fine, and more.')
    expect((await v.readScene('S1')).body).toBe('Fine, and more.\n')
    const kept = [...fs.files.keys()].filter((k) => k.includes('.broken-'))
    expect(kept).toHaveLength(2)
  })

  it('keeps both scenes when two of the same name go to the trash', async () => {
    const fs = new MemoryFs({ '.shiro/project.json': project })
    const v = await Vault.open(fs)
    const first = await v.createScene(v.manuscript.id, 'Same', undefined, 'First version.')
    await v.trash(first.id)
    const second = await v.createScene(v.manuscript.id, 'Same', undefined, 'Second version.')
    await v.trash(second.id)
    const trashed = [...fs.files.entries()].filter(
      ([k]) => k.startsWith('.trash/') && k !== TRASH_LOG,
    )
    expect(trashed.map(([, f]) => parseFile(f.text).body.trim()).sort()).toEqual([
      'First version.',
      'Second version.',
    ])
  })

  it('keeps both World entries of the same name in the trash', async () => {
    const fs: VaultFs = new MemoryFs({ '.shiro/project.json': project })
    const w = await World.open(fs, 'World')
    const a = await w.create('character', 'Mara')
    await w.trash(a.id)
    const b = await w.create('character', 'Mara')
    await w.trash(b.id)
    const list = await fs.list('.trash/World/Characters')
    expect(list).toHaveLength(2)
  })
})
