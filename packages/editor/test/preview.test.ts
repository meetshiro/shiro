import { describe, expect, it } from 'vitest'
import { previewHtml } from '../src'

describe('Markdown preview', () => {
  it('renders Markdown, and shows HTML as text', () => {
    expect(previewHtml('# Storm\n**Mara** waits\nby the rail')).toBe(
      '<h1>Storm</h1>\n<p><strong>Mara</strong> waits<br>\nby the rail</p>\n',
    )
    expect(previewHtml('<img src=x onerror=alert(1)>')).toBe(
      '<p>&lt;img src=x onerror=alert(1)&gt;</p>\n',
    )
  })
  it('reads a year at the start of a line as text, not a numbered list', () => {
    expect(previewHtml('1998. She keeps the watch.')).toBe('<p>1998. She keeps the watch.</p>\n')
    expect(previewHtml('> 2004) A promise')).toBe(
      '<blockquote>\n<p>2004) A promise</p>\n</blockquote>\n',
    )
    expect(previewHtml('1. Climb\n2. Wait')).toBe('<ol>\n<li>Climb</li>\n<li>Wait</li>\n</ol>\n')
    expect(previewHtml('12. Twelfth')).toBe('<ol start="12">\n<li>Twelfth</li>\n</ol>\n')
  })
  it('opens links in a new window and refuses script links', () => {
    expect(previewHtml('[map](https://example.com)')).toContain(
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer">map</a>',
    )
    expect(previewHtml('[x](javascript:alert(1))')).not.toContain('href="javascript')
  })
  it('reads wikilinks, CriticMarkup and private notes as the text they show', () => {
    expect(
      previewHtml('[[Mara Vey|Mara]] meets [[Joss#Past]]{++ at last++}{-- never--} %%why%%'),
    ).toBe('<p>Mara meets Joss › Past at last</p>\n')
  })
  it('turns wikilinks into links into the book when it can find them', () => {
    const link = (t: string) => (t === "Ploy's condo" ? 'e1' : null)
    expect(
      previewHtml("- **Home:** [[Ploy's condo|the condo]], [[Nowhere]] `[[code]]`", { link }),
    ).toBe(
      '<ul>\n<li><strong>Home:</strong> <a class="wikilink" href="#" data-link="e1">the condo</a>, ' +
        '<span class="wikilink missing">Nowhere</span> <code>[[code]]</code></li>\n</ul>\n',
    )
    expect(previewHtml('[[<b>x</b>]]', { link: () => '"><script>' })).toBe(
      '<p><a class="wikilink" href="#" data-link="&quot;&gt;&lt;script&gt;">&lt;b&gt;x&lt;/b&gt;</a></p>\n',
    )
  })
})
