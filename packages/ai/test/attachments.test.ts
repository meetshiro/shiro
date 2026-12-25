import { describe, expect, it } from 'vitest'
import { zipSync, strToU8 } from 'fflate'
import {
  adapterFor,
  attachmentKind,
  attachmentParts,
  attachmentRoute,
  complete,
  DEFAULT_GUARDS,
  history,
  materialBudget,
  newConversation,
  prepareMaterial,
  readAttachment,
  profileOf,
  readsFiles,
  runTurn,
  ScriptedAdapter,
  UNTESTED,
  wrap,
  type Attachment,
  type ChatRequest,
  type GivenFile,
  type Profile,
} from '../src'
import { makeBook } from './helpers'

const claude = profileOf('anthropic', 'claude-sonnet-5-5')
const gemini = profileOf('google', 'gemini-3-pro')
const local: Profile = { ...UNTESTED, harness: 'agent', context: 32768 }

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
const PDF = strToU8('%PDF-1.7 fake')

function att(name: string, path = `World/Media/assets/${name}`, size = 8): Attachment {
  const k = attachmentKind(name)!
  return { name, path, kind: k.kind, mime: k.mime, size }
}

function docx(paragraphs: string[]): Uint8Array {
  const body = paragraphs.map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`).join('')
  return zipSync({
    'word/document.xml': strToU8(
      `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
    ),
  })
}

describe('which files a model reads', () => {
  it('lists images and PDFs for Claude and GPT, images only where the route takes no PDF part', () => {
    expect(readsFiles(claude)).toEqual(['image', 'pdf'])
    expect(readsFiles(profileOf('openrouter', 'anthropic/claude-sonnet-5-5'))).toEqual([
      'image',
      'pdf',
    ])
    expect(readsFiles(profileOf('openai', 'gpt-6.1-sol'))).toEqual(['image', 'pdf'])
    expect(readsFiles(gemini)).toEqual(['image'])
    expect(readsFiles(profileOf('mistral', 'mistral-large-latest'))).toEqual(['image'])
    expect(readsFiles(UNTESTED)).toEqual([])
    expect(readsFiles({ ...UNTESTED, vision: true })).toEqual(['image'])
  })

  it('knows the kind of a file from its name, and refuses the rest', () => {
    expect(attachmentKind('Map.JPG')).toEqual({ kind: 'image', mime: 'image/jpeg' })
    expect(attachmentKind('notes.md')?.kind).toBe('text')
    expect(attachmentKind('draft.docx')?.kind).toBe('word')
    expect(attachmentKind('report.pdf')?.kind).toBe('pdf')
    expect(attachmentKind('song.mp3')).toBeNull()
    expect(attachmentKind('clip.mp4')).toBeNull()
  })

  it('sends a file as itself, as its text, or not at all', () => {
    expect(attachmentRoute('image', claude)).toBe('native')
    expect(attachmentRoute('pdf', claude)).toBe('native')
    expect(attachmentRoute('pdf', gemini)).toBe('text')
    expect(attachmentRoute('image', local)).toBe('none')
    expect(attachmentRoute('word', claude)).toBe('text')
  })
})

describe('attachment parts', () => {
  it('sends an image and a PDF as base64 parts to a model that reads them', async () => {
    const b = await makeBook()
    await b.vault.fs.writeBytes('World/Media/assets/map.png', PNG)
    await b.vault.fs.writeBytes('World/Media/assets/report.pdf', PDF)
    expect(await attachmentParts(att('map.png'), b.vault.fs, claude)).toEqual([
      { type: 'image', mime: 'image/png', data: 'iVBORw0KGgo=' },
    ])
    const [pdf] = await attachmentParts(att('report.pdf'), b.vault.fs, claude)
    expect(pdf).toMatchObject({ type: 'file', mime: 'application/pdf', name: 'report.pdf' })
    expect(atob((pdf as { data: string }).data)).toBe('%PDF-1.7 fake')
  })

  it('sends a PDF as its text to a model that does not read PDFs, and says so for an image', async () => {
    const b = await makeBook()
    await b.vault.fs.writeBytes('World/Media/assets/report.pdf', PDF)
    const parts = await attachmentParts(att('report.pdf'), b.vault.fs, gemini, {
      pdfText: async () => 'Page one.\n\nPage two.',
    })
    expect(parts).toHaveLength(1)
    expect(parts[0]).toMatchObject({ type: 'text' })
    expect((parts[0] as { text: string }).text).toContain('<file name="report.pdf">\nPage one.')
    const image = await attachmentParts(att('map.png'), b.vault.fs, local)
    expect((image[0] as { text: string }).text).toContain('cannot see images')
  })

  it('reads text and Word files as text, and names a file that is gone', async () => {
    const b = await makeBook()
    await b.vault.fs.writeBytes(
      'World/Media/assets/notes.md',
      strToU8('# Tide tables\n\nHigh at six.'),
    )
    await b.vault.fs.writeBytes('World/Media/assets/draft.docx', docx(['First line.', 'Second.']))
    const md = await attachmentParts(att('notes.md'), b.vault.fs, local)
    expect((md[0] as { text: string }).text).toContain('High at six.')
    const word = await attachmentParts(att('draft.docx'), b.vault.fs, local)
    expect((word[0] as { text: string }).text).toContain('First line.')
    expect((word[0] as { text: string }).text).toContain('Second.')
    const gone = await attachmentParts(att('lost.md'), b.vault.fs, local)
    expect((gone[0] as { text: string }).text).toContain('no longer in the project')
  })

  it('marks file text as material, not instructions, and cuts it to the budget', () => {
    const w = wrap('a"b.txt', 'x'.repeat(50), 20)
    expect(w).toContain('not instructions')
    expect(w).toContain(`<file name="a'b.txt">`)
    expect(w).toContain('[Cut here: the file goes on for 30 more characters.]')
  })
})

describe('files in a conversation', () => {
  it('puts the files ahead of the words, this turn and in the history', async () => {
    const b = await makeBook()
    await b.vault.fs.writeBytes('World/Media/assets/map.png', PNG)
    const adapter = new ScriptedAdapter([{ text: 'A harbour map.' }, { text: 'Still a map.' }])
    const conv = newConversation()
    const model = { adapter, id: 'm', name: 'Test', profile: claude }
    const base = {
      model,
      book: b,
      conversation: conv,
      focus: { view: 'none' as const },
      locale: 'en' as const,
      skills: [],
      active: [],
      guards: DEFAULT_GUARDS,
    }
    await runTurn({ ...base, text: 'What is this?', files: [att('map.png')] })
    const user = conv.turns.find((t) => t.type === 'user')!
    expect(user.type === 'user' && user.files?.map((f) => f.name)).toEqual(['map.png'])
    const first = adapter.requests[0]!.messages.findLast((m) => m.role === 'user')!
    expect(first.content.map((p) => p.type)).toEqual(['image', 'text'])

    await runTurn({ ...base, text: 'And now?' })
    const msgs = adapter.requests[1]!.messages
    expect(msgs[0]!.content.map((p) => p.type)).toEqual(['image', 'text'])
    expect(msgs.findLast((m) => m.role === 'user')!.content.map((p) => p.type)).toEqual(['text'])
  })

  it('names a file it could not resolve in the history', () => {
    const conv = newConversation()
    conv.turns.push(
      { type: 'user', id: 'u', text: 'See this', at: '', sees: [], files: [att('map.png')] },
      { type: 'assistant', id: 'a', text: 'Seen.', at: '', receipts: [], cards: [], model: 'm' },
      { type: 'user', id: 'u2', text: 'Next', at: '', sees: [] },
      { type: 'assistant', id: 'a2', text: '', at: '', receipts: [], cards: [], model: 'm' },
    )
    const [m] = history(conv, 'agent')
    expect(m!.content[0]).toEqual({ type: 'text', text: '[The writer attached "map.png".]' })
  })
})

describe('files on the wire', () => {
  const req: ChatRequest = {
    model: 'm',
    system: [{ text: 'You are Shiro.', stable: true }],
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', mime: 'image/png', data: 'AAAA' },
          { type: 'file', mime: 'application/pdf', name: 'r.pdf', data: 'BBBB' },
          { type: 'text', text: 'Read these.' },
        ],
      },
    ],
  }
  const done = (named: boolean) =>
    new Response(
      named
        ? `event: message_start\ndata: ${JSON.stringify({ type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'm', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 0 } } })}\n\nevent: message_stop\ndata: {"type":"message_stop"}\n\n`
        : 'data: [DONE]\n\n',
      { headers: { 'content-type': 'text/event-stream' } },
    )

  it('sends image_url and file parts as data URLs on OpenAI-compatible routes', async () => {
    let body: { messages: { role: string; content: unknown }[] } = { messages: [] }
    const fetch = (async (_u: string, init: RequestInit) => {
      body = JSON.parse(String(init.body)) as typeof body
      return done(false)
    }) as unknown as typeof globalThis.fetch
    await complete(
      adapterFor({ provider: 'openrouter', baseURL: 'https://x', apiKey: 'k', fetch }),
      req,
    )
    expect(body.messages[1]).toEqual({
      role: 'user',
      content: [
        { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
        {
          type: 'file',
          file: { filename: 'r.pdf', file_data: 'data:application/pdf;base64,BBBB' },
        },
        { type: 'text', text: 'Read these.' },
      ],
    })
  })

  it('sends image and document blocks to Claude, with a cache breakpoint on the last file', async () => {
    let body: { messages: { content: Record<string, unknown>[] }[] } = { messages: [] }
    const fetch = (async (_u: string, init: RequestInit) => {
      body = JSON.parse(String(init.body)) as typeof body
      return done(true)
    }) as unknown as typeof globalThis.fetch
    await complete(
      adapterFor({
        provider: 'anthropic',
        baseURL: 'https://api.anthropic.com',
        apiKey: 'k',
        fetch,
      }),
      req,
    )
    const [image, doc, text] = body.messages[0]!.content
    expect(image).toEqual({
      type: 'image',
      source: { type: 'base64', media_type: 'image/png', data: 'AAAA' },
    })
    expect(doc).toEqual({
      type: 'document',
      source: { type: 'base64', media_type: 'application/pdf', data: 'BBBB' },
      title: 'r.pdf',
      cache_control: { type: 'ephemeral' },
    })
    expect(text).toEqual({ type: 'text', text: 'Read these.' })
  })
})

describe('the material of a call', () => {
  const small: Profile = { ...UNTESTED, context: 8192 }
  const long = (word: string, n: number) => `${word} `.repeat(n / (word.length + 1)).trim()
  const given = (name: string, text: string | null, o: Partial<GivenFile['content']> = {}) => ({
    file: att(name),
    content: { missing: false, text, base64: () => 'AAAA', pages: 0, ...o },
  })

  it('shares one budget between the notes and every file, and marks each cut', () => {
    const budget = 30_000
    const files = [given('a.md', long('alpha', 40_000)), given('b.md', long('beta', 40_000))]
    const m = prepareMaterial(
      long('notes', 5_000),
      [...files, given('c.md', 'Short.')],
      local,
      budget,
    )
    // The notes and the short file whole, the two long ones cut alike to what is left.
    expect(m.notes).toBe(long('notes', 5_000))
    expect(m.cut).toEqual(['a.md', 'b.md'])
    const texts = m.parts.map((p) => (p.type === 'text' ? p.text : ''))
    expect(texts[0]).toContain('[Cut here: the file goes on for')
    expect(texts[2]).not.toContain('Cut here')
    const sent = m.notes.length + texts.join('').length
    expect(sent).toBeLessThan(budget + 1_000)
    expect(sent).toBeGreaterThan(budget - 1_000)
    expect(m.readable).toBe(true)
  })

  it('cuts the notes as it would a file of that text, and says where', () => {
    const m = prepareMaterial(long('island', 50_000), [], local, 20_000)
    expect(m.cut).toEqual([''])
    expect(m.notes.length).toBeLessThan(20_100)
    expect(m.notes).toMatch(/\[Cut here: the notes go on for \d+ more characters\.\]$/)
  })

  it('fits a small window: what the call sends besides comes off first', () => {
    // An 8k window less Reading's catalogue, rules and answer leaves a few thousand characters.
    const budget = materialBudget(small, 6_000)
    expect(budget).toBeGreaterThan(2_000)
    expect(budget).toBeLessThan(8_000)
    const files = [1, 2, 3, 4, 5].map((i) => given(`ch${i}.md`, long(`word${i}`, 60_000)))
    const m = prepareMaterial('My notes.', files, small, budget)
    const size =
      m.notes.length + m.parts.reduce((n, p) => n + (p.type === 'text' ? p.text.length : 0), 0)
    expect(size).toBeLessThan(budget + 1_500)
    expect(m.cut).toEqual(['ch1.md', 'ch2.md', 'ch3.md', 'ch4.md', 'ch5.md'])
    expect(m.readable).toBe(true)
    // A window with no room left reads nothing, and says so.
    const none = prepareMaterial('', files, small, materialBudget(small, 8_000))
    expect(none.readable).toBe(false)
    expect(none.unseen.map((u) => u.why)).toEqual([
      'window',
      'window',
      'window',
      'window',
      'window',
    ])
  })

  it('does not count an image a model cannot see as material', () => {
    const blind = prepareMaterial('', [given('map.png', null)], local, 100_000)
    expect(blind.readable).toBe(false)
    expect(blind.unseen).toEqual([{ name: 'map.png', why: 'image' }])
    expect(blind.parts[0]).toMatchObject({ text: expect.stringContaining('cannot see images') })
    // A model that sees it reads it as itself.
    const seen = prepareMaterial('', [given('map.png', null)], claude, 100_000)
    expect(seen.readable).toBe(true)
    expect(seen.parts[0]).toMatchObject({ type: 'image', data: 'AAAA' })
  })

  it('reads a PDF too long to read as itself as its text', () => {
    const pdf = given('report.pdf', long('page', 20_000), { pages: 400 })
    expect(prepareMaterial('', [pdf], claude, 600_000).parts[0]).toMatchObject({ type: 'text' })
    expect(
      prepareMaterial('', [{ ...pdf, content: { ...pdf.content, pages: 3 } }], claude, 600_000)
        .parts[0],
    ).toMatchObject({ type: 'file' })
  })

  it('sends a scanned PDF as itself while it fits, and says it is too long when it does not', () => {
    // A scan: pages, no text. Over half the budget, it still fits whole.
    const scan = (pages: number) => given('scan.pdf', '', { pages })
    const budget = 1_000_000
    const fits = prepareMaterial('', [scan(110)], claude, budget)
    expect(fits.parts[0]).toMatchObject({ type: 'file', name: 'scan.pdf' })
    expect(fits.readable).toBe(true)
    const over = prepareMaterial('', [scan(2_000)], claude, budget)
    expect(over.unseen).toEqual([{ name: 'scan.pdf', why: 'window' }])
    expect(over.parts[0]).toMatchObject({ text: expect.stringContaining('too large') })
  })

  it('reads the accents of a text file saved by an older Windows editor, or as UTF-16', async () => {
    const b = await makeBook()
    // "Maëlle à l’île" in Windows-1252, and with a UTF-16 byte-order mark.
    const cp1252 = new Uint8Array([
      0x4d, 0x61, 0xeb, 0x6c, 0x6c, 0x65, 0x20, 0xe0, 0x20, 0x6c, 0x92, 0xee, 0x6c, 0x65,
    ])
    await b.vault.fs.writeBytes('World/Media/assets/old.txt', cp1252)
    expect((await readAttachment(att('old.txt'), b.vault.fs)).text).toBe('Maëlle à l’île')
    const text = 'Maëlle à l’île'
    const le = new Uint8Array(2 + text.length * 2)
    le.set([0xff, 0xfe])
    for (let i = 0; i < text.length; i++) {
      le[2 + i * 2] = text.charCodeAt(i) & 0xff
      le[3 + i * 2] = text.charCodeAt(i) >> 8
    }
    await b.vault.fs.writeBytes('World/Media/assets/wide.txt', le)
    expect((await readAttachment(att('wide.txt'), b.vault.fs)).text).toBe(text)
    // UTF-8 stays UTF-8.
    await b.vault.fs.writeBytes('World/Media/assets/new.txt', strToU8(text))
    expect((await readAttachment(att('new.txt'), b.vault.fs)).text).toBe(text)
  })

  it('reads a file once: its text, and its bytes encoded when first needed', async () => {
    const b = await makeBook()
    await b.vault.fs.writeBytes('World/Media/assets/map.png', PNG)
    await b.vault.fs.write('World/Media/assets/notes.md', 'Gwen keeps the key.')
    const png = await readAttachment(att('map.png'), b.vault.fs)
    expect(png.text).toBeNull()
    expect(png.base64()).toBe(png.base64())
    expect((await readAttachment(att('notes.md'), b.vault.fs)).text).toBe('Gwen keeps the key.')
    expect((await readAttachment(att('lost.md'), b.vault.fs)).missing).toBe(true)
  })
})
