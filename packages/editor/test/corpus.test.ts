// @vitest-environment happy-dom
// The round-trip corpus: every fixture loads in the real editor (its schema, not only the
// Markdown parser) and saves back exactly, or with the known change listed here. A non-empty file
// must never load as an empty document.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkLoad, createSceneEditor, editorMarkdown } from '../src/editor'

const dir = join(__dirname, 'fixtures')
/** Known, listed changes on save: [from, to]. */
const KNOWN: Record<string, [string, string][]> = {
  // Verse keeps a line's indent as no-break spaces, which every Markdown reader keeps.
  'prose-import.md': [['>     line two', `> ${'\u00a0'.repeat(4)}line two`]],
}

describe('round-trip corpus', () => {
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'README.md')) {
    it(name, () => {
      const src = readFileSync(join(dir, name), 'utf8')
      const e = createSceneEditor({
        element: document.createElement('div'),
        markdown: src,
        lang: 'en',
      })
      expect(checkLoad(src, e).ok).toBe(true)
      expect(e.state.doc.textContent.trim().length).toBeGreaterThan(0)
      let want = src
      for (const [a, b] of KNOWN[name] ?? []) want = want.replace(a, b)
      expect(editorMarkdown(e)).toBe(want)
      e.destroy()
    })
  }

  // CommonMark constructs a writer's file may hold: each keeps all its words.
  const SPEC = [
    'Setext\n======\n\nText.\n',
    'Line one  \nline two\n',
    '- a\n  - b\n',
    '* star item\n',
    '_under_ and __bold__\n',
    '<details><summary>More</summary>\n\nInside.\n\n</details>\n',
    '1) paren list\n',
    '&copy; entity\n',
    '\\*not emphasis\\*\n',
    '| a | b |\n| --- | --- |\n| `x|y` | z |\n',
  ]
  for (const src of SPEC)
    it(`keeps every word of ${JSON.stringify(src)}`, () => {
      const e = createSceneEditor({
        element: document.createElement('div'),
        markdown: src,
        lang: 'en',
      })
      expect(checkLoad(src, e).ok).toBe(true)
      e.destroy()
    })

  // Text written as it is keeps its blank lines: code, and HTML that may hold them.
  const VERBATIM = [
    '```js\nconst x = 1\n\n\n\nconst y = 2\n```\n',
    '    indented\n\n\n\n    code\n',
    '> ```\n> a\n>\n>\n> b\n> ```\n',
    '- item\n\n  ```\n  a\n\n\n  b\n  ```\n',
    '<!--\na comment\n\n\nwith blank lines\n-->\n',
  ]
  for (const src of VERBATIM)
    it(`keeps ${JSON.stringify(src)} as written`, () => {
      const e = createSceneEditor({
        element: document.createElement('div'),
        markdown: src,
        lang: 'en',
      })
      const out = editorMarkdown(e)
      expect(out).not.toMatch(/[\ufdd0\ufdd1]/)
      expect(out).toBe(src)
      e.destroy()
    })
})
