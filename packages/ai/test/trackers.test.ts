import { describe, expect, it } from 'vitest'
import {
  buildStoryData,
  declarationsOf,
  factTypes,
  MemoryFs,
  parseCheck,
  runChecks,
  Vault,
  World,
  type Reading,
  type StoryEntry,
} from '@shiro/core'
import { parseAction, trackerTemplates } from '../src'

const scene = (id: string, meta: string, body: string) =>
  `---\nid: ${id}\ntype: scene\n${meta}---\n\n${body}\n`

const FERRY = 'Mara stared at the water. “Oren forged the letter,” she told Joss. “I know it.”'
const ARCHIVE = 'In the archive Joss showed her the ledger, and Mara saw that Oren had forged it.'

async function book() {
  const v = await Vault.open(
    new MemoryFs({
      '.shiro/project.json': JSON.stringify({
        id: 'B1',
        title: 'B1',
        type: 'novel',
        language: 'en',
      }),
      'Manuscript/01 One/01 Ferry.md': scene('S1', 'cast: ["[[Mara Vey]]"]\n', FERRY),
      'Manuscript/01 One/02 Archive.md': scene('S2', 'cast: ["[[Mara Vey]]"]\n', ARCHIVE),
      'Manuscript/02 Two/03 Fight.md': scene(
        'S3',
        'cast: ["[[Mara Vey]]"]\nkeywords: [Fight]\n',
        'Mara fought the guard on the stairs.',
      ),
      'Manuscript/02 Two/04 Rest.md': scene(
        'S4',
        'cast: ["[[Mara Vey]]"]\n',
        'Her arm had healed by the spring.',
      ),
      'Manuscript/02 Two/05 Fight again.md': scene(
        'S5',
        'cast: ["[[Mara Vey]]"]\nkeywords: [Fight]\n',
        'Mara fought again.',
      ),
    }),
  )
  const w = await World.open(new MemoryFs(), 'World')
  const mara = await w.create('character', 'Mara Vey', { aliases: ['Mara'] })
  const oren = await w.create('character', 'Oren', {})
  const letter = await w.create('secret', 'The forged letter', {
    statement: 'Oren forged the letter.',
    truth: 'true',
    about: ['[[Oren]]'],
  })
  return { v, w, mara: mara.id, oren: oren.id, letter: letter.id }
}

const entries = (w: World): StoryEntry[] =>
  w.list().map((e) => ({ id: e.id, name: e.name, kind: e.kind, aliases: e.aliases, data: e.data }))

let n = 0
const reading = (r: Partial<Reading> & Pick<Reading, 'subject' | 'key'>): Reading => ({
  id: `r${n++}`,
  by: 'knowledge',
  state: 'found',
  ...r,
})

describe('trackers (docs/analysis 12)', () => {
  it('a Wounds tracker made from its template flags a fight with a broken arm until it heals', async () => {
    const b = await book()
    const tpl = trackerTemplates().find((x) => x.id === 'wounds')!
    const decl = declarationsOf({ 'wounds.md': tpl.text })
    expect(decl.types.map((t) => t.id)).toEqual(['wounds'])
    const types = factTypes(decl.types).types
    const readings = new Map<string, Reading[]>([
      [
        'S2',
        [
          reading({
            by: 'wounds',
            subject: `entry:${b.mara}`,
            key: 'wounds',
            value: 'broken arm',
            quote: 'Mara saw that Oren had forged it.',
          }),
        ],
      ],
      [
        'S4',
        [
          reading({
            by: 'wounds',
            subject: `entry:${b.mara}`,
            key: 'wounds',
            value: 'broken arm',
            until: 'S4',
            quote: 'Her arm had healed by the spring.',
          }),
        ],
      ],
    ])
    const d = buildStoryData({ books: [{ vault: b.v, readings }], entries: entries(b.w), types })
    const raw = decl.checks[0]!
    const check = parseCheck(raw.raw, { from: raw.from, idPrefix: raw.prefix!, d })!
    const found = runChecks(d, [check])
    expect(found.map((f) => [f.passages[0]!.scene, f.message])).toEqual([
      ['S3', 'Mara Vey fights with a broken arm that has not healed.'],
    ])
  })

  it('lists every template, each a tracker that reads as an analyzer with no menu entry', () => {
    const list = trackerTemplates()
    expect(list.map((x) => x.id)).toEqual([
      'knowledge',
      'wounds',
      'possessions',
      'allegiances',
      'appearance',
      'relationships',
      'resources',
      'clues',
      'blank',
    ])
    for (const x of list) {
      const r = parseAction(x.text, { plugin: 'project' })
      if (x.id === 'blank') {
        // A tracker without a prompt only declares: the writer records its facts by hand.
        expect(r.ok).toBe(false)
        continue
      }
      expect(r.problems.filter((p) => p.level === 'error')).toEqual([])
      expect(r.ok && r.action.tracker && r.action.surfaces).toEqual([])
      expect(declarationsOf({ [`${x.id}.md`]: x.text }).types.length).toBeGreaterThan(0)
    }
  })
})
