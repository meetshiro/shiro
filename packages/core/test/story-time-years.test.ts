import { describe, expect, it } from 'vitest'
import { formatStoryTime, MemoryFs, parseStoryTime, shiftStoryTime, Vault } from '../src'

const scene = (id: string, fields = '') => `---\nid: ${id}\ntype: scene\n${fields}---\n\nText.\n`
const project = JSON.stringify({ title: 'Salt', type: 'novel', language: 'en' })

describe('a story date in the first century', () => {
  it('is read, shown and moved in its own year', async () => {
    expect(formatStoryTime(parseStoryTime('0064-07-18')!)).toBe('0064-07-18')
    const fs = new MemoryFs({
      '.shiro/project.json': project,
      'Manuscript/01 A/01 Fire.md': scene('S1', 'story_time: "0064-07-18"\n'),
    })
    const v = await Vault.open(fs)
    // Dragged one day later on the timeline.
    expect(await shiftStoryTime(v, 'S1', 1440)).toBe('0064-07-19')
    expect(await fs.read('Manuscript/01 A/01 Fire.md')).toContain('0064-07-19')
    // Years with four digits are read as before.
    expect(formatStoryTime(parseStoryTime('1964-07-18')!)).toBe('1964-07-18')
  })
})
