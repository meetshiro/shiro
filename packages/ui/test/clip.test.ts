import { describe, expect, it } from 'vitest'
import { clipPage, readArticle, type Got } from '../src/clip'

const PAGE = `<!doctype html><html lang="en"><head>
<title>The lamplighters’ strike | Harbour Notes</title>
<meta property="og:site_name" content="Harbour Notes">
<meta name="citation_author" content="Harlow, Ada">
<meta name="citation_author" content="Ben Okafor">
<meta property="article:published_time" content="2019-03-09T10:00:00Z">
<link rel="stylesheet" href="/site.css">
<script>track()</script>
</head><body>
<nav><a href="/">Home</a> <a href="/news">News</a></nav>
<article>
<h1>The lamplighters’ strike</h1>
<p>On the night of 9 March, <em>not one lamp</em> was lit between the river and the hill, and the town woke to a dark it had forgotten.</p>
<figure><img src="/img/lamp.jpg" alt="A lamp"><figcaption>The last lamp, 1867</figcaption></figure>
<h2>Eleven days</h2>
<ul><li>The men met at the <a href="/inn">Anchor</a>.</li><li>The council gave way.</li></ul>
<blockquote><p>We kept the light, and the light kept us.</p></blockquote>
<div class="share-buttons"><a href="https://social.example">Share</a></div>
</article>
<footer>© Harbour Notes</footer>
</body></html>`

const enc = new TextEncoder()

describe('web clips', () => {
  it('reads the article and its citation out of a page', () => {
    const r = readArticle(PAGE, 'https://notes.example/strike')
    expect(r.title).toBe('The lamplighters’ strike')
    expect(r.csl).toMatchObject({
      type: 'webpage',
      'container-title': 'Harbour Notes',
      author: [
        { family: 'Harlow', given: 'Ada' },
        { family: 'Okafor', given: 'Ben' },
      ],
      issued: { 'date-parts': [[2019, 3, 9]] },
      URL: 'https://notes.example/strike',
      language: 'en',
    })
    expect(r.markdown).toBe(`# The lamplighters’ strike

Ada Harlow, Ben Okafor · Harbour Notes

<https://notes.example/strike>

On the night of 9 March, *not one lamp* was lit between the river and the hill, and the town woke to a dark it had forgotten.

![A lamp](<picture 1.jpg>)

*The last lamp, 1867*

## Eleven days

- The men met at the [Anchor](https://notes.example/inn).
- The council gave way.

> We kept the light, and the light kept us.
`)
    expect([...r.pictures.keys()]).toEqual(['https://notes.example/img/lamp.jpg'])
  })

  it('clips a page with its pictures and a copy of it', async () => {
    const files: Record<string, Got> = {
      'https://notes.example/strike': {
        url: 'https://notes.example/strike',
        type: 'text/html; charset=utf-8',
        data: enc.encode(PAGE),
      },
      'https://notes.example/site.css': {
        url: 'https://notes.example/site.css',
        type: 'text/css',
        data: enc.encode('body{color:#333}'),
      },
      'https://notes.example/img/lamp.jpg': {
        url: 'https://notes.example/img/lamp.jpg',
        type: 'image/jpeg',
        data: new Uint8Array([1, 2, 3]),
      },
    }
    const asked: string[] = []
    const clip = await clipPage(
      'https://notes.example/strike',
      async (u) => {
        asked.push(u)
        const f = files[u]
        if (!f) throw new Error('404')
        return f
      },
      { at: new Date(2026, 10, 5) },
    )
    expect(clip.title).toBe('The lamplighters’ strike')
    expect(clip.day).toBe('2026-11-05')
    expect(clip.files.map((f) => f.name)).toEqual([
      'The lamplighters’ strike article.md',
      'The lamplighters’ strike 1.jpg',
      'The lamplighters’ strike page 2026-11-05.html',
    ])
    const md = new TextDecoder().decode(clip.files[0]!.data)
    expect(md).toContain('![A lamp](<The lamplighters’ strike 1.jpg>)')
    const copy = new TextDecoder().decode(clip.files[2]!.data)
    expect(copy).toContain('<style>body{color:#333}</style>')
    expect(copy).toContain('data:image/jpeg;base64,AQID')
    expect(copy).not.toContain('track()')
    expect(asked.filter((u) => u.endsWith('lamp.jpg'))).toHaveLength(1)
  })

  it('keeps a linked PDF as the PDF', async () => {
    const clip = await clipPage('https://x.example/papers/tides.pdf', async (u) => ({
      url: u,
      type: 'application/pdf',
      data: enc.encode('%PDF-1.4'),
    }))
    expect(clip.title).toBe('tides')
    expect(clip.files.map((f) => f.name)).toEqual(['tides.pdf'])
  })
})
