import { Client } from '@modelcontextprotocol/client'
import { SkillsClient } from '@modelcontextprotocol/client/ext/skills'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'
import {
  BUILTIN_SKILLS,
  createShiroMcp,
  SKILLS_DIR,
  writeBookSound,
  type Book,
  type McpHost,
} from '../src'
import { servedSkill } from '../src/mcp/skills-ext'
import { makeBook } from './helpers'

async function connect(book: Book | Error, extra: Partial<McpHost> = {}) {
  let opened = 0
  const server = createShiroMcp({
    client: 'Claude',
    book: async () => {
      opened++
      if (book instanceof Error) throw book
      return book
    },
    ...extra,
  })
  const [a, b] = InMemoryTransport.createLinkedPair()
  await server.connect(a)
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(b)
  return { client, skills: new SkillsClient(client), opened: () => opened }
}

const mine = {
  name: 'my-beats',
  description: 'My own beats for a mystery',
  kind: 'craft' as const,
  languages: ['en' as const],
  short: '',
  body: 'Beat one: the body.',
  files: { 'examples.md': 'A body in the library.' },
  where: 'account' as const,
}

describe('skills over the MCP Skills extension', () => {
  it('declares the extension and answers the handshake without opening the book', async () => {
    const { client, skills, opened } = await connect(await makeBook())
    expect(skills.supported).toBe(true)
    await client.listTools()
    expect(opened()).toBe(0)
  })

  it("serves how to work with Shiro and Shiro's skills, verified, and leaves the writer's to skill_read", async () => {
    const book = await makeBook()
    await book.vault.fs.mkdir(`${SKILLS_DIR}/harbour-voice`)
    await book.vault.fs.write(
      `${SKILLS_DIR}/harbour-voice/SKILL.md`,
      '---\nname: harbour-voice\ndescription: How the harbour scenes sound\nkind: style\n---\n\nShort sentences, salt in every one.\n',
    )
    const { client, skills, opened } = await connect(book, { skills: async () => [mine] })
    const listed = (await skills.list()).skills
    const names = listed.map((s) => s.frontmatter.name)
    expect(names).toEqual(
      expect.arrayContaining(['shiro-review', 'shiro-revise', 'shiro-delete-book']),
    )
    // A skill the writer (or an agent) saved a moment ago is never one the client holds back.
    expect(names).not.toContain('my-beats')
    expect(names).not.toContain('harbour-voice')
    expect(names.length).toBeGreaterThanOrEqual(BUILTIN_SKILLS.length)
    expect(opened()).toBe(0)

    const one = listed.find((s) => s.frontmatter.name === BUILTIN_SKILLS[0]!.name)!
    expect(one.uri).toBe(`skill://shiro/${BUILTIN_SKILLS[0]!.name}/SKILL.md`)
    const md = await skills.read(one)
    expect(md.verified).toBe(true)
    expect((await skills.get(one.uri)).skill.uri).toBe(one.uri)

    // skill_read loads the writer's, with its files.
    const load = await client.callTool({
      name: 'skill_read',
      arguments: { action: 'load', name: 'my-beats' },
    })
    expect((load.content as { text: string }[])[0]!.text).toContain('Beat one: the body.')
    const ex = await client.callTool({
      name: 'skill_read',
      arguments: { action: 'load', name: 'my-beats', file: 'examples.md' },
    })
    expect((ex.content as { text: string }[])[0]!.text).toBe('A body in the library.')
  })

  it("still serves Shiro's skills when the book does not open", async () => {
    const { skills } = await connect(new Error('No cloud project yet'))
    const names = (await skills.list()).skills.map((s) => s.frontmatter.name)
    expect(names).toContain('shiro-review')
  })

  it('marks a gallery skill as someone else’s guidance and drops names Agent Skills refuses', () => {
    const g = servedSkill({ ...mine, gallery: { listing: 'l', version: 1, hash: 'h' } })!
    expect(g.files['SKILL.md']).toMatch(/Written by someone else/)
    expect(servedSkill({ ...mine, name: 'My Beats' })).toBeNull()
  })

  it("names the book's voice and style on the project card and lets the agent load them", async () => {
    const book = await makeBook()
    await book.vault.fs.mkdir(`${SKILLS_DIR}/book-style`)
    await book.vault.fs.write(
      `${SKILLS_DIR}/book-style/SKILL.md`,
      '---\nname: book-style\ndescription: Spare and wry\nkind: style\n---\n\nKeep it spare.\n',
    )
    const base = {
      languages: ['en' as const],
      short: '',
      body: 'Rules.',
      where: 'account' as const,
    }
    const library = [
      { ...base, name: 'your-voice', description: 'How I write', kind: 'voice' as const },
      {
        ...base,
        name: 'voice-mara',
        description: 'How Mara tells it',
        kind: 'voice' as const,
        pov: ['Mara'],
      },
      { ...base, name: 'noir', title: 'Noir', description: 'Hard-boiled', kind: 'style' as const },
    ]
    const { client } = await connect(book, { skills: async () => library })
    const cardText = async () => {
      const card = await client.callTool({ name: 'project_read', arguments: { action: 'card' } })
      return (card.content as { text: string }[])[0]!.text
    }
    const text = await cardText()
    expect(text).toMatch(/How this book sounds: .*load these skills with skill_read/)
    expect(text).toContain("your-voice (the writer's voice)")
    expect(text).toContain('voice-mara (voice of Mara')
    expect(text).toContain("book-style (the book's own style)")
    expect(text).not.toContain('noir')
    const res = await client.readResource({ uri: 'shiro://project/card' })
    expect((res.contents[0] as { text: string }).text).toContain('How this book sounds:')
    for (const name of ['your-voice', 'voice-mara', 'book-style']) {
      const r = await client.callTool({ name: 'skill_read', arguments: { action: 'load', name } })
      expect(r.isError, name).toBeFalsy()
    }
    // A style of the library the book names in its settings joins them.
    await writeBookSound(book.vault.fs, ['noir'])
    expect(await cardText()).toContain(`noir ("Noir", a style from the writer's library)`)
  })

  it('leaves the card as it was when the book has no voice or style', async () => {
    const { client } = await connect(await makeBook())
    const card = await client.callTool({ name: 'project_read', arguments: { action: 'card' } })
    expect((card.content as { text: string }[])[0]!.text).not.toContain('How this book sounds')
  })
})
