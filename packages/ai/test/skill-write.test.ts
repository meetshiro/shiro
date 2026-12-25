import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'
import {
  BUILTIN_SKILLS,
  DEFAULT_GUARDS,
  createShiroMcp,
  listProposals,
  newChangeSet,
  projectSkills,
  runShiroTool,
  readBookSound,
  runTool,
  writeBookSound,
  type Book,
  type McpHost,
  type Skill,
  type ToolCtx,
} from '../src'
import { makeBook } from './helpers'

const text = (r: { content: unknown }) =>
  (r.content as { type: string; text?: string }[]).map((c) => c.text ?? '').join('\n')

/** The writer's account library as Shiro Cloud keeps it: what an agent saves, it reads back. */
function accountLibrary(start: Skill[] = []) {
  const library = new Map<string, Skill>(start.map((s) => [s.name, s]))
  return {
    library,
    host: {
      skills: async () => [...library.values()],
      saveSkill: async (s: Skill) => void library.set(s.name, s),
      deleteSkill: async (n: string) => void library.delete(n),
    } satisfies Partial<McpHost>,
  }
}

const MY_VOICE_BODY =
  'Short declaratives, then one long sentence that turns. Dry humour, no adverbs in dialogue tags.'

const ctx = (book: Book, extra: Partial<ToolCtx> = {}): ToolCtx => ({
  book,
  mode: 'auto',
  changes: newChangeSet('t', 'm'),
  guards: DEFAULT_GUARDS,
  skills: [...BUILTIN_SKILLS],
  loaded: [],
  ...extra,
})

async function connect(book: Book, role: 'edit' | 'suggest', extra: Partial<McpHost> = {}) {
  const server = createShiroMcp({
    client: 'Claude',
    ...(role === 'suggest' ? { suggests: true } : {}),
    book: async () => book,
    ...extra,
  })
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(b)
  return client
}

describe('writing skills', () => {
  it('creates, updates and deletes a skill in the writer’s library, never in the project', async () => {
    const b = await makeBook()
    const library = new Map<string, Skill>()
    const lends = {
      saveSkill: async (s: Skill) => void library.set(s.name, s),
      deleteSkill: async (n: string) => void library.delete(n),
    }
    const c = ctx(b, lends)
    const made = await runTool(
      'skill',
      {
        action: 'create',
        title: 'Salt and storms',
        description: 'Use when writing sea scenes.',
        body: 'Name the wind. Keep the boats real.',
        files: { 'examples.md': 'The sou’wester came in low.' },
      },
      c,
    )
    expect(made.content).toBe("Added the skill salt-and-storms to the writer's library.")
    expect(library.get('salt-and-storms')).toMatchObject({
      name: 'salt-and-storms',
      title: 'Salt and storms',
      kind: 'craft',
      where: 'account',
      body: 'Name the wind. Keep the boats real.',
      files: { 'examples.md': 'The sou’wester came in low.' },
    })
    expect(await projectSkills(b.vault.fs)).toEqual([])
    // The same turn can load what it wrote.
    expect(
      (await runTool('skill', { action: 'load', name: 'salt-and-storms' }, c)).content,
    ).toContain('Name the wind')
    await runTool(
      'skill',
      {
        action: 'update',
        name: 'salt-and-storms',
        kind: 'reference',
        files: { 'examples.md': '' },
      },
      c,
    )
    expect(library.get('salt-and-storms')!.kind).toBe('reference')
    expect(library.get('salt-and-storms')!.files).toBeUndefined()
    const input = { action: 'delete', name: 'salt-and-storms' }
    expect((await runTool('skill', input, c)).content).toBe('Waiting for the writer to confirm.')
    await runTool('skill', input, {
      ...ctx(b, { ...lends, skills: [...library.values(), ...BUILTIN_SKILLS] }),
      approved: [{ tool: 'skill', input }],
    })
    expect(library.size).toBe(0)
  })

  it('leaves the book’s own style and voices alone', async () => {
    const b = await makeBook()
    const style: Skill = {
      ...BUILTIN_SKILLS[0]!,
      name: 'book-style',
      kind: 'style',
      where: 'project',
    }
    const r = await runTool(
      'skill',
      { action: 'update', name: 'book-style', body: 'x' },
      ctx(b, {
        skills: [style, ...BUILTIN_SKILLS],
        saveSkill: async () => {},
        deleteSkill: async () => {},
      }),
    )
    expect(r.content).toContain('read only')
  })

  it('keeps gallery and built-in skills read only, and checks names', async () => {
    const b = await makeBook()
    const gallery: Skill = {
      ...BUILTIN_SKILLS[0]!,
      name: 'noir',
      where: 'account',
      gallery: { listing: 'l1', version: 1, hash: 'h' },
    }
    const c = ctx(b, { skills: [gallery, ...BUILTIN_SKILLS] })
    const r = await runTool(
      'skill',
      { action: 'update', name: 'noir', body: 'x' },
      { ...c, saveSkill: async () => {}, deleteSkill: async () => {} },
    )
    expect(r.content).toContain('read only')
    const lent = { ...c, saveSkill: async () => {}, deleteSkill: async () => {} }
    const builtin = await runTool(
      'skill',
      { action: 'delete', name: BUILTIN_SKILLS[0]!.name },
      lent,
    )
    expect(builtin.content).toContain('read only')
    const bad = await runTool(
      'skill',
      { action: 'create', name: '!!!', description: 'x', body: 'y' },
      lent,
    )
    expect(bad.isError).toBe(true)
    const nowhere = await runTool(
      'skill',
      { action: 'create', name: 'a', description: 'x', body: 'y' },
      c,
    )
    expect(nowhere.content).toContain('not reachable here')
    expect(await projectSkills(b.vault.fs)).toEqual([])
  })

  it('over MCP, saves to the writer’s library in Auto and proposes in Manual', async () => {
    const b = await makeBook()
    const saved: Skill[] = []
    const removed: string[] = []
    const host = {
      skills: async () => saved,
      saveSkill: async (s: Skill) => void saved.push(s),
      deleteSkill: async (n: string) => void removed.push(n),
    }
    const auto = await connect(b, 'edit', host)
    const r = await auto.callTool({
      name: 'skill',
      arguments: {
        action: 'create',
        name: 'tidal',
        description: 'Use for tides.',
        body: 'Tides turn twice a day.',
      },
    })
    expect(r.structuredContent).toMatchObject({ status: 'done' })
    expect(saved.map((s) => [s.name, s.where])).toEqual([['tidal', 'account']])
    // Deleting is the writer's own yes, even with an old client's confirmed: it waits in Shiro.
    const del = await auto.callTool({
      name: 'skill',
      arguments: { action: 'delete', name: 'tidal', confirmed: true },
    })
    expect(del.structuredContent).toMatchObject({ status: 'proposed' })
    expect(removed).toEqual([])
    const ran = await runShiroTool({ client: 'Claude', book: async () => b, ...host }, 'skill', {
      action: 'delete',
      name: 'tidal',
    })
    expect(ran.ok).toBe(true)
    expect(removed).toEqual(['tidal'])

    const manual = await connect(b, 'suggest', host)
    const m = await manual.callTool({
      name: 'suggest',
      arguments: {
        tool: 'skill',
        input: { action: 'create', name: 'harbour', description: 'Use.', body: 'Ropes.' },
      },
    })
    expect(m.structuredContent).toMatchObject({ status: 'proposed' })
    expect(await projectSkills(b.vault.fs)).toEqual([])
    expect((await listProposals(b))[0]!.change.ops[0]).toMatchObject({
      kind: 'action',
      tool: 'skill',
    })
  })

  // Demo 2, P3 then P6: Claude saves "My voice" from the first chapters, and in the same chat
  // writes scene four in it. Shiro Cloud builds a server per request, so each call gets its own.
  it('over MCP, loads the style the writer just saved, by its title, with no failed call', async () => {
    const b = await makeBook()
    // An older copy of the book's own that shares the name never hides the writer's.
    await b.vault.fs.mkdir('.shiro/skills/my-voice')
    await b.vault.fs.write(
      '.shiro/skills/my-voice/SKILL.md',
      '---\nname: my-voice\ndescription: An old copy\nkind: style\n---\n\nOld rules.\n',
    )
    const { library, host } = accountLibrary()
    const made = await (
      await connect(b, 'edit', host)
    ).callTool({
      name: 'skill',
      arguments: {
        action: 'create',
        title: 'My voice',
        kind: 'style',
        description:
          "Use when writing this book's prose: the writer's voice from chapters 1 and 2.",
        body: MY_VOICE_BODY,
      },
    })
    expect(made.isError).toBeFalsy()
    expect(made.structuredContent).toMatchObject({ status: 'done' })
    expect(library.get('my-voice')).toMatchObject({ title: 'My voice', kind: 'style' })

    for (const name of ['My voice', 'my voice', 'my-voice', '“My Voice”']) {
      const c = await connect(b, 'edit', host)
      const r = await c.callTool({ name: 'skill_read', arguments: { action: 'load', name } })
      expect(r.isError, name).toBeFalsy()
      expect(text(r)).toContain(MY_VOICE_BODY)
    }
    // The list names it with its title, so the agent finds it.
    const c = await connect(b, 'edit', host)
    const list = await c.callTool({ name: 'skill_read', arguments: { action: 'list' } })
    expect(text(list)).toMatch(/my-voice "My voice" \(style, the writer's library/)
  })

  it('an agent that only suggests loads it too: loading changes nothing', async () => {
    const b = await makeBook()
    const { host } = accountLibrary([
      {
        name: 'my-voice',
        title: 'My voice',
        description: 'The writer’s voice',
        kind: 'style',
        languages: ['en'],
        short: '',
        body: MY_VOICE_BODY,
        where: 'account',
      },
    ])
    const c = await connect(b, 'suggest', host)
    const r = await c.callTool({
      name: 'skill_read',
      arguments: { action: 'load', name: 'My voice' },
    })
    expect(r.isError).toBeFalsy()
    expect(text(r)).toContain(MY_VOICE_BODY)
  })

  it("in Shiro's own chat, a style waits for the writer unless it is how the book sounds", async () => {
    const b = await makeBook()
    const style: Skill = {
      name: 'my-voice',
      title: 'My voice',
      description: 'The writer’s voice',
      kind: 'style',
      languages: ['en'],
      short: '',
      body: MY_VOICE_BODY,
      where: 'account',
    }
    const c = ctx(b, { skills: [style, ...BUILTIN_SKILLS] })
    const r = await runTool('skill', { action: 'load', name: 'My voice' }, c)
    expect(r.isError).toBe(true)
    expect(r.content).toMatch(/skills menu/)
    await writeBookSound(b.vault.fs, ['my-voice'])
    expect((await runTool('skill', { action: 'load', name: 'My voice' }, c)).content).toBe(
      MY_VOICE_BODY,
    )
  })

  it('says what to do when the name is taken, instead of inviting a new name', async () => {
    const b = await makeBook()
    const { host } = accountLibrary()
    const c = await connect(b, 'edit', host)
    const args = {
      action: 'create',
      title: 'My voice',
      kind: 'style',
      description: 'The writer’s voice.',
      body: MY_VOICE_BODY,
    }
    await c.callTool({ name: 'skill', arguments: args })
    const again = await c.callTool({ name: 'skill', arguments: args })
    expect(again.isError).toBe(true)
    expect(text(again)).toMatch(/already has "My voice" \(my-voice\)/)
    expect(text(again)).toMatch(/update it/)
    expect(text(again)).toMatch(/ask the writer/)
    // The fields say what the writer reads, and that it never names them.
    const tools = await c.listTools()
    const skill = tools.tools.find((t) => t.name === 'skill')!
    const props = skill.inputSchema.properties as Record<string, { description?: string }>
    expect(props.title!.description).toMatch(/Never the writer's name/)
    expect(props.description!.description).toMatch(/never naming the writer/)
  })

  it('says why the library refused a skill, and its limits', async () => {
    const b = await makeBook()
    const { library, host } = accountLibrary()
    const long = Array.from({ length: 70 }, (_, k) => `word${k}`).join(' ')
    const c = await connect(b, 'edit', host)
    const r = await c.callTool({
      name: 'skill',
      arguments: {
        action: 'create',
        title: 'My voice',
        kind: 'style',
        description: 'The writer’s voice.',
        body: `Write like this:\n\n> ${long}\n`,
      },
    })
    expect(r.isError).toBe(true)
    expect(text(r)).toMatch(/not saved: A quote is longer than 60 words/)
    expect(library.size).toBe(0)
    const skill = (await c.listTools()).tools.find((t) => t.name === 'skill')!
    const props = skill.inputSchema.properties as Record<string, { description?: string }>
    expect(props.body!.description).toMatch(/at most 60 words/)
    expect(props.short!.description).toMatch(/at most 600/)
  })

  it('names a library style as how the book sounds, and the card and list follow', async () => {
    const b = await makeBook()
    const { host } = accountLibrary([
      {
        name: 'my-voice',
        title: 'My voice',
        description: 'The writer’s voice',
        kind: 'style',
        languages: ['en'],
        short: '',
        body: MY_VOICE_BODY,
        where: 'account',
      },
    ])
    const c = await connect(b, 'edit', host)
    const set = await c.callTool({
      name: 'skill',
      arguments: { action: 'sound', styles: ['My voice'] },
    })
    expect(set.isError).toBeFalsy()
    expect(text(set)).toMatch(/This book is written in My voice now/)
    expect(await readBookSound(b.vault.fs)).toEqual(['my-voice'])
    const card = await c.callTool({ name: 'project_read', arguments: { action: 'card' } })
    expect(text(card)).toContain(
      'How this book sounds: before you write or revise its prose, load these skills with skill_read and follow them: my-voice ("My voice", a style from the writer\'s library)',
    )
    const list = await c.callTool({ name: 'skill_read', arguments: { action: 'list' } })
    expect(text(list)).toMatch(
      /my-voice "My voice" \(style, the writer's library, how this book sounds\)/,
    )
    const unknown = await c.callTool({
      name: 'skill',
      arguments: { action: 'sound', styles: ['Noir'] },
    })
    expect(unknown.isError).toBe(true)
    expect(text(unknown)).toMatch(/Styles in the writer's library: my-voice \("My voice"\)/)
    await c.callTool({ name: 'skill', arguments: { action: 'sound', styles: [] } })
    expect(await readBookSound(b.vault.fs)).toEqual([])
  })
})
