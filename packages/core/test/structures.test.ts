import { readdir, readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import {
  addSceneAtBeat,
  beatTextOf,
  BUILTIN_STRUCTURE_FILES,
  bookStructureOf,
  builtinStructures,
  MemoryFs,
  mergeStructures,
  parseStructure,
  pluginStructures,
  projectStructures,
  restoreStructure,
  sceneSlots,
  sceneStructureId,
  setBookStructure,
  setDefaultSceneStructure,
  setSlot,
  slotsFilled,
  structureBeatsOf,
  structureLayout,
  bookProgress,
  tagBeat,
  tagScenes,
  Vault,
  type BookStructure,
  type SceneStructure,
} from '../src'

const words = (n: number) => Array.from({ length: n }, () => 'word').join(' ')
const scene = (id: string, n: number, extra = '') =>
  `---\nid: ${id}\ntype: scene\n${extra}---\n\n${words(n)}\n`

/** Ten scenes of 1,000 words in two chapters: 10,000 words written. */
async function book(project: Record<string, unknown> = {}) {
  const files: Record<string, string> = {
    '.shiro/project.json': JSON.stringify({
      id: 'P',
      title: 'Low Water',
      type: 'novel',
      language: 'en',
      schema: 1,
      ...project,
    }),
  }
  for (let i = 0; i < 10; i++)
    files[`Manuscript/0${i < 5 ? 1 : 2} Part/0${i % 5} S${i}.md`] = scene(`S${i}`, 1000)
  return Vault.open(new MemoryFs(files))
}

const builtin = (id: string, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') =>
  builtinStructures(lang).find((s) => s.id === id)!

describe('structure files', () => {
  it('bundles every file in packages/core/structures', async () => {
    const root = new URL('../structures/', import.meta.url)
    const files: Record<string, string> = {}
    for (const f of await readdir(root))
      if (f.endsWith('.md')) files[f] = await readFile(new URL(f, root), 'utf8')
    expect(BUILTIN_STRUCTURE_FILES).toEqual(files)
  })

  it('reads every built-in structure without a problem, in every language', () => {
    for (const [file, text] of Object.entries(BUILTIN_STRUCTURE_FILES)) {
      const lang = /\.(fr|de|es|hi|ja)\.md$/.exec(file)?.[1] ?? 'en'
      const id = file.replace(/(\.(fr|de|es|hi|ja))?\.md$/, '')
      const r = parseStructure(text, id, lang as 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja')
      expect(r.problems, file).toEqual([])
      expect(r.structure, file).not.toBeNull()
    }
    const en = builtinStructures('en')
    for (const other of ['fr', 'de', 'es', 'hi', 'ja'] as const) {
      const fr = builtinStructures(other)
      expect(en.map((s) => s.id)).toEqual(fr.map((s) => s.id))
      for (const s of en) {
        const f = fr.find((x) => x.id === s.id)!
        if (s.kind === 'book' && f.kind === 'book') {
          expect(
            f.beats.map((b) => b.at),
            s.id,
          ).toEqual(s.beats.map((b) => b.at))
          expect(
            f.parts.map((p) => p.to),
            s.id,
          ).toEqual(s.parts.map((p) => p.to))
        }
        if (s.kind === 'scene' && f.kind === 'scene') expect(f.slots.length).toBe(s.slots.length)
      }
    }
    expect(en.filter((s) => s.kind === 'book')).toHaveLength(19)
    expect(en.filter((s) => s.kind === 'scene')).toHaveLength(3)
  })

  it('reads the true story arc, for narrative non-fiction, in English and French', () => {
    for (const lang of ['en', 'fr'] as const) {
      const file = lang === 'fr' ? 'true-story.fr.md' : 'true-story.md'
      const r = parseStructure(BUILTIN_STRUCTURE_FILES[file]!, 'true-story', lang)
      expect(r.problems, file).toEqual([])
      const s = r.structure as BookStructure
      expect(s.for).toEqual(['non-fiction'])
      expect(s.beats).toHaveLength(12)
      const at = s.beats.map((b) => b.at)
      expect(at).toEqual([...at].sort((a, b) => a - b))
      expect(new Set(at).size).toBe(at.length)
      expect(s.parts.map((p) => p.to)).toEqual([25, 80, 100])
    }
    const en = builtin('true-story') as BookStructure
    expect([en.name, en.by]).toEqual(['True story arc', 'the arc of long-form reporting'])
    expect(en.beats[0]).toMatchObject({ name: 'Opening scene', at: 0 })
    expect(en.beats.at(-1)).toMatchObject({ name: 'What it means', at: 98 })
    const fr = builtin('true-story', 'fr') as BookStructure
    expect([fr.name, fr.by]).toEqual(['Arc du récit vrai', 'l’arc du grand reportage'])
    expect(fr.parts.map((p) => p.name)).toEqual(['La question', 'Les faits', 'La réponse'])
  })

  it('reads beats, plotlines and parts', () => {
    const s = builtin('save-the-cat') as BookStructure
    expect(s.name).toBe('15-beat sheet')
    expect(s.by).toBe('after Blake Snyder’s Save the Cat')
    expect(s.parts.map((p) => [p.name, p.to])).toEqual([
      ['Thesis', 20],
      ['Antithesis', 80],
      ['Synthesis', 100],
    ])
    expect(s.beats.find((b) => b.name === 'B story')).toMatchObject({ at: 22, plotline: 'B story' })
    expect(s.beats.find((b) => b.name === 'Catalyst')!.text).toBe(
      'Something arrives that the old life cannot absorb.',
    )
    expect((builtin('heros-journey') as BookStructure).art).toBe('circle')
    expect(
      (builtin('goal-conflict-outcome', 'fr') as SceneStructure).slots.map((x) => x.name),
    ).toEqual(['But', 'Conflit', 'Issue'])
  })

  it('lists the problems of a file it can still read', () => {
    const r = parseStructure(
      '---\nstructure: book\nparts:\n  - { name: One, to: 60 }\n  - { name: Two, to: 40 }\n---\n\n## Late · 50%\n\n## Early · 10% · Ghost\n\n## Loose\n',
      'Bad_id',
    )
    expect(r.structure?.kind).toBe('book')
    expect(r.problems).toEqual([
      '"Bad_id" is not a file name of lowercase words and hyphens',
      'Front matter has no `name`',
      '"Early" comes before the beat above it',
      '"Early" names the plotline "Ghost", which `plotlines` lacks',
      '"Loose" has no share of the book (write it as "## Loose · 10%")',
      'Part "Two" ends before the part above it',
      'The last part should end at 100',
    ])
    expect(parseStructure('# Not a structure', 'x').structure).toBeNull()
    expect(parseStructure('---\nstructure: book\nname: Empty\n---\n', 'x').structure).toBeNull()
  })

  it('merges the project, plugins and built-ins, the project first', async () => {
    const v = await book()
    await v.fs.mkdir('.shiro/structures')
    await v.fs.write(
      '.shiro/structures/save-the-cat.md',
      '---\nstructure: book\nname: My cat\n---\n\n## Start · 0%\n',
    )
    const plugin = pluginStructures(
      {
        'structures/noir-in-five-reels.md':
          '---\nstructure: book\nname: Noir\n---\n\n## The job · 0%\n',
        'structures/save-the-cat.md': '---\nstructure: book\nname: Plugin cat\n---\n\n## X · 0%\n',
      },
      { id: 'noir', name: 'Noir' },
      'en',
    )
    const all = mergeStructures(
      await projectStructures(v.fs, 'en'),
      plugin,
      builtinStructures('en'),
    )
    expect(all.find((s) => s.id === 'save-the-cat')).toMatchObject({
      name: 'My cat',
      where: 'project',
    })
    expect(all.find((s) => s.id === 'noir-in-five-reels')).toMatchObject({
      where: 'plugin',
      plugin: { id: 'noir' },
    })
    expect(all.filter((s) => s.id === 'save-the-cat')).toHaveLength(1)
  })
})

describe("a book's structures", () => {
  it('gives a book a structure: a copy, the field and its plotlines', async () => {
    const v = await book()
    const cat = builtin('save-the-cat') as BookStructure
    await setBookStructure(v, cat)
    expect(v.project.structure).toBe('save-the-cat')
    expect(await v.fs.read('.shiro/structures/save-the-cat.md')).toBe(cat.text)
    expect(v.project.plotlines?.map((p) => p.name)).toEqual(['Main plot', 'A story', 'B story'])
    expect((await bookStructureOf(v))?.name).toBe('15-beat sheet')
  })

  it('clears the beat tags when the structure changes, and Undo puts everything back', async () => {
    const v = await book()
    await setBookStructure(v, builtin('save-the-cat') as BookStructure)
    await tagBeat(v, 'Catalyst', 'S1')
    await tagBeat(v, 'Midpoint', 'S5')
    const undo = await setBookStructure(v, builtin('three-act') as BookStructure)
    expect(v.project.structure).toBe('three-act')
    expect(v.scenes().flatMap(structureBeatsOf)).toEqual([])

    await restoreStructure(v, undo)
    expect(v.project.structure).toBe('save-the-cat')
    expect(structureBeatsOf(v.node('S1')!)).toEqual(['Catalyst'])
    expect(structureBeatsOf(v.node('S5')!)).toEqual(['Midpoint'])
    expect(await v.fs.exists('.shiro/structures/three-act.md')).toBe(false)

    await setBookStructure(v, null)
    expect(v.project.structure).toBeUndefined()
    expect(structureBeatsOf(v.node('S1')!)).toEqual([])
  })

  it('puts a structure file the writer edited since in the trash on Undo', async () => {
    const v = await book()
    const undo = await setBookStructure(v, builtin('three-act') as BookStructure)
    await v.fs.write('.shiro/structures/three-act.md', 'My own acts.')
    await restoreStructure(v, undo)
    expect(await v.fs.exists('.shiro/structures/three-act.md')).toBe(false)
    expect(await v.fs.read('.trash/.shiro/structures/three-act.md')).toBe('My own acts.')
  })

  it('keeps each beat on one scene, and lets a scene carry several', async () => {
    const v = await book()
    await tagBeat(v, 'Opening image', 'S0')
    await tagBeat(v, 'Set-up', 'S0')
    expect(v.node('S0')!.meta.structure_beat).toEqual(['Opening image', 'Set-up'])
    await tagBeat(v, 'Set-up', 'S2')
    expect(v.node('S0')!.meta.structure_beat).toBe('Opening image')
    expect(v.node('S2')!.meta.structure_beat).toBe('Set-up')
    await tagBeat(v, 'Set-up', null)
    expect(v.node('S2')!.meta.structure_beat).toBeUndefined()
  })

  it('tags the scenes from a check, replacing the old tags', async () => {
    const v = await book()
    await tagBeat(v, 'Catalyst', 'S3')
    const undo = await tagScenes(v, [
      { beat: 'Catalyst', scene: 'S1' },
      { beat: 'Catalyst', scene: 'S4' },
      { beat: 'Midpoint', scene: 'S5' },
      { beat: 'Finale', scene: 'nowhere' },
    ])
    expect(v.scenes().map((s) => structureBeatsOf(s).join())).toEqual([
      '',
      'Catalyst',
      '',
      '',
      '',
      'Midpoint',
      '',
      '',
      '',
      '',
    ])
    await restoreStructure(v, undo)
    expect(structureBeatsOf(v.node('S3')!)).toEqual(['Catalyst'])
    expect(structureBeatsOf(v.node('S1')!)).toEqual([])
  })

  it('names the scene structure a scene uses, and fills its slots', async () => {
    const v = await book()
    const gco = builtin('goal-conflict-outcome') as SceneStructure
    await setDefaultSceneStructure(v, gco)
    expect(sceneStructureId(v, v.node('S0'))).toBe('goal-conflict-outcome')
    await v.updateMeta('S1', { scene_structure: 'scene-and-sequel' })
    expect(sceneStructureId(v, v.node('S1'))).toBe('scene-and-sequel')

    await setSlot(v, 'S0', 1, 'The commune has set a date')
    expect(v.node('S0')!.meta.beats).toEqual(['', 'The commune has set a date'])
    expect(sceneSlots(v.node('S0')!, gco)).toEqual([
      { name: 'Goal', text: gco.slots[0]!.text, value: '' },
      { name: 'Conflict', text: 'What stands in the way.', value: 'The commune has set a date' },
      { name: 'Outcome', text: 'Yes, no, or yes-but.', value: '' },
    ])
    expect(slotsFilled(v.node('S0')!, gco)).toBe(1)
    await setSlot(v, 'S0', 1, '')
    expect(v.node('S0')!.meta.beats).toBeUndefined()

    await v.updateMeta('S2', { beats: ['One', 'Two', 'Three', 'Four'] })
    expect(sceneSlots(v.node('S2')!, gco).map((s) => s.name)).toEqual([
      'Goal',
      'Conflict',
      'Outcome',
      null,
    ])
  })
})

describe('the book laid out by its structure', () => {
  const tiny: BookStructure = parseStructure(
    '---\nstructure: book\nname: Tiny\nparts:\n  - { name: Start, to: 50 }\n  - { name: End, to: 100 }\n---\n\n## Open · 0%\n\n## Turn · 20%\n\n## Middle · 50%\n\n## Late · 70%\n\n## Close · 95%\n',
    'tiny',
  ).structure as BookStructure

  it('places tagged beats where their scene starts, and empty beats where their aim falls', async () => {
    const v = await book({ goals: { target: 20000 } })
    await tagBeat(v, 'Open', 'S0')
    await tagBeat(v, 'Middle', 'S6')
    const l = structureLayout(v, tiny)
    expect(l).toMatchObject({ base: 20000, written: 10000, target: 20000 })
    expect(l.beats.map((b) => [b.beat.name, b.scene, b.lands, b.index, b.future])).toEqual([
      ['Open', 'S0', 0, 0, false],
      // 20% of 20,000 is word 4,000: before S4.
      ['Turn', null, null, 4, false],
      ['Middle', 'S6', 30, 6, false],
      ['Late', null, null, 10, true],
      ['Close', null, null, 10, true],
    ])
    expect(
      l.parts.map((p) => [p.part.name, p.items.map((x) => ('beat' in x ? `#${x.beat}` : x.scene))]),
    ).toEqual([
      ['Start', ['#Open', 'S0', 'S1', 'S2', 'S3', '#Turn', 'S4', 'S5']],
      ['End', ['#Middle', 'S6', 'S7', 'S8', 'S9', '#Late', '#Close']],
    ])
    expect(l.parts.map((p) => [Math.round(p.share), p.aim])).toEqual([
      [60, 50],
      [40, 50],
    ])
  })

  it('keeps an empty beat between the tagged beats around it', async () => {
    const v = await book({ goals: { target: 20000 } })
    // Turn's aim (word 4,000) is past Middle's scene, so it waits just before Middle.
    await tagBeat(v, 'Middle', 'S2')
    const l = structureLayout(v, tiny)
    expect(l.beats.find((b) => b.beat.name === 'Turn')!.index).toBe(2)
  })

  it('says where the book is heading', async () => {
    const v = await book({ goals: { target: 20000 } })
    await tagBeat(v, 'Turn', 'S2')
    await tagBeat(v, 'Middle', 'S7')
    // Turn lands at 10% (aim 20), Middle at 35% (aim 50): about 60% of their aims.
    const l = structureLayout(v, tiny)
    expect(l.ratio).toBeCloseTo((10 / 20 + 35 / 50) / 2)
    expect(l.projected).toBe(12000)
  })

  it('measures against the words written when there is no target', async () => {
    const v = await book()
    await tagBeat(v, 'Middle', 'S5')
    const l = structureLayout(v, tiny)
    expect(l.base).toBe(10000)
    expect(l.projected).toBeNull()
    expect(l.beats.find((b) => b.beat.name === 'Middle')!.lands).toBe(50)
    // Tags passed in stand for the scenes' own: S5's tag is not read.
    const check = structureLayout(v, tiny, { S2: ['Turn'] })
    expect(check.beats.find((b) => b.beat.name === 'Middle')!.scene).toBeNull()
    expect(check.beats.find((b) => b.beat.name === 'Turn')!.scene).toBe('S2')
  })

  it('adds a scene at an empty beat, in the chapter of the scene before it', async () => {
    const v = await book({ goals: { target: 20000 } })
    const n = await addSceneAtBeat(v, tiny, 'Turn')
    expect(n.title).toBe('Turn')
    expect(n.meta.structure_beat).toBe('Turn')
    // Its description stays the writer's: the beat's text is the prompt it shows.
    expect(n.meta.synopsis).toBeFalsy()
    expect(beatTextOf(n, tiny)).toBe(tiny.beats.find((b) => b.name === 'Turn')!.text)
    expect(
      v
        .scenes()
        .map((s) => s.id)
        .indexOf(n.id),
    ).toBe(4)
    expect(v.parentOf(n.id)!.title).toBe('Part')

    const late = await addSceneAtBeat(v, tiny, 'Late')
    expect(v.scenes().at(-1)!.id).toBe(late.id)
  })
})

describe('the Board filter', () => {
  it('keeps the scenes that carry a beat', async () => {
    const { matchesFilter } = await import('../src')
    const v = await book()
    await tagBeat(v, 'Catalyst', 'S1')
    expect(
      v
        .scenes()
        .filter((s) => matchesFilter(s, { beat: ['Catalyst'] }))
        .map((s) => s.id),
    ).toEqual(['S1'])
  })
})

describe('book progress', () => {
  const tiny: BookStructure = parseStructure(
    '---\nstructure: book\nname: Tiny\nparts:\n  - { name: Start, to: 50 }\n  - { name: End, to: 100 }\n---\n\n## Open · 0%\n\n## Middle · 50%\n',
    'tiny',
  ).structure as BookStructure

  it('measures each part against its share of the target, and shares it among its scenes', async () => {
    const v = await book({ goals: { target: 20000 } })
    await tagBeat(v, 'Open', 'S0')
    await tagBeat(v, 'Middle', 'S6')
    await v.updateMeta('S7', { target: 3000 })
    const p = bookProgress(v, tiny)
    expect(p).toMatchObject({ words: 10000, target: 20000 })
    expect(p.parts.map((x) => [x.name, x.words, x.aim, x.scenes, x.empty, x.done])).toEqual([
      ['Start', 6000, 10000, 6, 0, 0.6],
      ['End', 4000, 10000, 4, 0, 0.4],
    ])
    // Start's 10,000 words over six scenes; End's over three, once S7 keeps its own 3,000.
    expect(p.aims.S0).toBe(1667)
    expect(p.aims.S7).toBe(3000)
    expect(p.aims.S8).toBe(2333)
    // A share says where it comes from; a scene's own target is no share.
    expect(p.shares.S0).toEqual({ part: 'Start', words: 10000, scenes: 6 })
    expect(p.shares.S8).toEqual({ part: 'End', words: 7000, scenes: 3 })
    expect(p.shares.S7).toBeUndefined()
  })

  it('counts scenes started when there is no target', async () => {
    const v = await book()
    await tagBeat(v, 'Middle', 'S6')
    await v.updateMeta('S9', { target: 1500 })
    const p = bookProgress(v, tiny)
    expect(p.parts.map((x) => [x.aim, x.done])).toEqual([
      [null, 1],
      [null, 1],
    ])
    expect(p.aims).toEqual({ S9: 1500 })
  })

  it('makes up no aims without a structure', async () => {
    const v = await book({ goals: { target: 30000 } })
    await v.updateMeta('S3', { target: 1200 })
    const p = bookProgress(v, null)
    expect(p.parts).toEqual([])
    expect(p.aims).toEqual({ S3: 1200 })
  })
})
