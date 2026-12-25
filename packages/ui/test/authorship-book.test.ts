import { MemoryFs, recordAuthorship, Vault } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import { bookAuthorship } from '../src/authorship'

// The report reads the AI log for words that reached a scene without the editor: a scene an
// outside agent wrote over MCP has no record at all, and was "Nothing recorded".

const log = (scene: string, text: string, origin = 'generated', change: string | null = 'c1') =>
  JSON.stringify({
    at: '2026-12-01T15:25:00.000Z',
    scene,
    origin,
    words: text.split(/\s+/).length,
    text,
    model: 'Claude',
    skills: [],
    change,
  })

describe('bookAuthorship', () => {
  it('counts a scene an agent wrote, with no record, as generated', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'T', language: 'en' })
    const body =
      'Mint comes out in the *pink* towel with her hair wrapped up.\n\nWithout the lashes she looks younger.\n'
    const s = await v.createScene(v.manuscript.id, 'Sam showers', undefined, body)
    await fs.write('.shiro/provenance.jsonl', `${log(s.id, body.trim())}\n`)
    const b = await bookAuthorship(v)
    const scene = b.scenes.find((x) => x.id === s.id)!
    expect(scene.status).toBe('none')
    expect(scene.tally.generated).toBe(scene.words)
    expect(scene.tally.unrecorded).toBe(0)
  })

  it('counts an agent edit made while the scene was closed', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'T', language: 'en' })
    const mine = 'I wrote this opening line myself.'
    const s = await v.createScene(v.manuscript.id, 'One', undefined, `${mine}\n`)
    await recordAuthorship(fs, s.id, {
      text: mine,
      runs: [{ from: 0, to: mine.length, o: 'typed' }],
      events: {},
    })
    const added = 'Then the agent added a second paragraph of its own.'
    await v.saveScene(s.id, `${mine}\n\n${added}\n`, {})
    await fs.write('.shiro/provenance.jsonl', `${log(s.id, added, 'generated')}\n`)
    const t = (await bookAuthorship(v)).scenes.find((x) => x.id === s.id)!.tally
    expect(t.typed).toBe(6)
    expect(t.generated).toBe(10)
    expect(t.unrecorded).toBe(0)
  })
})
