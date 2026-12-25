import { describe, expect, it } from 'vitest'
import {
  BUILTIN_SKILLS,
  DEFAULT_GUARDS,
  newChangeSet,
  runTool,
  type Book,
  type ToolCtx,
} from '../src'
import { makeBook } from './helpers'

const ctx = (b: Book): ToolCtx => ({
  book: b,
  mode: 'auto',
  changes: newChangeSet('t', 'm'),
  guards: DEFAULT_GUARDS,
  skills: BUILTIN_SKILLS,
  loaded: [],
})

describe('the book tool', () => {
  it('reads the settings and the extensions on', async () => {
    const b = await makeBook()
    await b.vault.saveProject({ genre: 'romance', extensions: ['people', 'places'] })
    const r = await runTool('book', { action: 'get' }, ctx(b))
    expect(r.content).toContain('Fiction, romance')
    expect(r.content).toContain('Extensions on: people, places.')
    expect(r.content).toContain('Notebook kinds: character, group, app, place.')
  })

  it('turns an extension on, and asks before turning one off', async () => {
    const b = await makeBook()
    await b.vault.saveProject({ extensions: ['people'] })
    const c = ctx(b)
    await runTool('book', { action: 'extension', extension: 'languages', on: true }, c)
    expect(b.vault.project.extensions).toEqual(['people', 'languages'])
    const r = await runTool('book', { action: 'extension', extension: 'people', on: false }, c)
    expect(r.content).toBe('Waiting for the writer to confirm.')
    expect(c.pause?.question).toContain('Turn off people?')
    expect(b.vault.project.extensions).toEqual(['people', 'languages'])
  })

  it('reads the AI setup and puts the book on another kind from its settings file', async () => {
    const b = await makeBook()
    const c = ctx(b)
    const r = await runTool('book', { action: 'get' }, c)
    expect(r.content).toContain('AI setup: not chosen (Balanced).')
    await runTool('book', { action: 'setup', setup: 'Local' }, c)
    const saved = JSON.parse(await b.vault.fs.read('.shiro/settings.json')) as {
      ai: { setup: string; kind: string }
    }
    expect(saved.ai).toMatchObject({ setup: 'local', kind: 'local' })
    // Off Local, the book's text may leave this computer: that asks, even in Auto.
    const off = await runTool('book', { action: 'setup', setup: 'best' }, c)
    expect(off.content).toBe('Waiting for the writer to confirm.')
    expect(c.pause?.question).toContain('off this computer')
  })

  it('uses the app’s setups by name where it has them', async () => {
    const b = await makeBook()
    let on = 'balanced'
    const c: ToolCtx = {
      ...ctx(b),
      setups: {
        list: () => [
          { id: 'balanced', name: 'Balanced', kind: 'balanced' },
          { id: 's1', name: 'Thriller drafts', kind: 'best' },
        ],
        current: () => on,
        use: async (id) => {
          on = id
        },
      },
    }
    expect((await runTool('book', { action: 'get' }, c)).content).toContain(
      'Setups: Balanced [balanced], Thriller drafts [s1] (best).',
    )
    const r = await runTool('book', { action: 'setup', setup: 'thriller drafts' }, c)
    expect(r.content).toBe('The book runs on Thriller drafts now.')
    expect(on).toBe('s1')
  })
})
