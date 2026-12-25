import { describe, expect, it } from 'vitest'
import {
  applyImport,
  countWords,
  MemoryFs,
  momentLine,
  momentName,
  parseBody,
  shapeManuscript,
  type Block,
  type ImportNode,
  type ImportPlan,
} from '../src'

const scene = (title: string, body: string, children: ImportNode[] = []): ImportNode => ({
  title,
  kind: 'scene',
  body,
  meta: {},
  children,
})
const folder = (title: string, children: ImportNode[]): ImportNode => ({
  title,
  kind: 'folder',
  meta: {},
  children,
})
const outline = (nodes: ImportNode[]): unknown =>
  nodes.map((n) => (n.kind === 'folder' ? [n.title, outline(n.children)] : n.title))

describe('moments', () => {
  it('writes and reads a moment line', () => {
    expect(momentLine('Reading aloud')).toBe('%%moment: Reading aloud%%')
    expect(momentLine('  two\nlines %% here ')).toBe('%%moment: two lines % here%%')
    expect(momentLine('')).toBe('%%moment:%%')
    expect(momentName('%%moment: Reading aloud%%')).toBe('Reading aloud')
    expect(momentName('%%moment:%%')).toBe('')
    expect(momentName('%%index: Term%%')).toBeNull()
    expect(momentName('Text %%moment: x%%')).toBeNull()
  })

  it('never counts and never prints', () => {
    const text = `First.\n\n${momentLine('Burned')}\n\nSecond.`
    expect(countWords(text)).toBe(2)
    const blocks = parseBody(text, { noteCount: 0, notes: [] })
    const words = JSON.stringify(blocks)
    expect(words).not.toContain('Burned')
    expect(words).not.toContain('moment')
    // No scene break and no empty paragraph where the moment was.
    expect(blocks.map((b: Block) => b.t)).toEqual(['p', 'p'])
  })
})

describe('import shape', () => {
  it('keeps a document holding documents inside a chapter as one scene with moments', () => {
    const shaped = shapeManuscript([
      folder('Chapter 1', [
        scene('The crossing', 'Rain.'),
        scene('The letter', 'Opening.', [
          scene('Mara finds it', 'Under the door.'),
          scene('Reading aloud', 'Twice.', [scene('Burned', 'Ash.')]),
        ]),
      ]),
    ])
    expect(outline(shaped)).toEqual([['Chapter 1', ['The crossing', 'The letter']]])
    expect(shaped[0]!.children[1]!.body).toBe(
      [
        'Opening.',
        '%%moment: Mara finds it%%',
        'Under the door.',
        '%%moment: Reading aloud%%',
        'Twice.',
        '%%moment: Burned%%',
        'Ash.',
      ].join('\n\n'),
    )
  })

  it('makes a document holding documents a chapter at the top and in a part', () => {
    const shaped = shapeManuscript([
      scene('Prologue', 'Before.', [scene('Dawn', 'Light.')]),
      folder('Part One', [
        scene('Chapter 1', '', [scene('Harbour', 'Boats.')]),
        scene('Chapter 2', 'Its own text.', [scene('Storm', 'Wind.')]),
      ]),
    ])
    expect(outline(shaped)).toEqual([
      ['Prologue', ['Prologue', 'Dawn']],
      [
        'Part One',
        [
          ['Chapter 1', ['Harbour']],
          ['Chapter 2', ['Chapter 2', 'Storm']],
        ],
      ],
    ])
  })

  it('no longer turns a chapter into a part', async () => {
    const plan: ImportPlan = {
      kind: 'scrivener',
      title: 'Salt',
      language: 'en',
      type: 'novel',
      manuscript: shapeManuscript([
        folder('Chapter 1', [scene('Harbour', 'Boats.', [scene('Later', 'Night.')])]),
      ]),
      notes: [],
      entries: [],
      files: [],
      labels: [],
      statuses: [],
      report: [],
    }
    const vault = await applyImport(plan, new MemoryFs(), {})
    const chapter = vault.manuscript.children[0]!
    expect(chapter.children.map((c) => c.kind)).toEqual(['scene'])
    expect(vault.bodyOf(chapter.children[0]!.id)).toContain('%%moment: Later%%')
  })
})
