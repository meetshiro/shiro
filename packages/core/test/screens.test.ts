import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import {
  buildBook,
  exportChecks,
  screenKindsIn,
  MemoryFs,
  parseBody,
  plain,
  presetSettings,
  screenData,
  screenKind,
  screenParts,
  screenWords,
  specialMarker,
  specialFamily,
  starCount,
  toDocx,
  toEpub,
  toHtml,
  toMarkdown,
  toPlainText,
  toTypst,
  Vault,
  type Block,
} from '../src'
import { penOf } from './fixtures/book'

const NOW = new Date('2027-03-01T10:00:00Z')
const parse = (md: string) => parseBody(md, { noteCount: 0, notes: [] })
type Screen = Extract<Block, { t: 'screen' }>
const screen = (md: string) => parse(md).find((b): b is Screen => b.t === 'screen')!

const POST = `> [!post] Pinwheel
> name: Maya Sorel
> handle: @maya.sorel
> place: Harbour pier
> time: 2h
> photo: the pier at dusk, her shoes in the frame
> picture: Pictures/pier.jpg
>
> first swim of the year. *nobody* tell my mother
>
> likes: 212 likes
> comments: 14 comments
>
> from: samwrites
> comment: you said you hated the sea
>
> from: maya.sorel
> comment: people change`

const PROFILE = `> [!profile] Moonmatch
> name: Theo
> age: 31
> job: Bookbinder
> distance: 4 km away
> photo: grinning on a ladder in a library
>
> Will fix your spine.
>
> interests: Sea swimming, Old maps, Bad puns
>
> prompt: My most irrational fear
> answer: Hotel bedspreads.`

const THREAD = `> [!thread] Harbour Talk
> topic: Lights on the water?
>
> user: throwaway_7731
> time: 4h
> post: Anyone else see the lights last night?
>
> reply: harbourdad
> post: Fishing boats.
>
> reply2: throwaway_7731
> post: Boats don't go under.`

describe('story screens in Markdown', () => {
  it('knows the kinds and their other names', () => {
    expect(screenKind('post')).toBe('post')
    expect(screenKind('Dating')).toBe('profile')
    expect(screenKind('note')).toBeNull()
    expect(specialFamily('email')).toBe('screen')
    expect(specialFamily('lockscreen')).toBe('screen')
    expect(specialFamily('texts')).toBe('texts')
  })

  it('reads fields, the body, the picture and repeated comments', () => {
    const b = screen(POST)
    expect(b.kind).toBe('post')
    expect(b.app).toBe('Pinwheel')
    const d = screenData('post', b.fields)
    expect(plain(d.one.get('handle')!.runs)).toBe('@maya.sorel')
    expect(d.one.get('photo')!.src).toBe('Pictures/pier.jpg')
    expect(d.body.map((f) => plain(f.runs))).toEqual([
      'first swim of the year. nobody tell my mother',
    ])
    expect(d.body[0]!.runs.find((r) => r.em)?.text).toBe('nobody')
    expect(d.items.map((m) => plain(m.get('from')!.runs))).toEqual(['samwrites', 'maya.sorel'])
  })

  it('lays each kind out as parts', () => {
    const post = screenParts('post', 'Pinwheel', screen(POST).fields, screenWords('en'))
    expect(post.map((p) => p.p)).toEqual(['head', 'photo', 'text', 'meta', 'item', 'item'])
    expect(post[0]).toMatchObject({ p: 'head', initial: 'M', app: 'Pinwheel' })
    const profile = screenParts('profile', 'Moonmatch', screen(PROFILE).fields, screenWords('en'))
    const photo = profile.find((p) => p.p === 'photo')!
    expect(photo.p === 'photo' && plain(photo.over!.title)).toBe('Theo, 31')
    expect(profile.find((p) => p.p === 'chips')).toEqual({
      p: 'chips',
      items: ['Sea swimming', 'Old maps', 'Bad puns'],
    })
    const thread = screenParts('thread', '', screen(THREAD).fields, screenWords('en'))
    expect(thread.filter((p) => p.p === 'item').map((p) => p.p === 'item' && p.depth)).toEqual([
      0, 1, 2,
    ])
  })

  it('counts stars however they are written', () => {
    expect(starCount('4')).toBe(4)
    expect(starCount('3,6/5')).toBe(4)
    expect(starCount('★★☆☆☆')).toBe(2)
    expect(starCount('great')).toBeNull()
  })
})

describe('story screens in compiled books', () => {
  async function book(preset: Parameters<typeof presetSettings>[0], store?: 'kindle') {
    const v = await Vault.create(new MemoryFs(), { title: 'Salt', type: 'novel', language: 'en' })
    const ch = await v.createFolder(v.manuscript.id, 'The Harbour')
    const sc = await v.createScene(ch.id, 'Pier')
    await v.saveScene(
      sc.id,
      `She looked.\n\n${POST}\n\nThe shoes were hers.\n\n${PROFILE}\n\n${THREAD}`,
    )
    const s = presetSettings(preset, 'en')
    return {
      s,
      book: buildBook({
        vault: v,
        settings: s,
        publish: { penName: penOf('Ada Lark') },
        now: NOW,
        ...(store ? { store } : {}),
      }),
    }
  }

  it('draws screens in the EPUB as named asides, plain for Kindle', async () => {
    const { s, book: b } = await book('kdp-ebook')
    const files = unzipSync(toEpub(b, s))
    const html = strFromU8(Object.entries(files).find(([k]) => k.includes('chapter'))![1])
    expect(html).toContain('<aside class="scr scr-post" aria-label="Post, Pinwheel">')
    expect(html).toContain('<span class="scr-av" aria-hidden="true">M</span>')
    expect(html).toContain('<p class="scr-alt">the pier at dusk, her shoes in the frame</p>')
    expect(html).toContain('<strong>samwrites</strong> you said you hated the sea')
    expect(html).toContain('<p class="scr-chips"><span>Sea swimming</span>')
    expect(html).toContain('<div class="scr-item scr-post scr-d2">')
    expect(html).toContain('<p class="first">The shoes were hers.</p>')
    const css = strFromU8(files['OEBPS/style.css']!)
    expect(css).toContain('aside.scr-profile .scr-tall .scr-over')
    const kindle = await book('kdp-ebook', 'kindle')
    const plainCss = strFromU8(unzipSync(toEpub(kindle.book, kindle.s))['OEBPS/style.css']!)
    expect(plainCss).toContain('aside.scr {')
    expect(plainCss).not.toContain('background')
  })

  it('prints a grey card in the PDF and a box or a labelled block in Word', async () => {
    const { s, book: b } = await book('kdp-paperback')
    const typst = toTypst(b, s, 100)
    expect(typst).toContain('breakable: false')
    expect(typst).toContain('circle(radius: 0.95em')
    const doc = strFromU8(unzipSync(await toDocx(b, s))['word/document.xml']!)
    expect(doc).toContain('w:fill="F5F5F5"')
    expect(doc).toContain('samwrites')
    const ms = await book('manuscript')
    const msDoc = strFromU8(unzipSync(await toDocx(ms.book, ms.s))['word/document.xml']!)
    expect(msDoc).toContain('[POST, PINWHEEL]')
    expect(msDoc).not.toContain('w:fill="F5F5F5"')
  })

  it('writes Markdown that reads back the same, plain text and HTML', async () => {
    const { s, book: b } = await book('markdown')
    const md = toMarkdown(b, s)
    expect(md).toContain('> [!post] Pinwheel\n> name: Maya Sorel\n> handle: @maya.sorel')
    expect(md).toContain('> picture: Pictures/pier.jpg')
    expect(md).toContain(
      '>\n> from: samwrites\n> comment: you said you hated the sea\n>\n> from: maya.sorel',
    )
    const again = screen(md.slice(md.indexOf('> [!post]')))
    expect(again.fields.map((f) => f.key)).toEqual(screen(POST).fields.map((f) => f.key))
    const txt = toPlainText(b, s)
    expect(txt).toContain('    [Post, Pinwheel]')
    expect(txt).toContain('    [Post, Pinwheel]\n    @maya.sorel · Harbour pier · Pinwheel')
    expect(toHtml(b, s)).toContain('<aside class="scr scr-profile"')
  })

  it('lists the kinds a book holds and checks screens before export', async () => {
    const v = await Vault.create(new MemoryFs(), { title: 'Salt', type: 'novel', language: 'en' })
    const ch = await v.createFolder(v.manuscript.id, 'One')
    const sc = await v.createScene(ch.id, 'Pier')
    const long = `> [!email] Postbox\n> subject: Hi\n>\n> ${'All of it. '.repeat(260)}`
    await v.saveScene(sc.id, `Text.\n\n> [!post] Pinwheel\n\n${long}`)
    expect(await screenKindsIn(v)).toEqual(['post', 'email'])
    const s = presetSettings('kdp-paperback', 'en')
    const b = buildBook({
      vault: v,
      settings: s,
      publish: { penName: penOf('Ada Lark') },
      now: NOW,
    })
    const ids = exportChecks({ book: b, settings: s, publish: {} as never }).map((c) => c.id)
    expect(ids).toContain('screen-empty')
    expect(ids).toContain('screen-long')
  })
})

describe('text message looks', () => {
  it('reads the look, keeps it in Markdown and draws it in HTML', async () => {
    const b = parse('> [!texts|gradient] Mara\n> **Joss:** Hi\n>\n> **Mara:** Hey')
    expect(b[0]).toMatchObject({ t: 'texts', style: 'gradient' })
    expect(parse('> [!texts|nope] Mara\n> **Joss:** Hi')[0]).not.toHaveProperty('style')
    expect(specialMarker('[!texts|green] Sam')).toEqual({
      kind: 'texts',
      title: 'Sam',
      style: 'green',
    })
    const v = await Vault.create(new MemoryFs(), { title: 'Salt', type: 'novel', language: 'en' })
    const ch = await v.createFolder(v.manuscript.id, 'One')
    const sc = await v.createScene(ch.id, 'Pier')
    await v.saveScene(sc.id, 'Text.\n\n> [!texts|green] Mara\n> **Joss:** Hi\n>\n> **Mara:** Hey')
    const s = presetSettings('markdown', 'en')
    const book = buildBook({
      vault: v,
      settings: s,
      publish: { penName: penOf('Ada Lark') },
      now: NOW,
    })
    expect(toMarkdown(book, s)).toContain('> [!texts|green] Mara')
    expect(toHtml(book, s)).toContain('<div class="texts t-green">')
    const k = presetSettings('kdp-ebook', 'en')
    const kindle = buildBook({
      vault: v,
      settings: k,
      publish: { penName: penOf('Ada Lark') },
      now: NOW,
      store: 'kindle',
    })
    expect(strFromU8(unzipSync(toEpub(kindle, k))['OEBPS/style.css']!)).not.toContain('t-green')
    const apple = buildBook({
      vault: v,
      settings: k,
      publish: { penName: penOf('Ada Lark') },
      now: NOW,
    })
    expect(strFromU8(unzipSync(toEpub(apple, k))['OEBPS/style.css']!)).toContain(
      '.texts.t-green .msg.me',
    )
  })
})
