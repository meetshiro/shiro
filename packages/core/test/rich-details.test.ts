import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import {
  buildBook,
  MemoryFs,
  plain,
  presetSettings,
  toDocx,
  toEpub,
  toHtml,
  toMarkdown,
  toPlainText,
  toTypst,
  Vault,
  type Block,
  type Run,
} from '../src'
import { penOf } from './fixtures/book'

// Summaries, synopses and epigraphs are written in a rich text field: their value is Markdown,
// over several lines. It has to come back as it was written, and print formatted.

const NOW = new Date('2027-03-01T10:00:00Z')
/** Markdown with what a field writes: a list, a blank line, a line of its own, a rule. */
const RICH = [
  'Mara reaches the *harbour*.',
  'She waits.',
  '',
  '- The ferry is gone',
  '- **Nobody** knows why',
  '',
  '---',
  '',
  'id: not a key',
].join('\n')

function project() {
  return new MemoryFs({
    '.shiro/project.json': JSON.stringify({
      id: 'P',
      title: 'T',
      type: 'novel',
      language: 'en',
      schema: 1,
    }),
    'Manuscript/01 Arrival/01 The harbour/01 A.md': '---\nid: A\ntype: scene\n---\n\nText of A.\n',
  })
}

describe('rich text in scene and folder details', () => {
  it('keeps a multi-line synopsis in front matter, the text under it untouched', async () => {
    const fs = project()
    const v = await Vault.open(fs)
    await v.updateMeta('A', { synopsis: RICH })
    const again = await Vault.open(fs)
    expect(again.node('A')!.meta.synopsis).toBe(RICH)
    expect(again.node('A')!.meta.id).toBe('A')
    expect(again.bodyOf('A').trim()).toBe('Text of A.')
  })

  it('keeps a multi-line chapter summary and part epigraph in the folder file', async () => {
    const fs = project()
    const v = await Vault.open(fs)
    const part = v.outline().parts[0]!.node
    const chapter = part.children.find((c) => c.kind === 'folder')!
    await v.updateFolder(chapter.id, { summary: RICH })
    await v.updateFolder(part.id, { summary: RICH, epigraph: '*All* that we see.\n— Poe' })
    const again = await Vault.open(fs)
    const p = again.outline().parts[0]!.node
    expect(p.meta.summary).toBe(RICH)
    expect(p.meta.epigraph).toBe('*All* that we see.\n— Poe')
    expect(p.children.find((c) => c.kind === 'folder')!.meta.summary).toBe(RICH)
  })
})

describe('a formatted epigraph in print', () => {
  const quoteOf = (blocks: Block[]) =>
    blocks.find((b) => b.t === 'quote') as Extract<Block, { t: 'quote' }>
  const runsOf = (q: Extract<Block, { t: 'quote' }>) =>
    q.blocks.flatMap((b) => ('runs' in b ? (b.runs as Run[]) : []))

  it('prints the book’s and a part’s epigraph with their italics, attributed', async () => {
    const fs = project()
    const v = await Vault.open(fs)
    const part = v.outline().parts[0]!.node
    // Two lines of verse (Shift+Enter in the field) and the attribution under them.
    await v.updateFolder(part.id, {
      epigraph: 'All that we see or *seem*\nIs but a dream.\n— Poe',
    })
    const publish = {
      penName: penOf('Ada Lark'),
      epigraph: 'The sea is *the same* everywhere.\n— Joss',
    }
    const s = presetSettings('kdp-ebook', 'en')
    const book = buildBook({ vault: v, settings: s, publish, now: NOW })

    const front = quoteOf(book.sections.find((x) => x.kind === 'epigraph')!.blocks)
    expect(plain(front.by!)).toBe('Joss')
    expect(
      runsOf(front)
        .filter((r) => r.em)
        .map((r) => r.text),
    ).toEqual(['the same'])

    const ofPart = quoteOf(book.sections.find((x) => x.kind === 'part')!.blocks)
    expect(plain(ofPart.by!)).toBe('Poe')
    expect(
      runsOf(ofPart)
        .filter((r) => r.em)
        .map((r) => r.text),
    ).toEqual(['seem'])
    // The line break stays one, and nothing of the Markdown is left in the text.
    expect(runsOf(ofPart).some((r) => r.br)).toBe(true)
    expect(plain(runsOf(ofPart))).not.toMatch(/[*\\]/)

    // Every format prints the emphasis as its own.
    expect(toHtml(book, s)).toContain('<em>the same</em>')
    expect(toHtml(book, s)).toContain('<em>seem</em>')
    const epub = unzipSync(toEpub(book, s))
    const pages = Object.entries(epub)
      .filter(([k]) => k.endsWith('.xhtml'))
      .map(([, x]) => strFromU8(x))
      .join('\n')
    expect(pages).toContain('<em>the same</em>')
    expect(pages).toContain('<em>seem</em>')
    expect(toMarkdown(book, s)).toContain('*the same*')
    expect(toMarkdown(book, s)).toContain('*seem*')
    expect(toPlainText(book, s)).toContain('The sea is the same everywhere.')
    const print = presetSettings('kdp-paperback', 'en')
    const printed = buildBook({ vault: v, settings: print, publish, now: NOW })
    const typst = toTypst(printed, print, 30)
    expect(typst).toMatch(/emph\[the same\]|_the same_/)
    expect(typst).toMatch(/emph\[seem\]|_seem_/)
    const docx = strFromU8(unzipSync(await toDocx(printed, print))['word/document.xml']!)
    expect(docx).toMatch(/<w:i\/>[\s\S]{0,200}the same/)
  })
})
