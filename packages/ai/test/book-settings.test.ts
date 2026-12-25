import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { activeProcess, bookNames, bookOf } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  BUILTIN_SKILLS,
  DEFAULT_GUARDS,
  applyProposal,
  createShiroMcp,
  listProposals,
  newChangeSet,
  runShiroTool,
  runTool,
  type Book,
  type McpHost,
  type ToolCtx,
} from '../src'
import { makeBook, sceneId } from './helpers'

const ctx = (book: Book, mode: ToolCtx['mode'] = 'auto'): ToolCtx => ({
  book,
  mode,
  changes: newChangeSet('t', 'm'),
  guards: DEFAULT_GUARDS,
  skills: BUILTIN_SKILLS,
  loaded: [],
})

describe('the book tool: settings and structure', () => {
  it('sets what the book is, its names and its process, as the settings pages do', async () => {
    const b = await makeBook()
    const c = ctx(b)
    const r = await runTool(
      'book',
      {
        action: 'set',
        genre: 'fantasy',
        audience: 'young-adult',
        notebook: 'Atlas',
        chapter_word: 'story',
        chapter_numbers: 'part',
        process: 'snowflake',
      },
      c,
    )
    expect(r.isError).toBeFalsy()
    const v = b.vault
    expect(bookOf(v.project, v.series)).toMatchObject({
      genre: 'fantasy',
      fiction: true,
      audience: 'young-adult',
      notebook: 'Atlas',
    })
    expect(bookNames(v.project, v.series).chapter).toBe('story')
    expect(v.project.chapterNumbers).toBe('part')
    expect(activeProcess(v)?.def.id).toBe('snowflake')
    await runTool('book', { action: 'set', step: 'One sentence', step_state: 'done' }, c)
    expect(activeProcess(v)?.state.steps).toEqual({ sentence: 'done' })
    const got = await runTool('book', { action: 'get' }, c)
    expect(got.content).toContain('Chapters are called story, scenes scene (auto).')
    expect(got.content).toContain('One sentence [sentence] done')
    // A genre decides fiction; only prose has an editor.
    expect((await runTool('book', { action: 'set', fiction: false }, c)).isError).toBe(true)
    expect((await runTool('book', { action: 'set', format: 'poetry' }, c)).isError).toBe(true)
  })

  it('calls chapters by any word the writer gives', async () => {
    const b = await makeBook()
    const c = ctx(b)
    expect(
      (await runTool('book', { action: 'set', chapter_word: 'Lesson' }, c)).isError,
    ).toBeFalsy()
    expect(bookNames(b.vault.project, b.vault.series).ownWord).toBe('Lesson')
    expect(b.vault.chapterTitle(2)).toBe('Lesson 2')
    expect((await runTool('book', { action: 'get' }, c)).content).toContain(
      'Chapters are called "Lesson" (the writer\'s own word)',
    )
    await runTool('book', { action: 'set', chapter_word: 'auto' }, c)
    expect(bookNames(b.vault.project, b.vault.series).ownWord).toBeNull()
    expect((await runTool('book', { action: 'set', chapter_word: 'Day {n} {n}' }, c)).isError).toBe(
      true,
    )
  })

  it('turning the book non-fiction moves its Notebook, and the World follows', async () => {
    const b = await makeBook()
    await runTool('book', { action: 'set', fiction: false }, ctx(b))
    expect(b.world?.root).toBe('Research')
    expect(b.world?.find('Mara Vey')).toBeDefined()
  })

  it('lists the structures and gives the book one; changing it asks when scenes carry beats', async () => {
    const b = await makeBook()
    const c = ctx(b)
    const list = await runTool('book', { action: 'structure' }, c)
    expect(list.content).toContain('[save-the-cat]')
    expect(list.content).toContain('Scene structures:')
    await runTool('book', { action: 'structure', structure: 'save-the-cat' }, c)
    expect(b.vault.project.structure).toBe('save-the-cat')
    await b.vault.updateMeta(sceneId(b, 'The Harbour'), { structure_beat: 'Catalyst' })
    const input = { action: 'structure', structure: 'none' }
    const r = await runTool('book', input, c)
    expect(r.content).toBe('Waiting for the writer to confirm.')
    expect(c.pause?.question).toContain('1 scene loses its beat')
    const yes = { ...ctx(b), approved: [{ tool: 'book', input }] }
    expect((await runTool('book', input, yes)).content).toContain('Removed the book’s structure')
    expect(b.vault.project.structure).toBeUndefined()
    expect(b.vault.node(sceneId(b, 'The Harbour'))!.meta.structure_beat).toBeUndefined()
  })

  it('lists a structure learned into a skill and gives it to the book', async () => {
    const b = await makeBook()
    const learned = {
      name: 'heist-shape',
      description: 'The shape of a heist',
      kind: 'craft' as const,
      languages: ['en' as const],
      short: '',
      body: 'Beats.',
      where: 'account' as const,
      files: {
        'structure.md':
          '---\nstructure: book\nname: Heist shape\n---\n\n## The crew · 10%\n\nGather them.\n\n## The job · 60%\n\nIt goes wrong.\n',
      },
    }
    const c = { ...ctx(b), skills: [...BUILTIN_SKILLS, learned] }
    const list = await runTool('book', { action: 'structure' }, c)
    expect(list.content).toContain('Heist shape [heist-shape]')
    await runTool('book', { action: 'structure', structure: 'Heist shape' }, c)
    expect(b.vault.project.structure).toBe('heist-shape')
  })

  it('over MCP, suggested, set and structure are proposals the writer applies', async () => {
    const b = await makeBook()
    const host: McpHost = { client: 'Claude', suggests: true, book: async () => b }
    const server = createShiroMcp(host)
    const [x, y] = InMemoryTransport.createLinkedPair()
    await server.connect(x)
    const client = new Client({ name: 'test', version: '1' })
    await client.connect(y)
    const r = await client.callTool({
      name: 'suggest',
      arguments: {
        tool: 'book',
        input: { action: 'set', shape: 'collection', scene_word: 'section' },
      },
    })
    expect(r.structuredContent).toMatchObject({ status: 'proposed' })
    const s = await client.callTool({
      name: 'suggest',
      arguments: { tool: 'book', input: { action: 'structure', structure: 'three-act' } },
    })
    expect(s.structuredContent).toMatchObject({ status: 'proposed' })
    expect(bookOf(b.vault.project, b.vault.series).shape).toBe('book')
    expect(b.vault.project.structure).toBeUndefined()
    for (const p of await listProposals(b))
      await applyProposal(b, p.change.id, undefined, {
        run: (tool, input) => runShiroTool(host, tool, input),
      })
    expect(bookOf(b.vault.project, b.vault.series).shape).toBe('collection')
    expect(bookNames(b.vault.project, b.vault.series).scene).toBe('section')
    expect(b.vault.project.structure).toBe('three-act')
  })
})
