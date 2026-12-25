import { describe, expect, it } from 'vitest'
import {
  addCapture,
  captureIs,
  captureMatches,
  captureTags,
  discardCapture,
  listInbox,
  MemoryFs,
  moveCapture,
  pinCapture,
  pinnedFirst,
  previewCapture,
  tagCapture,
} from '../src'

const at = new Date(2026, 10, 15, 21, 58)
const png = new Uint8Array([137, 80, 78, 71])

describe('inbox: tags, pins, link cards, search', () => {
  it('reads #tags from the text, not headings or numbers', () => {
    expect(captureTags('# Heading\nThe #lighthouse and #Ferry, #12 #lighthouse (#ending)')).toEqual(
      ['lighthouse', 'Ferry', 'ending'],
    )
  })

  it('reads tags written with Markdown escapes, as a rich field writes them', async () => {
    expect(captureTags('\\#idea for the #ferry\\_crossing')).toEqual(['idea', 'ferry_crossing'])
    const fs = new MemoryFs({})
    let i = (await addCapture(fs, {
      text: '\\#idea the #ferry\\_crossing at dawn',
      source: 'desktop',
      at,
    }))!
    expect(i.tags).toEqual(['idea', 'ferry_crossing'])
    i = await tagCapture(fs, i, ['ferry_crossing'])
    expect(i.tags).toEqual(['ferry_crossing'])
    i = await tagCapture(fs, i, [])
    expect(i.body.replace(/\s+/g, ' ').trim()).toBe('the at dawn')
  })

  it('adds and removes tags, the ones in the text taken out of it', async () => {
    const fs = new MemoryFs({})
    let i = (await addCapture(fs, { text: 'Lamp room #lighthouse', source: 'desktop', at }))!
    expect(i.tags).toEqual(['lighthouse'])
    i = await tagCapture(fs, i, ['lighthouse', 'mara'])
    expect(i.tags).toEqual(['mara', 'lighthouse'])
    i = await tagCapture(fs, i, ['mara'])
    expect(i.tags).toEqual(['mara'])
    expect(i.body).toBe('Lamp room')
  })

  it('pins an item first', async () => {
    const fs = new MemoryFs({})
    const a = (await addCapture(fs, { text: 'Older', source: 'desktop', at }))!
    await addCapture(fs, { text: 'Newer', source: 'desktop', at: new Date(2026, 10, 16) })
    await pinCapture(fs, a, true)
    expect(pinnedFirst(await listInbox(fs)).map((i) => i.title)).toEqual(['Older', 'Newer'])
    await pinCapture(fs, (await listInbox(fs))[1]!, false)
    expect((await listInbox(fs)).every((i) => !i.pinned)).toBe(true)
  })

  it('keeps a link card with its picture, which moves and goes with the item', async () => {
    const fs = new MemoryFs({})
    const i = (await addCapture(fs, { text: 'https://terre-de-sel.com/', source: 'web', at }))!
    const p = await previewCapture(fs, i, {
      title: 'Salt harvesting',
      site: 'Terre de sel',
      image: { name: 'card.png', data: png },
    })
    expect(p.preview).toEqual({
      title: 'Salt harvesting',
      site: 'Terre de sel',
      image: 'Inbox/assets/card.png',
    })
    expect(p.attachments).toEqual([])
    const to = new MemoryFs({})
    const moved = await moveCapture(fs, p, to)
    expect(moved.preview?.image).toBe('Inbox/assets/card.png')
    expect(await to.exists('Inbox/assets/card.png')).toBe(true)
    expect(await fs.exists('Inbox/assets/card.png')).toBe(false)
    await discardCapture(to, moved)
    expect(await to.exists('Inbox/assets/card.png')).toBe(false)
  })

  it('narrows by kind and finds by words, tags and file names', async () => {
    const fs = new MemoryFs({})
    await addCapture(fs, {
      title: 'The keeper’s light',
      text: 'Saw this at Cordouan #lighthouse',
      from: 'Quentin <q@example.com>',
      source: 'email',
      files: [{ name: 'cordouan-lamp.png', data: png }],
      at,
    })
    await addCapture(fs, { text: 'The ferryman owes Mara money.', source: 'phone', at })
    const [mail, idea] = await listInbox(fs)
    expect(captureIs(mail!, 'email')).toBe(true)
    expect(captureIs(mail!, 'picture')).toBe(true)
    expect(captureIs(mail!, 'text')).toBe(false)
    expect(captureIs(idea!, 'text')).toBe(true)
    expect(captureMatches(mail!, 'cordouan LAMP')).toBe(true)
    expect(captureMatches(mail!, '#lighthouse')).toBe(true)
    expect(captureMatches(idea!, 'ferryman mara')).toBe(true)
    expect(captureMatches(idea!, 'lighthouse')).toBe(false)
  })
})
