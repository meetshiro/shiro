import {
  bookStructureOf,
  findMarkers,
  listAlternatives,
  MemoryFs,
  parseStoryTime,
  structureBeatsOf,
  Vault,
  World,
} from '@shiro/core'
import { describe, expect, it } from 'vitest'
import { fillSample } from '../src/onboarding/samples'
import { heronVault } from '../src/onboarding/samples/heron'

async function open() {
  const fs = new MemoryFs()
  const words = await fillSample(heronVault(), fs)
  const vault = await Vault.open(fs)
  const world = await World.open(fs, 'World')
  return { fs, vault, world, words }
}

const links = (v: unknown): string[] =>
  (Array.isArray(v) ? v : [v])
    .filter((x): x is string => typeof x === 'string')
    .flatMap((s) => [...s.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]!))

describe('The Light at Heron Point', () => {
  it('is a finished novel of twelve scenes in four chapters', async () => {
    const { vault, words } = await open()
    const scenes = vault.scenes()
    expect(scenes).toHaveLength(12)
    expect(vault.manuscript.children).toHaveLength(4)
    expect(scenes.every((s) => s.meta.status === 'Final')).toBe(true)
    expect(words).toBeGreaterThan(7000)
  })

  it('puts a beat of its structure on every card, and three scene beats in each', async () => {
    const { vault } = await open()
    const structure = await bookStructureOf(vault)
    expect(structure?.name).toBe('Three act')
    const beats = new Set(structure!.beats.map((b) => b.name))
    for (const s of vault.scenes()) {
      expect(
        structureBeatsOf(s).every((b) => beats.has(b)),
        s.title,
      ).toBe(true)
      expect(s.meta.beats, s.title).toHaveLength(3)
    }
  })

  it('gives every scene a story time the Timeline can read', async () => {
    const { vault } = await open()
    for (const s of vault.scenes())
      expect(parseStoryTime(String(s.meta.story_time)), s.title).not.toBeNull()
  })

  it('links every name in the scene details and relations to a World entry', async () => {
    const { vault, world } = await open()
    const names = new Set(
      world.list().flatMap((e) => [e.name, ...((e.data.aliases as string[] | undefined) ?? [])]),
    )
    const wanted = vault
      .scenes()
      .flatMap((s) => [s.meta.pov, s.meta.cast, s.meta.mentioned, s.meta.location].flatMap(links))
    for (const e of world.list()) {
      const rel = (e.data.relations as { to: string }[] | undefined) ?? []
      wanted.push(...rel.flatMap((r) => links(r.to)))
    }
    for (const n of wanted) expect(names.has(n), n).toBe(true)
  })

  it('quotes its comments word for word', async () => {
    const { fs, vault } = await open()
    const comments = JSON.parse(await fs.read('.shiro/comments.json')) as {
      doc: string
      quote: string
    }[]
    for (const c of comments) {
      const scene = vault.scenes().find((s) => s.id === c.doc)!
      expect(await fs.read(scene.path), c.quote).toContain(c.quote)
    }
  })

  it('keeps a snapshot of the first scene and a parked take of the last', async () => {
    const { vault } = await open()
    const snaps = await vault.listSnapshots('HERON0101')
    expect(snaps.map((s) => s.name)).toContain('First draft')
    const takes = await listAlternatives(vault, 'HERON0403')
    expect(takes.map((t) => t.name).sort()).toEqual(["Marguerite's evening", "Odile's evening"])
  })

  it('carries nothing of AI and no writing days', async () => {
    const files = Object.keys(heronVault())
    const banned =
      /^\.shiro\/(stats|history|authorship|revisions|settings\.json|memory\.md|conversations|drafts|private|proposals|findings|provenance|analysis|continuity)/
    expect(files.filter((f) => banned.test(f))).toEqual([])
  })
})

describe('the samples for writers without AI', () => {
  it('leave no marker in the text of either finished book', async () => {
    const { practicalVault } = await import('../src/onboarding/samples/practical')
    for (const files of [heronVault(), practicalVault()]) {
      const fs = new MemoryFs()
      await fillSample(files, fs)
      const vault = await Vault.open(fs)
      for (const s of vault.scenes()) expect(findMarkers(vault.bodyOf(s.id)), s.title).toEqual([])
    }
  })
})
