import { describe, expect, it } from 'vitest'
import {
  DEFAULT_GUARDS,
  instructions,
  newConversation,
  profileOf,
  runTurn,
  ScriptedAdapter,
  UNTESTED,
  worldImageParts,
  type Part,
  type Profile,
} from '../src'
import { makeBook } from './helpers'

const claude = profileOf('anthropic', 'claude-haiku-5-5')
const blind: Profile = { ...UNTESTED, harness: 'agent', context: 32768 }
const JPG = new Uint8Array([255, 216, 255, 224, 0, 16, 74, 70, 73, 70])

async function bookWithPhoto() {
  const b = await makeBook()
  const e = b.world!.find('Mara Vey')!
  await b.world!.addMedia(e.id, 'IMG_0798.jpg', JPG)
  return b
}

function base(b: Awaited<ReturnType<typeof makeBook>>, adapter: ScriptedAdapter, profile = claude) {
  return {
    model: { adapter, id: 'm', name: 'Test', profile },
    book: b,
    conversation: newConversation(),
    locale: 'en' as const,
    skills: [],
    active: [],
    guards: DEFAULT_GUARDS,
  }
}

const types = (parts: Part[]) => parts.map((p) => p.type)

describe('World images', () => {
  it('sends the image of the entry in view with the message, to a model that sees', async () => {
    const b = await bookWithPhoto()
    const e = b.world!.find('Mara Vey')!
    const adapter = new ScriptedAdapter([{ text: 'A woman on a quay.' }])
    await runTurn({
      ...base(b, adapter),
      text: 'Can you see what I see?',
      focus: { view: 'world', entry: e.id },
    })
    const user = adapter.requests[0]!.messages.findLast((m) => m.role === 'user')!
    // The view's divider comes first, in the same message: roles alternate.
    expect(types(user.content)).toEqual(['text', 'text', 'image', 'text'])
    const last = { content: user.content.slice(1) }
    expect(last.content[0]).toMatchObject({
      text: expect.stringContaining('main image of Mara Vey'),
    })
    expect(last.content[1]).toMatchObject({ mime: 'image/jpeg' })
    // The entry's text names its files.
    expect((last.content[2] as { text: string }).text).toContain('files: IMG_0798.jpg')
  })

  it('says so instead, to a model that cannot see images', async () => {
    const b = await bookWithPhoto()
    const e = b.world!.find('Mara Vey')!
    const adapter = new ScriptedAdapter([{ text: 'I cannot see it.' }])
    await runTurn({
      ...base(b, adapter, blind),
      text: 'What is in the photo?',
      focus: { view: 'world', entry: e.id },
    })
    const last = adapter.requests[0]!.messages.findLast((m) => m.role === 'user')!
    expect(types(last.content)).not.toContain('image')
    expect(JSON.stringify(last.content)).toContain('cannot see images')
  })

  it('shows the main image when the agent reads an entry, after the tool results', async () => {
    const b = await bookWithPhoto()
    const adapter = new ScriptedAdapter([
      { calls: [{ name: 'read', input: { what: 'entry', id: 'Mara Vey' } }] },
      { text: 'Dark hair, a green coat.' },
    ])
    await runTurn({
      ...base(b, adapter),
      text: 'What does Mara look like?',
      focus: { view: 'none' },
    })
    const results = adapter.requests
      .flatMap((r) => r.messages)
      .find((m) => m.content.some((p) => p.type === 'tool_result'))!
    expect(types(results.content)).toEqual(['tool_result', 'text', 'image'])
  })

  it('redraws a large image with the app, and names one too large to send', async () => {
    const b = await makeBook()
    const big = new Uint8Array(6 * 1024 * 1024)
    await b.vault.fs.writeBytes('World/Media/assets/huge.png', big)
    const named = await worldImageParts(
      'World/Media/assets/huge.png',
      'an image',
      b.vault.fs,
      claude,
    )
    expect(JSON.stringify(named)).toContain('too large')
    const shrunk = await worldImageParts(
      'World/Media/assets/huge.png',
      'an image',
      b.vault.fs,
      claude,
      async () => JPG,
    )
    expect(shrunk[1]).toMatchObject({ type: 'image', mime: 'image/jpeg' })
  })
})

describe('reply language', () => {
  it("follows the writer's message, with the project's language as the fallback", () => {
    const fr = instructions('agent', 'fr', 'scene', 'auto')
    expect(fr).toContain("Reply in the language of the writer's message (French when it has none")
    expect(fr).not.toContain('Reply in French.')
  })
})
