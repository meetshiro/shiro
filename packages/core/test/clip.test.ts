import { describe, expect, it } from 'vitest'
import {
  applyImport,
  MemoryFs,
  pageCopyInfo,
  pageCopyName,
  pageResourceUrls,
  planImport,
  readWebArchive,
  singleFilePage,
  sourceArticle,
  sourcePage,
  sourcePageDay,
  World,
  type ImportSource,
} from '../src'

const enc = new TextEncoder()

type V = string | Uint8Array | V[] | { [k: string]: V }

/** A small binary plist writer, enough for a web archive. */
export function bplist(root: V): Uint8Array {
  const objs: Uint8Array[] = []
  const len = (marker: number, n: number) =>
    n < 15
      ? [marker | n]
      : [marker | 0xf, 0x12, (n >> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255]
  const add = (v: V): number => {
    const i = objs.length
    objs.push(new Uint8Array())
    if (typeof v === 'string') {
      const b = enc.encode(v)
      objs[i] = new Uint8Array([...len(0x50, b.length), ...b])
    } else if (v instanceof Uint8Array) {
      objs[i] = new Uint8Array([...len(0x40, v.length), ...v])
    } else if (Array.isArray(v)) {
      const refs = v.map(add)
      objs[i] = new Uint8Array([
        ...len(0xa0, refs.length),
        ...refs.flatMap((r) => [r >> 8, r & 255]),
      ])
    } else {
      const ks = Object.keys(v).map(add)
      const vs = Object.values(v).map(add)
      objs[i] = new Uint8Array([
        ...len(0xd0, ks.length),
        ...[...ks, ...vs].flatMap((r) => [r >> 8, r & 255]),
      ])
    }
    return i
  }
  add(root)
  const head = enc.encode('bplist00')
  const offsets: number[] = []
  let at = head.length
  for (const o of objs) {
    offsets.push(at)
    at += o.length
  }
  const table = at
  const u64 = (n: number) => [0, 0, 0, 0, (n >> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255]
  const trailer = [0, 0, 0, 0, 0, 0, 4, 2, ...u64(objs.length), ...u64(0), ...u64(table)]
  return new Uint8Array([
    ...head,
    ...objs.flatMap((o) => [...o]),
    ...offsets.flatMap((n) => [(n >> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255]),
    ...trailer,
  ])
}

const PAGE = `<!doctype html><html><head><title>Lamps</title>
<link rel="stylesheet" href="/s.css"><script>alert(1)</script></head>
<body onload="x()"><img src="pics/lamp.png" srcset="pics/lamp.png 1x, pics/big.png 2x">
<a href="/about">About</a><p style="background:url(bg.gif)">Not one lamp was lit.</p>
<iframe src="https://ads.example"></iframe></body></html>`

const res = (url: string, type: string, text: string) => ({ url, type, data: enc.encode(text) })

describe('web clips', () => {
  it('keeps a page as one file with its styles and pictures inside', () => {
    const url = 'https://example.org/lamps/story.html'
    expect(pageResourceUrls(PAGE, url)).toEqual({
      css: ['https://example.org/s.css'],
      files: [
        'https://example.org/lamps/pics/lamp.png',
        'https://example.org/lamps/pics/lamp.png',
        'https://example.org/lamps/bg.gif',
      ].filter((u, i, a) => a.indexOf(u) === i),
    })
    const at = new Date(2026, 10, 5, 9)
    const html = singleFilePage(
      PAGE,
      url,
      [
        res('https://example.org/s.css', 'text/css', 'body{background:url(/paper.png)}'),
        res('https://example.org/paper.png', 'image/png', 'P'),
        res('https://example.org/lamps/pics/lamp.png', 'image/png', 'L'),
        res('https://example.org/lamps/bg.gif', 'image/gif', 'G'),
      ],
      { at },
    )
    expect(html).not.toMatch(/<script|onload|<iframe/)
    expect(html).toContain('<style>body{background:url("data:image/png;base64,UA==")}</style>')
    expect(html).toContain('src="data:image/png;base64,TA=="')
    expect(html).toContain(`style="background:url('data:image/gif;base64,Rw==')"`)
    expect(html).toContain('href="https://example.org/about"')
    expect(html).toContain('example.org/lamps/story.html · 2026-11-05')
    expect(pageCopyInfo(html)).toEqual({ url, at: at.toISOString() })
    expect(pageCopyName('Lamps', at)).toBe('Lamps page 2026-11-05.html')
  })

  it('reads a Safari web archive', () => {
    const a = readWebArchive(
      bplist({
        WebMainResource: {
          WebResourceData: enc.encode(PAGE),
          WebResourceMIMEType: 'text/html',
          WebResourceTextEncodingName: 'UTF-8',
          WebResourceURL: 'https://example.org/lamps/story.html',
        },
        WebSubresources: [
          {
            WebResourceData: enc.encode('L'),
            WebResourceMIMEType: 'image/png',
            WebResourceURL: 'https://example.org/lamps/pics/lamp.png',
          },
        ],
      }),
    )
    expect(a?.url).toBe('https://example.org/lamps/story.html')
    expect(a?.encoding).toBe('UTF-8')
    expect(a?.resources.map((r) => r.url)).toEqual(['https://example.org/lamps/pics/lamp.png'])
    expect(readWebArchive(enc.encode('not a plist'))).toBeNull()
  })

  it('brings Scrivener’s saved web pages in as sources with their copy', async () => {
    const archive = bplist({
      WebMainResource: {
        WebResourceData: enc.encode(PAGE),
        WebResourceMIMEType: 'text/html',
        WebResourceURL: 'https://example.org/lamps/story.html',
      },
      WebSubresources: [],
    })
    const scrivx = `<?xml version="1.0" encoding="UTF-8"?><ScrivenerProject><Binder>
<BinderItem UUID="D" Type="DraftFolder"><Title>Draft</Title></BinderItem>
<BinderItem UUID="R" Type="ResearchFolder"><Title>Research</Title><Children>
<BinderItem UUID="W" Type="WebArchive" Created="2024-03-02 10:00:00 +0000"><Title>Lamp history</Title></BinderItem>
</Children></BinderItem></Binder></ScrivenerProject>`
    const files: Record<string, Uint8Array> = {
      'Salt.scriv/Salt.scrivx': enc.encode(scrivx),
      'Salt.scriv/Files/Data/W/content.webarchive': archive,
    }
    const source: ImportSource = {
      name: 'Salt.scriv',
      files: Object.keys(files),
      read: async (p) => files[p]!,
    }
    const plan = await planImport(source)
    expect(plan.report.find((r) => r.key === 'webArchives')?.count).toBe(1)
    const fs = new MemoryFs()
    await applyImport(plan, fs, {})
    const w = await World.open(fs, 'World')
    const e = w.find('Lamp history')!
    expect(e.kind).toBe('source')
    expect((e.data.csl as { URL: string }).URL).toBe('https://example.org/lamps/story.html')
    expect(sourcePage(e)).toBe('World/Sources/assets/Lamp history page 2024-03-02.html')
    expect(sourcePageDay(e)).toBe('2024-03-02')
    expect(sourceArticle(e)).toBeNull()
    expect(new TextDecoder().decode(await fs.readBytes(sourcePage(e)!))).toContain(
      'Not one lamp was lit.',
    )
  })
})

describe('reading a clip', () => {
  it('renders the article without the page’s own markup, pictures given addresses', async () => {
    const { articleHtml } = await import('../src')
    const html = articleHtml(
      '# Strike\n\n<script>x()</script> Not *one* [lamp](https://x.example).\n\n![A lamp](<Strike 1.jpg>)\n\n[bad](javascript:alert(1))',
      (n) => (n === 'Strike 1.jpg' ? 'blob:pic' : null),
    )
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain(
      '<a href="https://x.example" target="_blank" rel="noopener noreferrer">lamp</a>',
    )
    expect(html).toContain('<img src="blob:pic" alt="A lamp" />')
    expect(html).not.toContain('href="javascript')
  })
})
