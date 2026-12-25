import { describe, expect, it } from 'vitest'
import { buildStoryData, MemoryFs, parseQuery, runQuery, Vault } from '../src'

const scene = (id: string, fields = '') => `---\nid: ${id}\ntype: scene\n${fields}---\n\nText.\n`
const project = JSON.stringify({ title: 'Salt', type: 'novel', language: 'en' })

describe('a query sorted by a field some scenes lack', () => {
  async function tensions(order: string) {
    const fs = new MemoryFs({
      '.shiro/project.json': project,
      'Manuscript/01 A/01 a.md': scene('S1', 'tension: 9\n'),
      'Manuscript/01 A/02 b.md': scene('S2'),
      'Manuscript/01 A/03 c.md': scene('S3', 'tension: 2\n'),
      'Manuscript/01 A/04 d.md': scene('S4'),
      'Manuscript/01 A/05 e.md': scene('S5', 'tension: 5\n'),
    })
    const d = buildStoryData({ books: [{ vault: await Vault.open(fs) }], entries: [], types: [] })
    return runQuery(d, parseQuery(`scenes order by ${order}`)).items.map((i) =>
      i.source === 'scenes' ? i.scene.id : null,
    )
  }

  it('sorts those that have it, and puts the others last in their own order', async () => {
    expect(await tensions('tension')).toEqual(['S3', 'S5', 'S1', 'S2', 'S4'])
    expect(await tensions('tension desc')).toEqual(['S1', 'S5', 'S3', 'S2', 'S4'])
  })
})
