import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import {
  MemoryFs,
  plainForm,
  projectMaps,
  referencedPaths,
  referencedPathsIn,
  References,
} from '../src'

const IMG = 'assets/images/harbour at dawn.jpg'

describe('one definition of referenced', () => {
  const forms: [string, string][] = [
    ['a markdown image', `![The harbour](${IMG})`],
    ['a markdown image, percent-encoded', `![The harbour](${encodeURI(IMG)})`],
    ['an HTML image', `<img src="${IMG}" alt="">`],
    ['an HTML image with entities', '<img src="assets/images/fish&amp;chips.jpg">'],
    ['a World media list', `---\nid: a\nmedia:\n  - ${IMG}\n---\nThe port.`],
    ['a cover in the publish info', JSON.stringify({ publish: { cover: IMG } })],
    ['a pen name photo', JSON.stringify({ penName: { photo: { path: IMG } } })],
    ['a chapter heading image', JSON.stringify({ meta: { headingImage: IMG } })],
    ['a relative reference', `![x](../../${IMG})`],
    ['a file named beside its whiteboard', '{"type":"file","file":"harbour at dawn.jpg"}'],
  ]
  for (const [what, text] of forms)
    it(`finds ${what}`, () => {
      const r = new References([text])
      const path = what.includes('entities') ? 'assets/images/fish&chips.jpg' : IMG
      expect(r.mentions(path)).toBe(true)
    })

  it('matches Unicode forms either way', () => {
    const nfd = 'assets/images/café.png'.normalize('NFD')
    const nfc = 'assets/images/café.png'.normalize('NFC')
    expect(new References([`![](${nfc})`]).mentions(nfd)).toBe(true)
    expect(new References([`![](${nfd})`]).mentions(nfc)).toBe(true)
    expect(plainForm('a%20b&amp;c\\d')).toBe('a b&c/d')
  })

  it('does not count a longer name that only contains it', () => {
    const r = new References(['![](assets/images/harbour-2.jpg)', 'see myharbour.jpg'])
    expect(r.mentions('assets/images/harbour.jpg')).toBe(false)
    expect(r.mentions('assets/images/harbour-2.jpg')).toBe(true)
  })

  it('reads every part of a cloud document, .shiro included, and private documents', () => {
    const doc = new Y.Doc()
    const m = projectMaps(doc)
    m.files.set('.shiro/alternatives/s1/a.md', new Y.Text('![](assets/images/alt.png)'))
    m.files.set('.shiro/history/1.json', new Y.Text('{"before":"![](assets/images/old.png)"}'))
    m.canvasNodes.set('World/b.canvas\u0000n1', '{"type":"file","file":"World/Places/map.png"}')
    m.keyedItems.set('x\u0000c\u0000k\u0000p', '"assets/images/keyed.png"')
    const mine = new Y.Doc()
    projectMaps(mine).files.set(
      '.shiro/conversations/c.json',
      new Y.Text('{"attachments":[{"path":"assets/attachments/scan.pdf"}]}'),
    )
    const all = [
      'assets/images/alt.png',
      'assets/images/old.png',
      'World/Places/map.png',
      'assets/images/keyed.png',
      'assets/attachments/scan.pdf',
      'assets/images/nobody.png',
    ]
    const shared = referencedPaths(doc, all)
    expect(shared.has('assets/attachments/scan.pdf')).toBe(false)
    expect(shared.has('assets/images/nobody.png')).toBe(false)
    const both = referencedPaths([doc, mine], all)
    expect([...both].sort()).toEqual(all.filter((p) => !p.includes('nobody')).sort())
  })

  it('reads every text file of a vault, the trash and .shiro included', async () => {
    const fs = new MemoryFs()
    await fs.write('.trash/Manuscript/old.md', '![](assets/images/trashed.png)')
    await fs.write('.shiro/project.json', '{"publish":{"cover":"assets/cover.jpg"}}')
    await fs.writeBytes('assets/images/trashed.png', new Uint8Array([1]))
    const used = await referencedPathsIn(fs, [
      'assets/images/trashed.png',
      'assets/cover.jpg',
      'assets/images/free.png',
    ])
    expect([...used].sort()).toEqual(['assets/cover.jpg', 'assets/images/trashed.png'])
  })
})
