import { describe, expect, it } from 'vitest'
import {
  addCapture,
  canFile,
  captureLink,
  clipCapture,
  captureTitle,
  discardCapture,
  editCapture,
  fileCapture,
  listInbox,
  MemoryFs,
  moveCapture,
  noteLinks,
  parseLink,
  sourceArticle,
  sourcePage,
  Vault,
  World,
} from '../src'

function project() {
  return new MemoryFs({
    'Manuscript/01 Arrival/01 The Harbour.md': '---\nid: S1\ntype: scene\n---\n\nRain.\n',
    'Notes/.keep': '',
    'Research/.keep': '',
  })
}
const at = new Date(2026, 10, 4, 7, 12)

describe('inbox', () => {
  it('names an item by its first words and lists newest first', async () => {
    const fs = project()
    await addCapture(fs, {
      text: 'The keeper’s daughter never learnt to swim, not once.',
      source: 'phone',
      at,
    })
    await addCapture(fs, {
      text: 'Later thought',
      source: 'desktop',
      at: new Date(2026, 10, 4, 9, 0),
    })
    const list = await listInbox(fs)
    expect(list.map((i) => i.title)).toEqual([
      'Later thought',
      'The keeper’s daughter never learnt to…',
    ])
    expect(list[1]!.path).toBe('Inbox/2026-11-04 0712 The keeper’s daughter never learnt to….md')
    expect(list[1]!.source).toBe('phone')
    expect(list[1]!.kind).toBe('text')
  })

  it('keeps nothing for blank text, and reads a lone link as a link', async () => {
    const fs = project()
    expect(await addCapture(fs, { text: '  ', source: 'desktop' })).toBeNull()
    const i = await addCapture(fs, {
      text: 'https://www.example.org/lamps/',
      source: 'desktop',
      at,
    })
    expect(i!.kind).toBe('link')
    expect(i!.url).toBe('https://www.example.org/lamps/')
    expect(i!.title).toBe('example.org/lamps')
    expect(parseLink('see https://x.org')).toBeNull()
    expect(captureTitle('# Heading here\nmore')).toBe('Heading here')
  })

  it('keeps files in Inbox/assets and files a picture onto an entry', async () => {
    const fs = project()
    const v = await Vault.open(fs)
    const w = await World.open(fs, 'Research')
    const i = await addCapture(fs, {
      source: 'desktop',
      files: [{ name: 'Lamp.JPG', data: new Uint8Array([1, 2, 3]) }],
      at,
    })
    expect(i!.kind).toBe('photo')
    expect(i!.attachments).toEqual(['Inbox/assets/Lamp.jpg'])
    expect(canFile(i!, 'scene')).toBe(false)
    expect(canFile(i!, 'entry')).toBe(true)
    const done = await fileCapture(i!, { to: 'entry', kind: 'place' }, { vault: v, world: w })
    const e = w.get(done.id)!
    expect(e.media.length).toBe(1)
    expect(await fs.readBytes(e.media[0]!)).toEqual(new Uint8Array([1, 2, 3]))
    expect(await listInbox(fs)).toEqual([])
    expect(await fs.exists('Inbox/assets/Lamp.jpg')).toBe(false)
  })

  it('files text as a scene, a linked note and into the stash', async () => {
    const fs = project()
    const v = await Vault.open(fs)
    const ch = v.manuscript.children[0]!.id
    const a = await addCapture(fs, { text: 'She rows out at dawn.', source: 'phone', at })
    const s = await fileCapture(a!, { to: 'scene', parent: ch }, { vault: v })
    expect(v.node(s.id)!.meta.captured).toBe(at.toISOString())
    expect(v.bodyOf(s.id)).toContain('She rows out at dawn.')

    const b = await addCapture(fs, { text: 'Check the tide tables.', source: 'phone', at })
    const n = await fileCapture(b!, { to: 'linked-note', target: 'S1' }, { vault: v })
    expect(noteLinks(v.node(n.id)!)).toEqual(['S1'])

    const c = await addCapture(fs, { text: 'A line to keep.', source: 'phone', at })
    await fileCapture(c!, { to: 'stash', scene: 'S1' }, { vault: v })
    expect((await v.readStash())[0]!.text).toBe('A line to keep.')
    expect(await listInbox(fs)).toEqual([])
  })

  it('files a link as a Source with its URL', async () => {
    const fs = project()
    const v = await Vault.open(fs)
    const w = await World.open(fs, 'Research')
    const i = await addCapture(fs, { text: 'https://example.org/strike', source: 'web', at })
    const d = await fileCapture(i!, { to: 'entry', kind: 'source' }, { vault: v, world: w })
    expect((w.get(d.id)!.data.csl as { URL: string }).URL).toBe('https://example.org/strike')
  })

  it('clips a link and files the clip as a Source that keeps its files', async () => {
    const fs = project()
    const v = await Vault.open(fs)
    const w = await World.open(fs, 'Research')
    const i = await addCapture(fs, { text: 'https://example.org/strike', source: 'web', at })
    const enc = new TextEncoder()
    const c = await clipCapture(fs, i!, {
      csl: { type: 'webpage', title: 'The lamplighters’ strike', 'container-title': 'Example' },
      day: '2026-11-05',
      files: [
        { name: 'The lamplighters strike article.md', data: enc.encode('# Strike\n') },
        { name: 'The lamplighters strike page 2026-11-05.html', data: enc.encode('<p>x</p>') },
      ],
    })
    expect(c.kind).toBe('clip')
    expect(c.title).toBe('The lamplighters’ strike')
    expect(c.attachments).toHaveLength(2)
    const d = await fileCapture(c, { to: 'entry', kind: 'source' }, { vault: v, world: w })
    const e = w.get(d.id)!
    expect(e.name).toBe('The lamplighters’ strike')
    expect(e.data.csl).toEqual({
      type: 'webpage',
      title: 'The lamplighters’ strike',
      'container-title': 'Example',
      URL: 'https://example.org/strike',
      accessed: { 'date-parts': [[2026, 11, 5]] },
    })
    expect(e.data.key).toBe('the')
    expect(sourceArticle(e)).toMatch(/article\.md$/)
    expect(sourcePage(e)).toMatch(/page 2026-11-05\.html$/)
    expect(await listInbox(fs)).toEqual([])
  })

  it('edits, renames, discards to the trash and moves between inboxes', async () => {
    const fs = project()
    const i = await addCapture(fs, { text: 'first', source: 'desktop', at })
    const e = await editCapture(fs, i!, 'second thoughts')
    expect(e.path).toBe('Inbox/2026-11-04 0712 second thoughts.md')
    expect(await fs.exists(i!.path)).toBe(false)

    const personal = new MemoryFs({})
    const p = await addCapture(personal, {
      text: 'from the phone',
      source: 'phone',
      files: [{ name: 'a.png', data: new Uint8Array([9]) }],
      at,
    })
    const moved = await moveCapture(personal, p!, fs)
    expect(moved.attachments).toEqual(['Inbox/assets/a.png'])
    expect(await listInbox(personal)).toEqual([])
    expect((await listInbox(fs)).length).toBe(2)

    const to = await discardCapture(fs, e)
    expect(to).toBe('.trash/Inbox/2026-11-04 0712 second thoughts.md')
    expect((await listInbox(fs)).map((x) => x.body)).toEqual(['from the phone'])
  })

  it('keeps an email’s subject as its title and its sender, through edits, moves and filing', async () => {
    const fs = project()
    const item = (await addCapture(fs, {
      title: 'Tide tables\n for March ',
      from: ' Ines Roy <ines@example.com>\r\n',
      text: 'High water at 06:12.\n\nLow at noon.',
      source: 'email',
      at,
    }))!
    expect(item).toMatchObject({
      source: 'email',
      kind: 'text',
      title: 'Tide tables for March',
      from: 'Ines Roy <ines@example.com>',
      path: 'Inbox/2026-11-04 0712 Tide tables for March.md',
    })
    // Its text changes; its name stays the subject.
    const edited = await editCapture(fs, item, 'High water at 06:14.')
    expect(edited).toMatchObject({ title: 'Tide tables for March', path: item.path })
    expect(edited.from).toBe('Ines Roy <ines@example.com>')

    const mine = new MemoryFs({})
    const moved = await moveCapture(fs, edited, mine)
    expect(moved).toMatchObject({ source: 'email', title: 'Tide tables for March' })
    expect(moved.from).toBe('Ines Roy <ines@example.com>')

    const vault = await Vault.open(fs)
    const filed = await fileCapture(
      moved,
      { to: 'note', parent: vault.notes.id },
      { vault, fs: mine },
    )
    expect(filed.title).toBe('Tide tables for March')
    expect(await listInbox(mine)).toEqual([])
  })

  it('keeps an email that is only a subject, and reads a source it does not know as desktop', async () => {
    const fs = project()
    const bare = await addCapture(fs, { title: 'Call the printer', source: 'email', at })
    expect(bare).toMatchObject({ title: 'Call the printer', body: '', kind: 'text' })
    expect(bare!.from).toBeUndefined()
    await fs.write(
      'Inbox/2026-11-04 0800 Odd.md',
      '---\ntype: capture\nsource: pigeon\n---\n\nCoo.\n',
    )
    expect((await listInbox(fs)).find((i) => i.body === 'Coo.')?.source).toBe('desktop')
  })

  it('keeps captures out of the binder and its word count', async () => {
    const fs = project()
    await addCapture(fs, { text: 'many words that must not count', source: 'desktop', at })
    const v = await Vault.open(fs)
    expect(v.manuscript.words).toBe(1)
  })
})

describe('capture links', () => {
  // The desktop desk's cases (apps/desktop desk.rs `ask_of_link`), then the phone's own.
  it('reads the desk’s links', () => {
    expect(captureLink('shiro://capture')).toEqual({ via: 'shortcut' })
    expect(captureLink('shiro://capture/?voice=1')).toEqual({ via: 'shortcut', mode: 'voice' })
    expect(captureLink('shiro://capture?text=A%20line%2C+kept')).toEqual({
      via: 'shortcut',
      text: 'A line, kept',
    })
    expect(captureLink('shiro://project/card')).toBeNull()
    expect(captureLink('https://example.com/capture')).toBeNull()
    expect(captureLink('shiro://capture?text=%20')).toEqual({ via: 'shortcut' })
  })

  it('reads a photo, who asked, and nothing it does not know', () => {
    expect(captureLink('shiro://capture?photo=1&from=widget')).toEqual({
      via: 'widget',
      mode: 'photo',
    })
    expect(captureLink('shiro://capture?voice=0')).toEqual({ via: 'shortcut' })
    expect(captureLink('shiro://capture?from=elsewhere&size=9')).toEqual({ via: 'shortcut' })
    expect(captureLink('shiro://capture?text=%E0%A4%A')).toBeNull()
  })

  it('bounds the line a link writes', () => {
    const ask = captureLink(`shiro://capture?text=${'a'.repeat(5000)}`)
    expect(ask?.text).toHaveLength(4000)
  })
})
