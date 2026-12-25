import { describe, expect, it } from 'vitest'
import {
  localDay,
  copyParts,
  countWords,
  duplicateVault,
  MemoryFs,
  parseFile,
  serializeFile,
  spellingOf,
  splitName,
  Vault,
} from '../src'

const scene = (id: string, body: string, extra = '') =>
  `---\nid: ${id}\ntype: scene\n${extra}---\n\n${body}\n`

function sample() {
  return new MemoryFs({
    'Manuscript/01 Arrival/01 The Harbour.md': scene(
      'A1',
      'Mara reached the harbour as the storm broke.',
      'pov: "[[Mara]]"\ncustom_field: keep me # a comment\n',
    ),
    'Manuscript/01 Arrival/02 The Storm.md': scene('A2', 'Rain came in sideways.'),
    'Manuscript/02 Departure/01 Low Tide.md': scene('B1', ''),
    'Notes/Ideas.md': 'A note from another editor, no front matter.',
  })
}

describe('front matter', () => {
  it('keeps unknown keys, their order and comments when saving', () => {
    const text = '---\nid: X\nzeta: 1 # first\nstatus: To do\n---\n\nBody\n'
    const p = parseFile(text)
    expect(p.data).toEqual({ id: 'X', zeta: 1, status: 'To do' })
    const out = serializeFile({ ...p.data, status: 'Revised' }, p.body, p.yaml)
    expect(out).toBe('---\nid: X\nzeta: 1 # first\nstatus: Revised\n---\n\nBody\n')
  })

  it('treats files without front matter as all body', () => {
    expect(parseFile('Hello\n')).toMatchObject({ data: {}, body: 'Hello\n' })
  })
})

describe('names', () => {
  it('splits numeric prefixes from titles', () => {
    expect(splitName('01 The Harbour.md')).toEqual({ order: 1, title: 'The Harbour', ext: '.md' })
    expect(splitName('Part 1 - Arrival')).toEqual({
      order: null,
      title: 'Part 1 - Arrival',
      ext: '',
    })
  })
})

describe('word counts', () => {
  it('counts words the way writers do', () => {
    expect(countWords("L'eau du port, well-known, 1923.")).toBe(5)
    expect(countWords('Two words %%private note%% {>>comment<<}')).toBe(2)
  })
})

describe('vault', () => {
  it('opens any folder, creating only .shiro/', async () => {
    const fs = sample()
    const before = new Map(fs.files)
    const v = await Vault.open(fs, 'My Novel')
    expect(v.project.title).toBe('My Novel')
    const changed = [...fs.files.keys()].filter(
      (k) => before.get(k)?.text !== fs.files.get(k)?.text,
    )
    expect(changed).toEqual(['.shiro/project.json'])
  })

  it('builds the binder in prefix order with titles and word counts', async () => {
    const v = await Vault.open(sample())
    expect(v.manuscript.children.map((c) => c.title)).toEqual(['Arrival', 'Departure'])
    expect(v.scenes().map((s) => s.title)).toEqual(['The Harbour', 'The Storm', 'Low Tide'])
    expect(v.words).toBe(12)
    expect(v.notes.children[0]).toMatchObject({ title: 'Ideas', kind: 'note' })
  })

  it('saves text, preserving custom fields, and updates counts', async () => {
    const fs = sample()
    const v = await Vault.open(fs)
    await v.saveScene('A1', 'Mara ran.')
    const text = fs.files.get('Manuscript/01 Arrival/01 The Harbour.md')!.text
    expect(text).toContain('custom_field: keep me # a comment')
    expect(text).toContain('pov: "[[Mara]]"')
    expect(text.endsWith('Mara ran.\n')).toBe(true)
    expect(v.words).toBe(6)
  })

  it('gives files from outside an id on their first save', async () => {
    const fs = sample()
    const v = await Vault.open(fs)
    const note = v.notes.children[0]!
    expect(note.id.startsWith('path:')).toBe(true)
    const saved = await v.saveScene(note.id, 'Edited.')
    expect(saved.id).toMatch(/^[0-9A-Z]{26}$/)
    expect(parseFile(fs.files.get('Notes/Ideas.md')!.text).data.id).toBe(saved.id)
  })

  it('reorders scenes by rewriting prefixes on disk', async () => {
    const fs = sample()
    const v = await Vault.open(fs)
    await v.move('A2', 'Manuscript/01 Arrival', 0)
    expect([...fs.files.keys()].filter((k) => k.startsWith('Manuscript/01')).sort()).toEqual([
      'Manuscript/01 Arrival/01 The Storm.md',
      'Manuscript/01 Arrival/02 The Harbour.md',
    ])
    const reopened = await Vault.open(fs)
    expect(reopened.scenes().map((s) => s.title)).toEqual(['The Storm', 'The Harbour', 'Low Tide'])
  })

  it('moves a scene to another chapter', async () => {
    const fs = sample()
    const v = await Vault.open(fs)
    await v.move('A1', 'Manuscript/02 Departure', 1)
    const reopened = await Vault.open(fs)
    expect(reopened.manuscript.children.map((c) => c.children.map((s) => s.title))).toEqual([
      ['The Storm'],
      ['Low Tide', 'The Harbour'],
    ])
    expect(reopened.manuscript.children.map((c) => c.path)).toEqual([
      'Manuscript/01 Arrival',
      'Manuscript/02 Departure',
    ])
  })

  it('moves a note into a folder whose number changes with the move', async () => {
    const fs = new MemoryFs({
      '.shiro/project.json': JSON.stringify({
        id: 'P',
        title: 'S',
        type: 'novel',
        language: 'en',
        schema: 1,
        prefixes: true,
      }),
      'Notes/01 Loose.md': '---\nid: L\ntype: note\n---\n\nA thought.\n',
      'Notes/02 Box/01 Kept.md': '---\nid: K\ntype: note\n---\n\nKept.\n',
    })
    const v = await Vault.open(fs)
    // Box becomes 01 once Loose leaves the top: Loose has to go with it.
    await v.move('L', 'Notes/02 Box', 1)
    expect(v.node('L')!.path).toBe('Notes/01 Box/02 Loose.md')
    const reopened = await Vault.open(fs)
    expect(reopened.notes.children.map((c) => [c.title, c.children.map((n) => n.title)])).toEqual([
      ['Box', ['Kept', 'Loose']],
    ])
  })

  it('moves a scene to another chapter with prefixes off', async () => {
    const fs = new MemoryFs({
      '.shiro/project.json': JSON.stringify({
        id: 'P',
        title: 'S',
        type: 'novel',
        language: 'en',
        schema: 1,
        prefixes: false,
      }),
      'Manuscript/One/Salt.md': '---\nid: A\ntype: scene\n---\n\nWhite.\n',
      'Manuscript/Two/Ferry.md': '---\nid: B\ntype: scene\n---\n\nTar.\n',
    })
    const v = await Vault.open(fs)
    await v.move('A', 'Manuscript/Two', 0)
    const reopened = await Vault.open(fs)
    expect(reopened.manuscript.children.map((c) => c.children.map((s) => s.title))).toEqual([
      [],
      ['Salt', 'Ferry'],
    ])
  })

  it('renames the file when a scene is renamed', async () => {
    const fs = sample()
    const v = await Vault.open(fs)
    await v.rename('A2', 'The Squall')
    expect(fs.files.has('Manuscript/01 Arrival/02 The Squall.md')).toBe(true)
    expect(v.node('A2')!.title).toBe('The Squall')
  })

  it('renaming a chapter keeps its scenes reachable', async () => {
    const fs = sample()
    const v = await Vault.open(fs)
    await v.rename('Manuscript/01 Arrival', 'Landfall')
    expect(v.node('A1')!.path).toBe('Manuscript/01 Landfall/01 The Harbour.md')
    expect((await v.readScene('A1')).body).toContain('Mara reached')
  })

  it('creates a vault with the standard folders and a first scene', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, {
      title: 'The Long Shift',
      type: 'non-fiction',
      language: 'fr',
      starter: { chapter: 'Chapitre 1', scene: 'Ouverture' },
    })
    expect([...fs.dirs].sort()).toEqual(
      expect.arrayContaining(['Manuscript', 'Notes', 'Research', 'Templates', 'Inbox', '.shiro']),
    )
    expect(v.scenes().map((s) => s.path)).toEqual(['Manuscript/01 Chapitre 1/01 Ouverture.md'])
  })

  it('takes, lists and restores snapshots', async () => {
    const fs = sample()
    const v = await Vault.open(fs)
    const snap = await v.takeSnapshot('A1', 'First pass', new Date('2026-10-28T10:00:00.000Z'))
    await v.saveScene('A1', 'Changed.')
    const list = await v.listSnapshots('A1')
    expect(list[0]).toMatchObject({ at: '2026-10-28T10:00:00.000Z', name: 'First pass' })
    await v.restoreSnapshot('A1', snap)
    expect((await v.readScene('A1')).body).toBe('Mara reached the harbour as the storm broke.\n')
    expect(await v.listSnapshots('A1')).toHaveLength(2)
  })

  it('keeps every line of a snapshot of unsaved text that starts like front matter', async () => {
    const v = await Vault.open(sample())
    // A letter set between two rules: its first lines read as YAML to anything that looks for it.
    const body = '---\nDear John: I am leaving.\n---\n\nThe rest of the letter.\n'
    const kept = await v.snapshotText('A1', body, 'Before the change')
    expect(await v.readSnapshot(kept)).toBe(body)
    const added = await v.addSnapshot('A1', body, new Date('2026-10-28T10:00:00.000Z'), 'Theirs')
    expect(await v.readSnapshot(added)).toBe(body)
    await v.restoreSnapshot('A1', added)
    expect((await v.readScene('A1')).body).toBe(body)
    // Text that does not look like front matter is written as it is.
    const plain = await v.snapshotText('A1', 'Plain text.\n', 'Plain')
    expect(await v.fs.read(plain.path)).toBe('Plain text.\n')
  })

  it('keeps unsaved text for crash recovery until the next save', async () => {
    const fs = sample()
    const v = await Vault.open(fs)
    await v.writeRecovery('A1', 'Mara reached the harbour as the storm broke. She ran')
    // The app is killed here; on relaunch the text is still there.
    const relaunched = await Vault.open(fs)
    expect(await relaunched.pendingRecoveries()).toEqual(['A1'])
    expect(await relaunched.readRecovery('A1')).toContain('She ran')
    await relaunched.saveScene('A1', 'Mara reached the harbour as the storm broke. She ran.')
    expect(await relaunched.pendingRecoveries()).toEqual([])
  })

  it('moves deleted items to the trash', async () => {
    const fs = sample()
    const v = await Vault.open(fs)
    await v.trash('A2')
    expect(fs.files.has('.trash/Manuscript/01 Arrival/02 The Storm.md')).toBe(true)
    expect(v.scenes().map((s) => s.title)).toEqual(['The Harbour', 'Low Tide'])
  })

  it('opens a 300,000-word, 500-scene vault in well under 2 s', async () => {
    const para =
      'Mara reached the harbour as the storm broke and the lamps swung on their chains. '.repeat(40)
    const seed: Record<string, string> = {}
    for (let c = 0; c < 50; c++)
      for (let s = 0; s < 10; s++)
        seed[
          `Manuscript/${String(c + 1).padStart(2, '0')} Chapter ${c + 1}/${String(s + 1).padStart(2, '0')} Scene ${s + 1}.md`
        ] = scene(`S${c}-${s}`, `${para}\n\n${para}`)
    const fs = new MemoryFs(seed)
    const t0 = performance.now()
    const v = await Vault.open(fs)
    const ms = performance.now() - t0
    expect(v.words).toBeGreaterThanOrEqual(300_000)
    expect(ms).toBeLessThan(2000)
  })
})

describe('daily words', () => {
  it('counts words written today, never below zero', async () => {
    const fs = sample()
    const v = await Vault.open(fs)
    await v.saveScene('A2', 'Rain came in sideways off the grey water.')
    expect(await v.wordsOn()).toEqual({ net: 4, gross: 4, own: 4, ai: 0 })
    await v.saveScene('A2', 'Rain.')
    // Cutting brings the final count down, never the writer's own words.
    expect(await v.wordsOn()).toEqual({ net: 0, gross: 4, own: 4, ai: 0 })
  })

  it('tells the words accepted from Shiro from the writer’s own', async () => {
    const fs = sample()
    const v = await Vault.open(fs)
    await v.saveScene('A2', 'Rain came in sideways off the grey water.')
    await v.recordAiWords(3)
    expect(await v.wordsOn()).toEqual({ net: 4, gross: 4, own: 1, ai: 3 })
  })

  it('keeps the writer’s own words by hour of the day', async () => {
    const fs = sample()
    const v = await Vault.open(fs)
    await v.saveScene('A2', 'Rain came in sideways off the grey water.')
    await v.recordAiWords(3)
    const hours = (await v.dayStats())[localDay()]!.hours!
    expect(hours).toHaveLength(24)
    expect(hours[new Date().getHours()]).toBe(1)
    expect(hours.reduce((a, b) => a + b, 0)).toBe(1)
  })
})

describe('a note Shiro wrote', () => {
  it('is the writer’s once they type in it: its AI mark goes, and a save of Shiro’s keeps it', async () => {
    const v = await Vault.create(new MemoryFs(), { title: 'T', type: 'novel', language: 'en' })
    const n = await v.createScene(v.notes.id, 'The island', undefined, 'Shiro’s words.\n', {
      ai_filled: ['body'],
    })
    await v.saveScene(n.id, 'Shiro’s words, again.\n')
    expect(v.node(n.id)?.meta.ai_filled).toEqual(['body'])
    await v.saveScene(n.id, 'My own words.\n', {}, { typing: true })
    expect(v.node(n.id)?.meta.ai_filled).toBeUndefined()
  })
})

describe('project dictionary', () => {
  it('keeps added words sorted and unique in .shiro/dictionary.txt', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'T', type: 'novel', language: 'en' })
    await v.addToDictionary('Rousse')
    await v.addToDictionary('Laurent')
    await v.addToDictionary('Rousse')
    expect(await v.readDictionary()).toEqual(['Laurent', 'Rousse'])
    expect(await fs.read('.shiro/dictionary.txt')).toBe('Laurent\nRousse\n')
  })

  it('caches the word count for Home after each save', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, {
      title: 'T',
      type: 'novel',
      language: 'en',
      starter: { chapter: 'C', scene: 'S' },
    })
    await v.saveScene(v.scenes()[0]!.id, 'Three little words.')
    expect((await Vault.readSummary(fs))?.words).toBe(3)
  })
})

describe('duplicate', () => {
  it('copies a project under a new id and title, without stats, cache or trash', async () => {
    const from = sample()
    const v = await Vault.create(from, { title: 'Tides', type: 'novel', language: 'en' })
    await from.write('.shiro/stats/days.json', '{}')
    await from.write('.shiro/cache/spell.json', '{}')
    await from.write('.trash/Old.md', 'gone')
    await from.writeBytes('World/map.png', new Uint8Array([1, 2, 3]))
    const to = new MemoryFs()
    await duplicateVault(from, to, 'Tides (copy)')
    const copy = await Vault.open(to)
    expect(copy.project).toMatchObject({ title: 'Tides (copy)', fiction: true })
    expect(copy.project.id).not.toBe(v.project.id)
    expect(await to.read('Manuscript/01 Arrival/02 The Storm.md')).toContain('Rain came in')
    expect([...(await to.readBytes('World/map.png'))]).toEqual([1, 2, 3])
    expect(await to.exists('.shiro/stats/days.json')).toBe(false)
    expect(await to.exists('.shiro/cache/spell.json')).toBe(false)
    expect(await to.exists('.trash')).toBe(false)
  })

  it('counts the copy’s words for Home and keeps where the writer stopped', async () => {
    const from = sample()
    const v = await Vault.open(from)
    const scene = v.scenes()[0]!
    await v.saveScene(scene.id, 'Four words of text.')
    const words = v.words
    expect(words).toBeGreaterThan(0)
    const to = new MemoryFs()
    await duplicateVault(from, to, 'Tides (copy)')
    const summary = await Vault.readSummary(to)
    expect(summary?.words).toBe(words)
    expect(summary?.last?.id).toBe(scene.id)
  })

  it('leaves out the parts the writer unticks, keeping their folders empty', async () => {
    const from = sample()
    await Vault.open(from)
    await from.write('World/Mara.md', '---\nkind: character\n---\n')
    await from.write('Board.canvas', '{"nodes":[],"edges":[]}')
    await from.write('.shiro/comments.json', '[{"id":"c","doc":"d"}]')
    await from.write('.shiro/revisions/S1.json', '{}')
    expect(await copyParts(from)).toEqual(
      expect.arrayContaining(['manuscript', 'world', 'board', 'comments']),
    )
    expect(await copyParts(from)).not.toContain('inbox')
    const to = new MemoryFs()
    await duplicateVault(from, to, 'Bare', ['manuscript', 'board', 'comments'])
    expect(await to.exists('Manuscript')).toBe(true)
    expect(await to.list('Manuscript')).toEqual([])
    expect(await to.exists('.shiro/revisions')).toBe(false)
    expect(await to.exists('Board.canvas')).toBe(false)
    expect(await to.exists('.shiro/comments.json')).toBe(false)
    expect(await to.read('World/Mara.md')).toContain('character')
    const copy = await Vault.open(to)
    expect(copy.scenes()).toEqual([])
    expect((await Vault.readSummary(to))?.words).toBe(0)
  })
})

describe('spelling variant', () => {
  it('keeps the variant in project.json beside the language, and reads it back', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, {
      title: 'Tide',
      type: 'novel',
      language: 'en',
      spelling: 'en-GB',
    })
    const saved = JSON.parse(await fs.read('.shiro/project.json'))
    expect(saved).toMatchObject({ language: 'en', spelling: 'en-GB' })
    expect(spellingOf((await Vault.open(fs)).project)).toBe('en-GB')
    await v.saveProject({ spelling: 'en-CA' })
    expect(spellingOf((await Vault.open(fs)).project)).toBe('en-CA')
  })

  it('saves the language default when none is chosen, and on a folder opened as a project', async () => {
    const fs = new MemoryFs()
    await Vault.create(fs, { title: 'Marée', type: 'novel', language: 'fr' })
    expect(JSON.parse(await fs.read('.shiro/project.json')).spelling).toBe('fr-FR')
    const plain = new MemoryFs({ 'Chapter.md': 'Text.' })
    expect((await Vault.open(plain)).project.spelling).toBe('en-US')
  })
})

describe('chapter details', () => {
  it('keeps a summary and a target in the folder file, with its id, across a reopen', async () => {
    const fs = sample()
    const v = await Vault.open(fs)
    const ch = v.manuscript.children[0]!
    await v.updateFolder(ch.id, { summary: 'Mara lands.', target: 3000.4 })
    expect(ch.meta).toEqual({ summary: 'Mara lands.', target: 3000 })
    const id = await v.folderId(ch.id)
    const file = JSON.parse(await fs.read('Manuscript/01 Arrival/.folder.json'))
    expect(file).toEqual({ id, summary: 'Mara lands.', target: 3000 })

    const again = await Vault.open(fs)
    const reopened = again.manuscript.children[0]!
    expect(reopened.meta).toEqual({ summary: 'Mara lands.', target: 3000 })
    expect(reopened.folderId).toBe(id)

    await again.updateFolder(reopened.id, { summary: '  ', target: null })
    expect(reopened.meta).toEqual({})
    expect(JSON.parse(await fs.read('Manuscript/01 Arrival/.folder.json'))).toEqual({ id })
  })
})
