import {
  bookStructureOf,
  buildStoryData,
  claimStatus,
  computeView,
  listAlternatives,
  listInbox,
  MemoryFs,
  parseCanvas,
  parseCitations,
  parseView,
  readBookPenName,
  readEditions,
  readHighlightKey,
  scenePass,
  sourceKey,
  structureBeatsOf,
  Vault,
  World,
  type LineData,
} from '@shiro/core'
import { describe, expect, it } from 'vitest'
import { fillSample } from '../src/onboarding/samples'
import { practicalVault } from '../src/onboarding/samples/practical'

async function open() {
  const fs = new MemoryFs()
  const words = await fillSample(practicalVault(), fs)
  const vault = await Vault.open(fs, 'x')
  const world = await World.open(fs, 'Research')
  const scenes = vault.outline().chapters.flatMap((c) => c.children)
  const bodies = new Map<string, string>()
  for (const s of scenes) bodies.set(s.id, (await vault.readScene(s.id)).body)
  return { fs, words, vault, world, scenes, bodies }
}

/** `[[Name]]` and `[[Name|alias]]`; TK markers are not links. */
const wikilinks = (text: string) =>
  [...text.matchAll(/\[\[([^[\]|#]+)(?:\|[^\]]*)?\]\]/g)]
    .map((m) => m[1]!.trim())
    .filter((t) => !/^TK:/.test(t))

describe('the practical guide sample', () => {
  it('opens as a finished non-fiction project, every section parsed', async () => {
    const { words, vault, scenes, bodies } = await open()
    expect(vault.project.title).toBe('Shiro: A Practical Guide')
    expect(vault.project.fiction).toBe(false)
    expect(vault.outline().chapters).toHaveLength(8)
    expect(scenes.length).toBeGreaterThanOrEqual(25)
    for (const s of scenes) {
      expect(s.title.length, s.path).toBeGreaterThan(0)
      expect(s.words, s.path).toBeGreaterThan(100)
      expect(s.meta.type, s.path).toBe('scene')
      expect(['Final', 'Revised'], s.path).toContain(s.meta.status)
      expect(typeof s.meta.synopsis, s.path).toBe('string')
      expect(bodies.get(s.id)!.trim().length, s.path).toBeGreaterThan(0)
    }
    const goals = vault.project.goals as { target: number }
    expect(words).toBeGreaterThanOrEqual(goals.target)
  })

  it('has unique ids across sections, notes and entries', async () => {
    const { vault, world, scenes } = await open()
    const notes = vault.notes.children.map((n) => n.id)
    const entries = world.list(undefined, { pages: true }).map((e) => e.id)
    const ids = [...scenes.map((s) => s.id), ...notes, ...entries]
    expect(new Set(ids).size).toBe(ids.length)
    expect(entries.length).toBeGreaterThan(15)
  })

  it('cites only sources it has, and links only entries it has', async () => {
    const { world, bodies, fs } = await open()
    const keys = new Set(world.list('source').map(sourceKey))
    const cited = new Set<string>()
    for (const [id, body] of bodies) {
      for (const c of parseCitations(body))
        for (const i of c.items) {
          expect(keys, `${id} cites @${i.key}`).toContain(i.key)
          cited.add(i.key)
        }
      for (const name of wikilinks(body))
        expect(world.find(name), `${id}: [[${name}]]`).toBeTruthy()
    }
    // Every source is cited somewhere.
    expect([...keys].sort()).toEqual([...cited].sort())
    const map = await fs.read('Research/Mind maps/What a Finished Book Needs.md')
    for (const name of wikilinks(map)) expect(world.find(name), name).toBeTruthy()
    const claim = world.list('claim')[0]!
    expect(claimStatus(claim)).toBe('verified')
  })

  it('keeps comments on words that are in the text, one of them an open task', async () => {
    const { fs, bodies } = await open()
    const comments = JSON.parse(await fs.read('.shiro/comments.json')) as {
      doc: string
      quote: string
      source: string
      resolved?: boolean
      task?: object
    }[]
    for (const c of comments) {
      expect(c.source).toBe('writer')
      expect(bodies.get(c.doc), c.quote).toContain(c.quote)
    }
    expect(comments.filter((c) => !c.resolved)).toHaveLength(1)
    expect(comments.find((c) => !c.resolved)!.task).toBeTruthy()
  })

  it('carries its structure, passes, fields and chart', async () => {
    const { vault, scenes } = await open()
    const book = await bookStructureOf(vault)
    expect(book?.beats.map((b) => b.name)).toHaveLength(8)
    const carried = scenes.flatMap((s) => structureBeatsOf(s))
    expect(carried.sort()).toEqual(book!.beats.map((b) => b.name).sort())
    for (const s of scenes) {
      expect(scenePass(s, 'clarity').step).toBe('done')
      expect(scenePass(s, 'fact-check').step).toBe('done')
      expect(['Start', 'Everyday', 'Later']).toContain(s.meta.level)
      expect(s.meta.beats).toHaveLength(3)
    }
    expect(Object.keys(readHighlightKey(vault.project.highlights))).toHaveLength(4)
    const view = parseView(JSON.parse(await vault.fs.read('.shiro/views/minutes.json')))!
    const data = buildStoryData({
      books: [{ vault }],
      entries: [],
      types: [],
      fieldKeys: ['level', 'minutes'],
    })
    const chart = computeView(data, view) as LineData
    expect(chart.series[0]!.values.filter((v) => typeof v === 'number')).toHaveLength(scenes.length)
  })

  it('keeps a named version, a parked take, its editions and the rest', async () => {
    const { vault, fs, scenes, world } = await open()
    const snaps = await vault.listSnapshots('PRAC0101')
    expect(snaps.map((s) => s.name)).toEqual(['Longer opening'])
    expect(snaps[0]!.pinned).toBe(true)
    const takes = await listAlternatives(vault, 'PRAC0101')
    expect(takes.map((t) => [t.name, t.inBook])).toEqual([
      ['Full', true],
      ['Short', false],
    ])
    expect((await readEditions(fs, 'book')).map((e) => e.id)).toEqual(['ebook', 'paperback'])
    expect(await listInbox(fs)).toHaveLength(1)
    const ids = new Set(scenes.map((s) => s.id))
    const collections = JSON.parse(await fs.read('.shiro/collections.json')) as {
      ids?: string[]
    }[]
    for (const c of collections) for (const id of c.ids ?? []) expect(ids).toContain(id)
    const stars = JSON.parse(await fs.read('.shiro/bookmarks.json')) as {
      kind: string
      id: string
    }[]
    for (const b of stars)
      expect(b.kind === 'entry' ? !!world.get(b.id) : ids.has(b.id), b.id).toBe(true)
    for (const note of vault.notes.children)
      for (const id of note.meta.links as string[])
        expect(ids.has(id) || !!world.get(id), id).toBe(true)
    const board = parseCanvas(await fs.read('Research/Whiteboards/The Plan.canvas'))
    for (const n of board.nodes)
      if (n.type === 'file') expect(await fs.exists(n.file as string), n.file as string).toBe(true)
    expect(world.style.map((r) => r.word)).toContain('ebook')
    const pub = vault.project.publish as { penName: unknown; aiUse: string; cover?: string }
    expect(readBookPenName(pub.penName)?.name).toBe('Shiro')
    expect(pub.aiUse).toBe('none')
  })

  it('writes nothing of AI or of the writer’s own progress', () => {
    const paths = Object.keys(practicalVault())
    for (const p of paths)
      expect(p).not.toMatch(
        /^\.shiro\/(stats|history|authorship|revisions|settings\.json|memory|conversations|proposals|findings|provenance)/,
      )
  })
})
