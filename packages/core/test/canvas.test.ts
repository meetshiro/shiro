import { describe, expect, it } from 'vitest'
import {
  adoptBoardCanvas,
  applyCanvasOrder,
  BOARD_CANVAS,
  alignRects,
  arrowOrder,
  canvasItem,
  canvasItems,
  chapterForNode,
  distributeRects,
  docCard,
  entryCard,
  facingSide,
  healCanvas,
  markdownSection,
  MemoryFs,
  mergeCanvas,
  noteToScene,
  parseCanvas,
  planCanvasOrder,
  readCanvas,
  readingOrder,
  readWhiteboard,
  sceneFromNote,
  serializeCanvas,
  tidyRects,
  undoHistory,
  Vault,
  whiteboardFile,
  World,
  writeCanvas,
  writeWhiteboard,
  type CanvasNode,
  type CanvasScope,
  type JsonCanvas,
} from '../src'

const scene = (id: string) => `---\nid: ${id}\ntype: scene\n---\n\nText.\n`

async function book() {
  const fs = new MemoryFs({
    '.shiro/project.json': JSON.stringify({
      id: 'P',
      title: 'Salt',
      type: 'novel',
      language: 'en',
      schema: 1,
    }),
    'Manuscript/01 One/01 Flats.md': scene('A'),
    'Manuscript/01 One/02 Ferry.md': scene('B'),
    'Manuscript/02 Two/01 Dawn.md': scene('C'),
    'Manuscript/02 Two/02 Later.md': scene('D'),
    'Notes/Idea.md': '---\nid: N\ntype: note\n---\n\nAn idea.\n',
    'World/Characters/Mara.md': '---\nid: M\ntype: character\nname: Mara\n---\n\nA keeper.\n',
  })
  return { fs, vault: await Vault.open(fs) }
}

const at = (x: number, y: number, width = 200, height = 100) => ({ x, y, width, height })
function card(vault: Vault, id: string, x: number, y: number): CanvasNode {
  return docCard({ vault }, vault.node(id)!, at(x, y))
}
const titles = (v: Vault) =>
  v.manuscript.children.map((c) => [c.title, c.children.map((s) => s.title)])

describe('JSON Canvas files', () => {
  it('round-trips nodes and edges, keeping keys Shiro does not know', () => {
    const text = JSON.stringify({
      nodes: [
        { id: 'a', type: 'text', text: 'Storm', x: 0, y: 0, width: 250, height: 60, color: '1' },
        { id: 'b', type: 'link', url: 'https://example.com', x: 300, y: 0, width: 200, height: 60 },
        { id: 'g', type: 'group', label: 'Act I', x: -20, y: -20, width: 600, height: 200 },
        { id: 'z', type: 'file', file: 'x.md', x: 0, y: 0, width: 1, height: 1, plugin: 'kept' },
      ],
      edges: [{ id: 'e', fromNode: 'a', toNode: 'b', fromSide: 'right', label: 'then' }],
      extra: { kept: true },
    })
    const c = parseCanvas(text)
    expect(c.nodes.map((n) => n.id)).toEqual(['a', 'b', 'g', 'z'])
    expect(c.nodes[3]!.plugin).toBe('kept')
    expect(c.extra).toEqual({ kept: true })
    expect(parseCanvas(serializeCanvas(c))).toEqual(c)
    expect(serializeCanvas(c)).toMatch(/^\{\n\t"nodes"/)
  })

  it('drops what it cannot read instead of failing', () => {
    expect(parseCanvas('not json')).toEqual({ nodes: [], edges: [] })
    const c = parseCanvas(
      JSON.stringify({
        nodes: [
          { id: 'a', type: 'text', text: 'ok', x: 0, y: 0, width: 10, height: 10 },
          { id: 'a', type: 'text', text: 'twice', x: 0, y: 0, width: 10, height: 10 },
          { id: 'b', type: 'shape', x: 0, y: 0, width: 10, height: 10 },
          { id: 'c', type: 'text', x: 'left', y: 0, width: 10, height: 10 },
        ],
        edges: [
          { id: 'e1', fromNode: 'a', toNode: 'gone' },
          { id: 'e2', fromNode: 'a', toNode: 'a', toSide: 'middle' },
        ],
      }),
    )
    expect(c.nodes.map((n) => n.id)).toEqual(['a'])
    expect(c.edges).toEqual([{ id: 'e2', fromNode: 'a', toNode: 'a' }])
  })

  it('reads and writes the board at the root of the vault', async () => {
    const { fs } = await book()
    expect(await readCanvas(fs)).toEqual({ nodes: [], edges: [] })
    const c: JsonCanvas = {
      nodes: [{ id: 'a', type: 'text', text: 'Hi', x: 0, y: 0, width: 10, height: 10 }],
      edges: [],
    }
    await writeCanvas(fs, c)
    expect(await fs.exists(BOARD_CANVAS)).toBe(true)
    expect(await readCanvas(fs)).toEqual(c)
  })
})

describe('cards', () => {
  it('stand for scenes, notes, entries and images, and follow renames', async () => {
    const { fs, vault } = await book()
    const world = await World.open(fs, 'World')
    const c: JsonCanvas = {
      nodes: [
        card(vault, 'A', 0, 0),
        { id: 'n', type: 'file', file: 'Notes/Idea.md', ...at(0, 200) },
        { id: 'm', type: 'file', file: 'World/Characters/Mara.md', ...at(0, 400) },
        { id: 'i', type: 'file', file: 'Board/map.png', ...at(0, 600) },
        { id: 'x', type: 'file', file: 'Gone.pdf', ...at(0, 800) },
      ],
      edges: [],
    }
    const kinds = () => c.nodes.map((n) => canvasItem(n, { vault, world }).kind)
    expect(kinds()).toEqual(['doc', 'doc', 'entry', 'image', 'missing'])
    expect([...canvasItems(c, { vault, world }).values()].map((i) => i.kind)).toEqual(kinds())
    expect(c.nodes[0]!.shiroId).toBe('A')

    await vault.rename('A', 'Salt Flats')
    expect(healCanvas(c, { vault, world })).toBe(true)
    expect(c.nodes[0]!.file).toBe('Manuscript/01 One/01 Salt Flats.md')
    expect(c.nodes[1]!.shiroId).toBe('N')
    expect(c.nodes[2]!.shiroId).toBe('M')
    expect(healCanvas(c, { vault, world })).toBe(false)
  })

  it('pick the side facing the other card for arrows', () => {
    expect(facingSide(at(0, 0), at(400, 0))).toBe('right')
    expect(facingSide(at(400, 0), at(0, 30))).toBe('left')
    expect(facingSide(at(0, 0), at(0, 300))).toBe('bottom')
    expect(facingSide(at(0, 300), at(20, 0))).toBe('top')
  })
})

describe('reading order', () => {
  const rects = [
    { id: 'c', ...at(0, 160) },
    { id: 'b', ...at(260, 12) },
    { id: 'a', ...at(0, 0) },
    { id: 'd', ...at(250, 170) },
  ]
  it('reads rows left to right, tolerating cards a little out of line', () => {
    expect(readingOrder(rects).map((r) => r.id)).toEqual(['a', 'b', 'c', 'd'])
  })
  it('reads columns top to bottom', () => {
    expect(readingOrder(rects, 'columns').map((r) => r.id)).toEqual(['a', 'c', 'b', 'd'])
  })
})

describe('committing the canvas to the manuscript', () => {
  it('swaps loose scenes into the places they held, leaving the others', async () => {
    const { vault } = await book()
    // D, B, A read left to right; C is not on the canvas.
    const c: JsonCanvas = {
      nodes: [card(vault, 'D', 0, 0), card(vault, 'B', 300, 0), card(vault, 'A', 600, 0)],
      edges: [],
    }
    const plan = planCanvasOrder(c, { vault })
    expect(plan.order).toEqual(['D', 'B', 'A'])
    expect(plan.moved.sort()).toEqual(['A', 'D'])
    await applyCanvasOrder({ vault }, plan, c)
    expect(titles(vault)).toEqual([
      ['One', ['Later', 'Ferry']],
      ['Two', ['Dawn', 'Flats']],
    ])
    expect(c.nodes[0]!.file).toBe('Manuscript/01 One/01 Later.md')
    expect(planCanvasOrder(c, { vault }).moved).toEqual([])
  })

  it('sends the scenes in a labelled group to that chapter, creating it if needed', async () => {
    const { vault } = await book()
    const c: JsonCanvas = {
      nodes: [
        { id: 'g1', type: 'group', label: ' two ', ...at(-20, -20, 300, 400) },
        card(vault, 'B', 0, 0),
        card(vault, 'A', 0, 150),
        { id: 'g2', type: 'group', label: 'Three', ...at(400, -20, 300, 400) },
        card(vault, 'D', 420, 0),
        { id: 'note', type: 'text', text: 'Why?', ...at(420, 150) },
      ],
      edges: [],
    }
    const plan = planCanvasOrder(c, { vault })
    expect(plan.order).toEqual(['B', 'A', 'D'])
    expect(plan.folders.map((f) => [f.id, f.title, f.children])).toEqual([
      ['Manuscript/01 One', 'One', []],
      ['Manuscript/02 Two', 'Two', ['B', 'A', 'C']],
      [null, 'Three', ['D']],
    ])
    await applyCanvasOrder({ vault }, plan, c)
    expect(titles(vault)).toEqual([
      ['One', []],
      ['Two', ['Ferry', 'Flats', 'Dawn']],
      ['Three', ['Later']],
    ])
    expect(c.nodes[4]!.file).toBe('Manuscript/03 Three/01 Later.md')
  })

  it('counts a scene placed twice once, and ignores notes and unlabelled groups', async () => {
    const { vault } = await book()
    const c: JsonCanvas = {
      nodes: [
        { id: 'g', type: 'group', ...at(-20, -20, 900, 200) },
        card(vault, 'B', 0, 0),
        card(vault, 'A', 300, 0),
        card(vault, 'B', 600, 0),
        { id: 'n', type: 'file', file: 'Notes/Idea.md', ...at(0, 300) },
      ],
      edges: [],
    }
    const plan = planCanvasOrder(c, { vault })
    expect(plan.order).toEqual(['B', 'A'])
    await applyCanvasOrder({ vault }, plan, c)
    expect(titles(vault)[0]).toEqual(['One', ['Ferry', 'Flats']])
  })
})

describe('files from Obsidian', () => {
  it('shows other Markdown files, and the section a subpath names', async () => {
    const { vault } = await book()
    const c: JsonCanvas = {
      nodes: [
        { id: 'o', type: 'file', file: 'Ideas/Plot.md', subpath: '#Act two', ...at(0, 0) },
        { id: 'h', type: 'file', file: 'Notes/Idea.md', subpath: '#^x1', ...at(0, 200) },
      ],
      edges: [],
    }
    expect(canvasItem(c.nodes[0]!, { vault })).toEqual({
      kind: 'markdown',
      path: 'Ideas/Plot.md',
      root: 'vault',
      subpath: '#Act two',
    })
    expect(canvasItem(c.nodes[1]!, { vault })).toMatchObject({ kind: 'doc', subpath: '#^x1' })
    const text =
      '---\ntitle: Plot\n---\n# Plot\n\n## Act one\nThe storm.\n\n## Act two\nThe wreck.\n### Detail\nSalt.\n\n## Act three\nHome.\n\nA line ^x1\n'
    expect(markdownSection(text, '#Act two')).toBe('## Act two\nThe wreck.\n### Detail\nSalt.')
    expect(markdownSection(text, '#Plot#Act three')).toBe('## Act three\nHome.\n\nA line ^x1')
    expect(markdownSection(text, '#^x1')).toBe('A line')
    expect(markdownSection(text, '#Nowhere')).toBe(markdownSection(text))
    expect(markdownSection(text)).not.toContain('title: Plot')
  })

  it('writes paths from the series folder for a book in a series', async () => {
    const series = new MemoryFs({
      'World/Characters/Mara.md': '---\nid: M\ntype: character\nname: Mara\n---\n',
    })
    const { vault } = await book()
    const world = await World.open(series, 'World')
    const scope: CanvasScope = { vault, world, prefix: 'Salt' }
    const scene = docCard(scope, vault.node('A')!, at(0, 0))
    const mara = entryCard(scope, world.get('M')!, at(0, 200))
    expect(scene.file).toBe('Salt/Manuscript/01 One/01 Flats.md')
    expect(mara.file).toBe('World/Characters/Mara.md')
    // Found by path alone too, and an older canvas without the prefix still reads.
    const c: JsonCanvas = {
      nodes: [
        { ...scene, shiroId: undefined },
        { ...mara, shiroId: undefined },
        { id: 'old', type: 'file', file: 'Manuscript/01 One/02 Ferry.md', ...at(0, 400) },
        { id: 'img', type: 'file', file: 'World/assets/map.png', ...at(0, 600) },
      ],
      edges: [],
    }
    const items = canvasItems(c, scope)
    expect([...items.values()].map((i) => i.kind)).toEqual(['doc', 'entry', 'doc', 'image'])
    expect(items.get('img')).toMatchObject({ root: 'world', path: 'World/assets/map.png' })
    expect(healCanvas(c, scope)).toBe(true)
    expect(c.nodes[2]!.file).toBe('Salt/Manuscript/01 One/02 Ferry.md')
    expect(c.nodes[1]!.shiroId).toBe('M')
  })
})

describe('arrows', () => {
  it('order cards along them, from where each chain starts, loops broken by place', () => {
    const n = (id: string, x: number, y: number): CanvasNode => ({
      id,
      type: 'text',
      text: id,
      ...at(x, y),
    })
    const c: JsonCanvas = {
      nodes: [n('a', 0, 0), n('b', 300, 0), n('c', 600, 0), n('d', 0, 300)],
      edges: [
        { id: '1', fromNode: 'c', toNode: 'a' },
        { id: '2', fromNode: 'a', toNode: 'b' },
      ],
    }
    expect(arrowOrder(c)).toEqual(['c', 'a', 'b', 'd'])
    c.edges.push({ id: '3', fromNode: 'b', toNode: 'c' })
    expect(arrowOrder(c)).toEqual(['a', 'b', 'c', 'd'])
    // An arrow whose head is at its start reads backwards.
    c.edges = [{ id: '4', fromNode: 'a', toNode: 'd', fromEnd: 'arrow', toEnd: 'none' }]
    expect(arrowOrder(c)).toEqual(['d', 'a', 'b', 'c'])
  })

  it('set the manuscript order when the commit follows them', async () => {
    const { vault } = await book()
    const a = card(vault, 'A', 0, 0)
    const b = card(vault, 'B', 300, 0)
    const note = { id: 'n', type: 'text' as const, text: 'Then', ...at(600, 0) }
    const c: JsonCanvas = {
      nodes: [a, b, note],
      edges: [
        { id: '1', fromNode: b.id, toNode: 'n' },
        { id: '2', fromNode: 'n', toNode: a.id },
      ],
    }
    expect(planCanvasOrder(c, { vault }, 'rows').moved).toEqual([])
    const plan = planCanvasOrder(c, { vault }, 'arrows')
    expect(plan.order).toEqual(['B', 'A'])
    await applyCanvasOrder({ vault }, plan, c)
    expect(titles(vault)[0]).toEqual(['One', ['Ferry', 'Flats']])
  })
})

describe('notes into scenes', () => {
  it('take the first line as title and the rest as synopsis', () => {
    expect(sceneFromNote('## The *storm*\nMara is cut off.\n\nNo ferry.')).toEqual({
      title: 'The storm',
      synopsis: 'Mara is cut off. No ferry.',
    })
    expect(sceneFromNote('  \n- A list item')).toEqual({ title: 'A list item', synopsis: '' })
  })

  it('becomes a scene card in place, keeping its arrows, in the chapter it sits near', async () => {
    const { vault } = await book()
    const c: JsonCanvas = {
      nodes: [
        card(vault, 'C', 0, 0),
        { id: 'n', type: 'text', text: 'Wreck\nThe boat is found.', color: '4', ...at(0, 150) },
        { id: 'g', type: 'group', label: 'One', ...at(500, -20, 300, 300) },
        { id: 'm', type: 'text', text: 'In one', ...at(520, 0) },
      ],
      edges: [{ id: 'e', fromNode: 'n', toNode: 'm' }],
    }
    expect(chapterForNode(c, { vault }, 'n').title).toBe('Two')
    expect(chapterForNode(c, { vault }, 'm').title).toBe('One')
    const scene = await noteToScene({ vault }, c, 'n', {
      chapter: chapterForNode(c, { vault }, 'n').id,
      ...sceneFromNote((c.nodes[1] as { text: string }).text),
    })
    expect(scene.title).toBe('Wreck')
    expect(scene.meta.synopsis).toBe('The boat is found.')
    expect(titles(vault)[1]).toEqual(['Two', ['Dawn', 'Later', 'Wreck']])
    expect(c.nodes[1]).toEqual({
      id: 'n',
      type: 'file',
      file: 'Manuscript/02 Two/03 Wreck.md',
      shiroId: scene.id,
      color: '4',
      ...at(0, 150),
    })
    expect(c.edges).toHaveLength(1)
  })
})

describe('two versions of a canvas', () => {
  const note = (id: string, x: number, text = id): CanvasNode => ({
    id,
    type: 'text',
    text,
    ...at(x, 0),
  })
  it('keep both people’s changes, card by card', () => {
    const base: JsonCanvas = {
      nodes: [note('a', 0), note('b', 300), note('c', 600)],
      edges: [{ id: 'e', fromNode: 'a', toNode: 'c' }],
    }
    const ours: JsonCanvas = {
      nodes: [note('a', 50), note('b', 300), note('c', 600), note('mine', 900)],
      edges: base.edges,
    }
    const theirs: JsonCanvas = {
      nodes: [note('a', 0), note('b', 300, 'edited'), note('theirs', 0)],
      edges: [],
    }
    const m = mergeCanvas(base, ours, theirs)
    expect(m.nodes.map((n) => [n.id, n.x, (n as { text: string }).text])).toEqual([
      ['a', 50, 'a'],
      ['b', 300, 'edited'],
      ['theirs', 0, 'theirs'],
      ['mine', 900, 'mine'],
    ])
    // They removed c, so its arrow goes too.
    expect(m.edges).toEqual([])
  })
  it('let ours stand when both changed one card', () => {
    const base: JsonCanvas = { nodes: [note('a', 0)], edges: [] }
    const m = mergeCanvas(
      base,
      { nodes: [note('a', 10)], edges: [] },
      { nodes: [note('a', 20)], edges: [] },
    )
    expect(m.nodes[0]!.x).toBe(10)
  })
})

describe('arranging cards', () => {
  const r = (id: string, x: number, y: number, w = 100, h = 50) => ({
    id,
    x,
    y,
    width: w,
    height: h,
  })
  it('aligns and distributes', () => {
    const items = [r('a', 0, 0), r('b', 140, 30, 200), r('c', 500, 10)]
    expect([...alignRects(items, 'top').values()].map((p) => p.y)).toEqual([0, 0, 0])
    expect([...alignRects(items, 'right').values()].map((p) => p.x)).toEqual([500, 400, 500])
    expect(alignRects(items, 'middle').get('a')).toEqual({ x: 0, y: 15 })
    const d = distributeRects(items, 'horizontal')
    expect([d.get('a')!.x, d.get('b')!.x, d.get('c')!.x]).toEqual([0, 200, 500])
    expect(distributeRects(items.slice(0, 2), 'vertical').size).toBe(0)
  })
  it('tidies rows, keeping the reading order', () => {
    const t = tidyRects([r('b', 230, 12), r('a', 10, 0), r('c', 0, 200, 100, 80)], 40)
    expect(Object.fromEntries(t)).toEqual({
      a: { x: 0, y: 0 },
      b: { x: 140, y: 0 },
      c: { x: 0, y: 90 },
    })
  })
})

describe('whiteboards', () => {
  it('are World pages with a JSON Canvas file of their own beside them', async () => {
    const { fs } = await book()
    const w = await World.open(fs, 'World')
    const e = await w.create('whiteboard', 'Plot')
    expect(e.kind).toBe('whiteboard')
    expect(e.path).toBe('World/Whiteboards/Plot.md')
    expect(e.data.canvas).toBe('Plot.canvas')
    expect(whiteboardFile(e)).toBe('World/Whiteboards/Plot.canvas')
    expect(parseCanvas(await fs.read('World/Whiteboards/Plot.canvas'))).toEqual({
      nodes: [],
      edges: [],
    })
    // A page, not a thing of the story.
    expect(w.list().some((x) => x.id === e.id)).toBe(false)
    expect(w.list('whiteboard').map((x) => x.name)).toEqual(['Plot'])
    const second = await w.create('whiteboard', 'Plot')
    expect(whiteboardFile(second)).toBe('World/Whiteboards/Plot 2.canvas')
  })

  it('keep their cards through a rename, a move, a copy and the trash', async () => {
    const { fs, vault } = await book()
    const w = await World.open(fs, 'World')
    let e = await w.create('whiteboard', 'Plot')
    const c: JsonCanvas = {
      nodes: [{ id: 'n', type: 'text', text: 'Storm', ...at(0, 0) }, card(vault, 'A', 300, 0)],
      edges: [],
    }
    await writeWhiteboard(w, e, c)
    e = await w.rename(e.id, 'Act one')
    expect(whiteboardFile(e)).toBe('World/Whiteboards/Act one.canvas')
    expect(await fs.exists('World/Whiteboards/Plot.canvas')).toBe(false)
    expect((await readWhiteboard(w, e)).nodes.map((n) => n.id)).toEqual(['n', expect.any(String)])

    await w.createShelf('Whiteboards', 'Drafts')
    e = await w.move(e.id, 'Drafts')
    expect(whiteboardFile(e)).toBe('World/Whiteboards/Drafts/Act one.canvas')
    expect((await readWhiteboard(w, e)).nodes).toHaveLength(2)

    const copy = await w.duplicate(e.id, 'Act one again')
    expect(whiteboardFile(copy)).not.toBe(whiteboardFile(e))
    expect((await readWhiteboard(w, copy)).nodes).toHaveLength(2)

    await w.trash(e.id)
    expect(await fs.exists('World/Whiteboards/Drafts/Act one.canvas')).toBe(false)
    expect(await fs.exists('.trash/World/Whiteboards/Drafts/Act one.canvas')).toBe(true)
    const back = await w.untrash('.trash/World/Whiteboards/Drafts/Act one.md', e.path)
    expect((await readWhiteboard(w, back!)).nodes).toHaveLength(2)

    await w.erase([copy.id])
    expect(await fs.exists(whiteboardFile(copy))).toBe(false)
  })

  it('take over the canvas the Board used to keep', async () => {
    const { fs, vault } = await book()
    const a = card(vault, 'A', 0, 0)
    const c: JsonCanvas = {
      nodes: [a, { id: 't', type: 'text', text: 'Why?', ...at(300, 0) }],
      edges: [{ id: 'e', fromNode: 't', toNode: a.id }],
    }
    await writeCanvas(fs, c)
    const w = await World.open(fs, 'World')
    const e = await adoptBoardCanvas(fs, w, 'Board')
    expect(e?.kind).toBe('whiteboard')
    expect(e?.name).toBe('Board')
    expect(await fs.exists(BOARD_CANVAS)).toBe(false)
    expect(await fs.exists(`.trash/${BOARD_CANVAS}`)).toBe(true)
    const moved = await readWhiteboard(w, e!)
    expect(moved.nodes.map((n) => n.id)).toEqual(c.nodes.map((n) => n.id))
    expect(moved.edges).toHaveLength(1)
    // Once only.
    expect(await adoptBoardCanvas(fs, w, 'Board')).toBeNull()
    expect(w.list('whiteboard')).toHaveLength(1)
  })

  it('leave an empty Board canvas in the trash without making a whiteboard', async () => {
    const { fs } = await book()
    await writeCanvas(fs, { nodes: [], edges: [] })
    const w = await World.open(fs, 'World')
    expect(await adoptBoardCanvas(fs, w, 'Board')).toBeNull()
    expect(await fs.exists(BOARD_CANVAS)).toBe(false)
    expect(w.list('whiteboard')).toHaveLength(0)
  })
})

describe('a whiteboard in the history', () => {
  it('records a stretch of arranging as one change, and undoes it card by card', async () => {
    const { fs, vault } = await book()
    const w = await World.open(fs, 'World')
    vault.history.enabled = true
    let t = Date.parse('2026-11-01T10:00:00Z')
    vault.history.clock = () => new Date(t)
    w.history = vault.history
    const e = await w.create('whiteboard', 'Plot')
    const first = (await vault.history.list()).length
    const storm = { id: 'n', type: 'text' as const, text: 'Storm', ...at(0, 0) }
    const calm = { id: 'm', type: 'text' as const, text: 'Calm', ...at(0, 300) }
    await writeWhiteboard(w, e, { nodes: [storm], edges: [] })
    t += 60_000
    await writeWhiteboard(w, e, { nodes: [{ ...storm, x: 500 }], edges: [] })
    const list = await vault.history.list()
    expect(list).toHaveLength(first + 1)
    const op = list[0]!.ops[0]!
    expect(op).toMatchObject({ kind: 'whiteboard', node: e.id, title: 'Plot', cards: 1 })

    // A card added since stays when the change is undone.
    t += 10 * 60_000
    await writeWhiteboard(w, e, { nodes: [{ ...storm, x: 500 }, calm], edges: [] })
    await undoHistory(vault, list[0]!.id, { world: w })
    expect((await readWhiteboard(w, e)).nodes.map((n) => n.id)).toEqual(['m'])
  })
})
