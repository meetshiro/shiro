import { describe, expect, it } from 'vitest'
import {
  addChild,
  addSibling,
  indent,
  layoutMindMap,
  MemoryFs,
  mindLabel,
  mindLinks,
  moveNode,
  outdent,
  parseMindMap,
  removeNode,
  serializeMindMap,
  World,
  type MindNode,
} from '../src'

const BODY = `# The drowned city

- Who lives there
  - [[Mara Vey]]
  - The sluice guild
- Why it floods
  - The Accord fails
* Where
\t1. Low town

Some loose thought.
`

const texts = (n: MindNode): unknown => [n.text, n.children.map(texts)]

describe('mind maps', () => {
  it('reads the heading as the centre and the list as branches, keeping the rest', () => {
    const m = parseMindMap(BODY, 'Untitled')
    expect(texts(m.root)).toEqual([
      'The drowned city',
      [
        [
          'Who lives there',
          [
            ['[[Mara Vey]]', []],
            ['The sluice guild', []],
          ],
        ],
        ['Why it floods', [['The Accord fails', []]]],
        ['Where', [['Low town', []]]],
      ],
    ])
    expect(m.rest).toBe('Some loose thought.')
    const again = parseMindMap(serializeMindMap(m), 'x')
    expect(again).toEqual(m)
    expect(parseMindMap('', 'Empty').root).toEqual({ text: 'Empty', children: [] })
  })

  it('reads links and labels', () => {
    expect(mindLinks('[[Mara Vey]] and [[Port|the port]]')).toEqual(['Mara Vey', 'Port'])
    expect(mindLabel('[[Mara Vey]] and [[Port|the port]]')).toBe('Mara Vey and the port')
  })

  it('adds, removes, moves, indents and outdents ideas', () => {
    let { root } = parseMindMap(BODY, 'x')
    let at: number[]
    ;[root, at] = addChild(root, [1], 'Rain')
    expect(at).toEqual([1, 1])
    ;[root, at] = addSibling(root, [0], 'When')
    expect(at).toEqual([1])
    expect(root.children.map((c) => c.text)).toEqual([
      'Who lives there',
      'When',
      'Why it floods',
      'Where',
    ])
    root = removeNode(root, [1])
    ;[root, at] = moveNode(root, [0, 1], [2])
    expect(at).toEqual([2, 1])
    expect(root.children[0]!.children.map((c) => c.text)).toEqual(['[[Mara Vey]]'])
    // An idea never goes inside itself.
    const [same] = moveNode(root, [0], [0, 0])
    expect(same).toBe(root)
    ;[root, at] = indent(root, [1])
    expect(at).toEqual([0, 1])
    ;[root, at] = outdent(root, at)
    expect(at).toEqual([1])
    expect(root.children.map((c) => c.text)).toEqual(['Who lives there', 'Why it floods', 'Where'])
    ;[root, at] = moveNode(root, [0], [], 3)
    expect(root.children.map((c) => c.text)).toEqual(['Why it floods', 'Where', 'Who lives there'])
    expect(at).toEqual([2])
  })

  it('lays the main branches out on both sides, each idea centred on its own', () => {
    const { root } = parseMindMap(BODY, 'x')
    const l = layoutMindMap(root, { measure: (t) => t.length * 7, row: 30, gap: 36 })
    const box = (p: string) => l.boxes.find((b) => b.path.join('.') === p)!
    expect(box('').side).toBe('centre')
    expect(box('0').side).toBe('right')
    expect(box('2').side).toBe('left')
    expect(box('0').y).toBe((box('0.0').y + box('0.1').y) / 2)
    expect(box('2').x + box('2').w).toBeLessThan(box('').x)
    expect(box('0.0').branch).toBe(0)
    expect(l.edges).toHaveLength(7)
    const folded = layoutMindMap(root, { measure: () => 40, folded: new Set(['0']) })
    expect(folded.boxes.find((b) => b.path.join('.') === '0')!.folded).toBe(true)
    expect(folded.boxes.some((b) => b.path.join('.') === '0.0')).toBe(false)
  })

  it('keeps diagrams and mind maps out of the entries the story uses', async () => {
    const fs = new MemoryFs()
    await fs.mkdir('World')
    const w = await World.open(fs, 'World')
    await w.create('character', 'Mara Vey')
    await w.create('mindmap', 'The drowned city')
    await w.create('diagram', 'The Accord')
    expect(w.list().map((e) => e.name)).toEqual(['Mara Vey'])
    expect(w.list('mindmap').map((e) => e.folder)).toEqual(['Mind maps'])
    expect(w.list(undefined, { pages: true })).toHaveLength(3)
    expect(w.find('The Accord')?.kind).toBe('diagram')
    expect(w.knownWords()).not.toContain('drowned')
  })
})
