import { describe, expect, it } from 'vitest'
import { runTool, CHAPTER_PAGE_WORDS } from '../src/agent/tools'
import { newChangeSet } from '../src/agent/changes'
import { DEFAULT_GUARDS } from '../src'
import { makeBook, sceneId } from './helpers'

async function ctxFor(b?: Awaited<ReturnType<typeof makeBook>>) {
  return {
    book: b ?? (await makeBook()),
    mode: 'auto' as const,
    changes: newChangeSet('', 'm'),
    guards: DEFAULT_GUARDS,
    skills: [],
    loaded: [],
  }
}

const words = (n: number, w = 'word') => Array.from({ length: n }, () => w).join(' ')

describe('read what chapter', () => {
  it('reads a chapter’s scenes in order, with paragraph markers', async () => {
    const ctx = await ctxFor()
    const r = await runTool('read', { what: 'chapter', id: 'Chapter 1' }, ctx)
    expect(r.isError).toBeFalsy()
    const text = String(r.content)
    expect(text).toContain('Chapter 1')
    expect(text).toContain('scenes 1 to 3 of 3')
    expect(text.indexOf('The Harbour')).toBeLessThan(text.indexOf('The Wheelhouse'))
    expect(text).toContain('Mara reached the harbour')
    expect(text).toContain('Rousse kept his eyes')
    expect(text).toContain('## 3. Empty')
    expect(text).toContain('End of Chapter 1 (3 scenes).')
  })

  it('pages a long chapter and says where to go on', async () => {
    const b = await makeBook()
    const v = b.vault
    const ch = await v.createFolder(v.manuscript.id, 'Chapter 2')
    const big = Math.floor(CHAPTER_PAGE_WORDS * 0.6)
    for (const t of ['One', 'Two', 'Three']) {
      const s = await v.createScene(ch.id, t)
      await v.saveScene(s.id, `${t} begins. ${words(big)}`)
    }
    const ctx = await ctxFor(b)
    const first = String((await runTool('read', { what: 'chapter', id: ch.id }, ctx)).content)
    expect(first).toContain('One begins.')
    expect(first).not.toContain('Two begins.')
    expect(first).toContain(`Next: read what chapter, id ${ch.id}, from 2.`)
    const next = String(
      (await runTool('read', { what: 'chapter', id: ch.id, from: 2 }, ctx)).content,
    )
    expect(next).toContain('## 2. Two')
    expect(next).toContain('Two begins.')
    expect(next).not.toContain('One begins.')
    const past = await runTool('read', { what: 'chapter', id: ch.id, from: 9 }, ctx)
    expect(past.isError).toBe(true)
  })

  it('keeps a hidden scene’s place but not its text', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Wheelhouse')
    await b.vault.updateMeta(id, { ai: 'never' })
    const r = String(
      (await runTool('read', { what: 'chapter', id: 'Chapter 1' }, await ctxFor(b))).content,
    )
    expect(r).toContain('The writer hid this scene from Shiro.')
    expect(r).not.toContain('Rousse')
    expect(r).not.toContain('The Wheelhouse')
  })

  it('reads a whole part, and refuses a chapter that does not exist', async () => {
    const b = await makeBook()
    const v = b.vault
    const part = await v.createFolder(v.manuscript.id, 'Act Two')
    const c1 = await v.createFolder(part.id, 'The table')
    const c2 = await v.createFolder(part.id, 'The floor')
    await v.saveScene((await v.createScene(c1.id, 'Supper')).id, 'They ate in silence.')
    await v.saveScene((await v.createScene(c2.id, 'Dance')).id, 'The band played late.')
    const ctx = await ctxFor(b)
    const r = String((await runTool('read', { what: 'chapter', id: part.id }, ctx)).content)
    expect(r).toContain('They ate in silence.')
    expect(r).toContain('The band played late.')
    const none = await runTool('read', { what: 'chapter', id: 'Chapter 99' }, ctx)
    expect(none.isError).toBe(true)
  })
})

describe('read what outline, shorter', () => {
  it('gives one line per chapter with depth chapters', async () => {
    const b = await makeBook()
    const v = b.vault
    const ch = await v.createFolder(v.manuscript.id, 'Chapter 2')
    await v.saveScene((await v.createScene(ch.id, 'Night')).id, words(40), { status: 'Draft' })
    const r = String(
      (await runTool('read', { what: 'outline', depth: 'chapters' }, await ctxFor(b))).content,
    )
    const lines = r.split('\n')
    expect(
      lines.some((l) => /^Chapter 1 \[.+\] \(3 scenes, \d+ words, 1 Draft, 2 To do\)$/.test(l)),
    ).toBe(true)
    expect(lines.some((l) => /^Chapter 2 \[.+\] \(1 scene, 40 words, 1 Draft\)$/.test(l))).toBe(
      true,
    )
    expect(r).not.toContain('The Harbour')
    expect(r).toContain('4 scenes,')
  })

  it('outlines one chapter when given its id', async () => {
    const b = await makeBook()
    const v = b.vault
    const ch = await v.createFolder(v.manuscript.id, 'Chapter 2')
    await v.createScene(ch.id, 'Night')
    const r = String(
      (await runTool('read', { what: 'outline', id: 'Chapter 2' }, await ctxFor(b))).content,
    )
    expect(r).toContain('Night')
    expect(r).not.toContain('The Harbour')
  })

  it('says how to read a long outline by chapter', async () => {
    const b = await makeBook()
    const v = b.vault
    const ch = await v.createFolder(v.manuscript.id, 'Chapter 2')
    for (let k = 0; k < 150; k++) await v.createScene(ch.id, `S${k}`)
    const r = String((await runTool('read', { what: 'outline' }, await ctxFor(b))).content)
    expect(r.split('\n')[0]).toBe(
      '153 scenes. For one line per chapter, read the outline with depth chapters; to read a chapter whole, read what chapter.',
    )
    const short = String((await runTool('read', { what: 'outline' }, await ctxFor())).content)
    expect(short).not.toContain('depth chapters')
  })
})
