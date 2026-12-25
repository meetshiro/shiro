import { fieldsFor, sceneKeywords } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  BUILTIN_SKILLS,
  DEFAULT_GUARDS,
  newChangeSet,
  outline,
  runTool,
  undoChangeSet,
  type ToolCtx,
} from '../src'
import { makeBook, sceneId } from './helpers'

// Scene keywords and the project's own fields (docs/fields), as Shiro reads and sets them.
async function bookWithFields() {
  const b = await makeBook()
  await b.vault.saveProject({
    keywords: [{ name: 'Storm', color: 'indigo' }],
    fields: [
      { key: 'tension', name: 'Tension', type: 'rating' },
      { key: 'outcome', name: 'Outcome', type: 'list', options: ['Yes, but', 'No, and'] },
      { key: 'climax', name: 'Climax', type: 'checkbox' },
    ],
  })
  return b
}

const ctx = (book: Awaited<ReturnType<typeof makeBook>>): ToolCtx => ({
  book,
  mode: 'auto',
  changes: newChangeSet('t', 'm'),
  guards: DEFAULT_GUARDS,
  skills: BUILTIN_SKILLS,
  loaded: [],
})

describe('scene keywords and fields for Shiro', () => {
  it('sets them by name, checks values, shows them in the outline and undoes', async () => {
    const b = await bookWithFields()
    const id = sceneId(b, 'The Harbour')
    const c = ctx(b)
    const r = await runTool(
      'structure',
      {
        action: 'set',
        scene: 'The Harbour',
        fields: {
          add_keywords: ['Storm', 'Letters'],
          custom: { tension: 8, Outcome: 'No, and', climax: true },
        },
      },
      c,
    )
    expect(r.isError).toBeFalsy()
    const n = b.vault.node(id)!
    expect(sceneKeywords(n)).toEqual(['Storm', 'Letters'])
    expect(n.meta).toMatchObject({ tension: 8, outcome: 'No, and', climax: true })
    const row = outline(b).find((x) => x.id === id)!
    expect(row.keywords).toEqual(['Storm', 'Letters'])
    expect(row.fields).toEqual(['Tension: 8/10', 'Outcome: No, and', 'Climax: yes'])
    const read = await runTool('read', { what: 'outline' }, c)
    expect(read.content).toContain('Keywords: Storm, Letters. Tension: 8/10; Outcome: No, and')

    await undoChangeSet(b, c.changes)
    expect(sceneKeywords(b.vault.node(id)!)).toEqual([])
    expect(fieldsFor(b.vault.project)).toHaveLength(3)
  })

  it('refuses a field the project does not have, or a value that does not fit', async () => {
    const b = await bookWithFields()
    const c = ctx(b)
    const set = (custom: Record<string, unknown>) =>
      runTool('structure', { action: 'set', scene: 'The Harbour', fields: { custom } }, c)
    expect((await set({ Mood: 'grim' })).content).toContain('Tension (rating)')
    expect((await set({ Outcome: 'Maybe' })).isError).toBe(true)
    expect((await set({ Tension: 'high' })).isError).toBe(true)
    expect((await set({ Tension: null })).isError).toBeFalsy()
  })
})

describe('chapter details for Shiro', () => {
  it('reads a chapter’s summary and target in the outline, before its scenes', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const chapter = b.vault.parentOf(id)!
    await b.vault.updateFolder(chapter.id, { summary: 'Mara comes home.', target: 3000 })
    const read = await runTool('read', { what: 'outline' }, ctx(b))
    const lines = read.content.split('\n')
    const at = lines.findIndex((l) => l.includes('The Harbour'))
    const head = lines.findIndex((l) => l.endsWith('(target 3000 words): Mara comes home.'))
    expect(head).toBeGreaterThanOrEqual(0)
    expect(head).toBeLessThan(at)
    expect(lines[head]).toBe(`${chapter.title} (target 3000 words): Mara comes home.`)
  })
})
