import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'
import { BUILTIN_SKILLS, createShiroMcp, SKILLS_DIR, type Book, type McpHost } from '../src'
import { makeBook } from './helpers'

/** A client on a server whose book is counted each time it is asked for. */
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
  return { client, opened: () => opened }
}

describe('skills as MCP prompts', () => {
  it('answers the handshake and the lists without opening the book', async () => {
    // A cloud book is loaded whole to be opened: a client that times out its first answers
    // (claude.ai waits 5 s) must get them without that.
    const { client, opened } = await connect(await makeBook())
    expect(client.getServerCapabilities()?.prompts).toBeDefined()
    await client.listTools()
    await client.listResourceTemplates()
    expect(opened()).toBe(0)
  })

  it('lists the book’s skills, the account’s and the built-in ones, and opens the book for them', async () => {
    const book = await makeBook()
    await book.vault.fs.mkdir(`${SKILLS_DIR}/harbour-voice`)
    await book.vault.fs.write(
      `${SKILLS_DIR}/harbour-voice/SKILL.md`,
      '---\nname: harbour-voice\ndescription: How the harbour scenes sound\n---\n\nShort sentences, salt in every one.\n',
    )
    const { client, opened } = await connect(book, {
      skills: async () => [
        {
          name: 'my beats',
          description: 'My own beats',
          kind: 'craft',
          languages: ['en'],
          short: 'My own beats',
          body: 'Beat one.',
          where: 'account',
        },
      ],
    })
    const names = (await client.listPrompts()).prompts.map((p) => p.name)
    expect(names).toEqual(expect.arrayContaining(['harbour-voice', 'my-beats']))
    expect(names).toEqual(expect.arrayContaining(BUILTIN_SKILLS.map((s) => s.name)))
    expect(opened()).toBeGreaterThan(0)
    const got = await client.getPrompt({ name: 'harbour-voice' })
    expect(got.messages[0]?.content).toEqual({
      type: 'text',
      text: 'Short sentences, salt in every one.',
    })
    await expect(client.getPrompt({ name: 'no-such-skill' })).rejects.toThrow()
  })

  it('still lists the built-in skills when the book does not open', async () => {
    const { client } = await connect(new Error('No cloud project yet'))
    const names = (await client.listPrompts()).prompts.map((p) => p.name)
    expect(names).toEqual(BUILTIN_SKILLS.map((s) => s.name.replace(/[^\w-]/g, '-')))
  })
})
