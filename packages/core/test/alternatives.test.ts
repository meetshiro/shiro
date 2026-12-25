import { describe, expect, it } from 'vitest'
import {
  ALTERNATIVES_DIR,
  alternativesDir,
  createAlternative,
  deleteAlternative,
  FOLDER_ID_FILE,
  listAlternatives,
  MemoryFs,
  readAlternative,
  ReadOnlyError,
  RoleFs,
  saveAlternative,
  scenesWithAlternatives,
  settleAlternative,
  undoHistory,
  updateAlternative,
  useAlternative,
  Vault,
  withAlternatives,
  alternativesSnapshot,
  alternativeEvents,
  parseFile,
  compileFile,
  presetSettings,
  readPublish,
  alternativeNames,
} from '../src'

const scene = (id: string, body: string, extra = '') =>
  `---\nid: ${id}\ntype: scene\n${extra}---\n\n${body}\n`
const ANA = 'Ana saw the boat before anyone else did.'
const MARA = 'Mara reached the harbour as the storm broke.'

async function sample() {
  const fs = new MemoryFs({
    'Manuscript/01 Arrival/01 The Storm.md': scene('S1', ANA, 'pov: Ana\nsynopsis: Ana waits.\n'),
    'Manuscript/01 Arrival/02 Low Tide.md': scene('S2', 'The tide went out.'),
  })
  const v = await Vault.open(fs)
  v.history.enabled = true
  let t = Date.parse('2026-11-01T10:00:00Z')
  v.history.clock = () => new Date((t += 60 * 60_000))
  return { fs, v }
}

const text = async (v: Vault, id = 'S1') => (await v.readScene(id)).body.trimEnd()
const alt = async (v: Vault, ref: string) => (await readAlternative(v, 'S1', ref)).trimEnd()
const meta = (v: Vault, id = 'S1') => v.node(id)!.meta

describe('scene alternatives', () => {
  it('makes the first alternative and one for the current text, which stays in the book', async () => {
    const { v } = await sample()
    const words = v.words
    const made = await createAlternative(v, 'S1', {
      name: "Mara's POV",
      text: MARA,
      pov: 'Mara',
      currentName: 'Original',
    })
    const list = await listAlternatives(v, 'S1')
    expect(list.map((a) => [a.name, a.inBook])).toEqual([
      ['Original', true],
      ["Mara's POV", false],
    ])
    expect(made.pov).toBe('Mara')
    expect(await text(v)).toBe(ANA)
    expect(v.words).toBe(words)
    expect(meta(v).alternative).toBe('Original')
    expect(await alt(v, "mara's pov")).toBe(MARA)
    expect(await scenesWithAlternatives(v)).toEqual(['S1'])
  })

  it('copies the current text by default, or another alternative, or starts empty', async () => {
    const { v } = await sample()
    await createAlternative(v, 'S1', { name: 'Copy' })
    await createAlternative(v, 'S1', { name: 'Blank', from: 'empty' })
    await createAlternative(v, 'S1', { name: 'Copy of copy', from: 'Copy' })
    expect(await alt(v, 'Copy')).toBe(ANA)
    expect(await alt(v, 'Blank')).toBe('')
    expect((await listAlternatives(v, 'S1')).find((a) => a.name === 'Blank')!.origin).toBe('empty')
    expect(await alt(v, 'Copy of copy')).toBe(ANA)
    await expect(createAlternative(v, 'S1', { name: 'copy' })).rejects.toThrow(/already/)
  })

  it('puts an alternative in the book with its POV and synopsis, without counting it as writing', async () => {
    const { v } = await sample()
    await createAlternative(v, 'S1', {
      name: 'Mara',
      text: MARA,
      pov: 'Mara',
      synopsis: 'Mara sails in.',
    })
    const before = await v.wordsOn()
    await useAlternative(v, 'S1', 'Mara')
    expect(await text(v)).toBe(MARA)
    expect(meta(v)).toMatchObject({ pov: 'Mara', synopsis: 'Mara sails in.', alternative: 'Mara' })
    expect(await v.wordsOn()).toEqual(before)
    const list = await listAlternatives(v, 'S1')
    const orig = list.find((a) => !a.inBook)!
    expect(orig).toMatchObject({ name: 'Original', pov: 'Ana', synopsis: 'Ana waits.' })
    expect(await alt(v, orig.id)).toBe(ANA)
    expect(v.node('S1')!.words).toBe(8)
  })

  it('moves authorship and revision records with each alternative', async () => {
    const { v, fs } = await sample()
    await fs.write('.shiro/authorship/S1/record.json', '{"ana":true}')
    await fs.write('.shiro/revisions/S1.json', '{"rev":"ana"}')
    const m = await createAlternative(v, 'S1', { name: 'Mara', text: MARA })
    await useAlternative(v, 'S1', 'Mara')
    expect(await fs.exists('.shiro/authorship/S1/record.json')).toBe(false)
    const orig = (await listAlternatives(v, 'S1')).find((a) => !a.inBook)!
    expect(await fs.read(`${alternativesDir('S1')}/${orig.id}.authorship/record.json`)).toBe(
      '{"ana":true}',
    )
    await fs.write('.shiro/authorship/S1/record.json', '{"mara":true}')
    await useAlternative(v, 'S1', orig.id)
    expect(await fs.read('.shiro/authorship/S1/record.json')).toBe('{"ana":true}')
    expect(await fs.read('.shiro/revisions/S1.json')).toBe('{"rev":"ana"}')
    expect(await fs.read(`${alternativesDir('S1')}/${m.id}.authorship/record.json`)).toBe(
      '{"mara":true}',
    )
  })

  it('saves a parked alternative without touching the book, and counts today’s words', async () => {
    const { v } = await sample()
    const words = v.words
    await createAlternative(v, 'S1', { name: 'Mara', text: MARA })
    await saveAlternative(v, 'S1', 'Mara', `${MARA} The tiller fought her.`)
    expect(v.words).toBe(words)
    expect((await v.wordsOn()).net).toBe(4)
    expect(await alt(v, 'Mara')).toBe(`${MARA} The tiller fought her.`)
    expect(await text(v)).toBe(ANA)
  })

  it('renames, notes and sets the POV of parked and in-book alternatives', async () => {
    const { v } = await sample()
    await createAlternative(v, 'S1', { name: 'Mara', text: MARA })
    await updateAlternative(v, 'S1', 'Mara', {
      name: "Mara's POV",
      note: 'From the tiller',
      pov: 'Mara',
    })
    await updateAlternative(v, 'S1', 'Original', { name: 'Ana', pov: 'Ana B.' })
    const list = await listAlternatives(v, 'S1')
    expect(list.map((a) => a.name)).toEqual(['Ana', "Mara's POV"])
    expect(list[1]).toMatchObject({ note: 'From the tiller', pov: 'Mara' })
    expect(meta(v)).toMatchObject({ alternative: 'Ana', pov: 'Ana B.' })
  })

  it('deletes a parked one, never the one in the book, and goes back to one text when alone', async () => {
    const { v, fs } = await sample()
    await createAlternative(v, 'S1', { name: 'Mara', text: MARA })
    await expect(deleteAlternative(v, 'S1', 'Original')).rejects.toThrow(/in the book/)
    await deleteAlternative(v, 'S1', 'Mara')
    expect(await listAlternatives(v, 'S1')).toEqual([])
    expect(await fs.exists(alternativesDir('S1'))).toBe(false)
    expect(meta(v).alternative).toBeUndefined()
  })

  it('settles on one, keeping the others as kept snapshots', async () => {
    const { v } = await sample()
    await createAlternative(v, 'S1', { name: 'Mara', text: MARA, pov: 'Mara' })
    await createAlternative(v, 'S1', { name: 'Dark', text: 'No one at the tiller.' })
    const r = await settleAlternative(v, 'S1', 'Mara', {
      snapshotName: (n) => `${n} (alternative)`,
    })
    expect(r.kept).toBe(2)
    expect(await text(v)).toBe(MARA)
    expect(meta(v).pov).toBe('Mara')
    expect(meta(v).alternative).toBeUndefined()
    expect(await listAlternatives(v, 'S1')).toEqual([])
    const snaps = await v.listSnapshots('S1')
    expect(snaps.map((s) => [s.name, s.pinned]).sort()).toEqual([
      ['Dark (alternative)', true],
      ['Original (alternative)', true],
    ])
  })

  it('gives a scene added from outside an id before its first alternative', async () => {
    const fs = new MemoryFs({ 'Manuscript/01 Loose.md': 'Just text.\n' })
    const v = await Vault.open(fs)
    const loose = v.scenes()[0]!
    const made = await createAlternative(v, loose.id, { name: 'B' })
    expect(made.scene.startsWith('path:')).toBe(false)
    expect(v.node(made.scene)!.meta.id).toBe(made.scene)
  })
})

describe('alternatives in the project history', () => {
  it('records each action as one entry, without a text change of its own', async () => {
    const { v } = await sample()
    await createAlternative(v, 'S1', { name: 'Mara', text: MARA })
    await useAlternative(v, 'S1', 'Mara')
    const [use, create] = await v.history.list()
    expect(use!.ops.map((o) => o.kind)).toEqual(['alternative'])
    expect(use!.ops[0]).toMatchObject({ action: 'use', name: 'Mara', title: 'The Storm' })
    expect(create!.ops[0]).toMatchObject({ action: 'create', name: 'Mara' })
  })

  it('undoes a switch by switching back, keeping what was typed since in the alternative', async () => {
    const { v } = await sample()
    await createAlternative(v, 'S1', { name: 'Mara', text: MARA })
    await useAlternative(v, 'S1', 'Mara')
    const [use] = await v.history.list()
    await v.saveScene('S1', `${MARA} More.`)
    const r = await undoHistory(v, use!.id)
    expect(r.undone).toBe(1)
    expect(await text(v)).toBe(ANA)
    expect(await alt(v, 'Mara')).toBe(`${MARA} More.`)
    // And the undo can be undone: a redo.
    await undoHistory(v, r.entry!.id)
    expect(await text(v)).toBe(`${MARA} More.`)
  })

  it('undoes a new alternative by removing it, and a delete by bringing it back', async () => {
    const { v } = await sample()
    await createAlternative(v, 'S1', { name: 'Mara', text: MARA })
    const [create] = await v.history.list()
    await undoHistory(v, create!.id)
    expect(await listAlternatives(v, 'S1')).toEqual([])
    expect(meta(v).alternative).toBeUndefined()

    await createAlternative(v, 'S1', { name: 'Dark', text: 'No one.' })
    await deleteAlternative(v, 'S1', 'Dark')
    const [del] = await v.history.list()
    await undoHistory(v, del!.id)
    expect((await listAlternatives(v, 'S1')).map((a) => a.name)).toEqual(['Original', 'Dark'])
    expect(await alt(v, 'Dark')).toBe('No one.')
    expect(meta(v).alternative).toBe('Original')
  })

  it('undoes a rename, and leaves one renamed again since', async () => {
    const { v } = await sample()
    await createAlternative(v, 'S1', { name: 'Mara', text: MARA })
    await updateAlternative(v, 'S1', 'Mara', { name: 'B', pov: 'Mara' })
    const [upd] = await v.history.list()
    await undoHistory(v, upd!.id)
    const b = (await listAlternatives(v, 'S1'))[1]!
    expect(b.name).toBe('Mara')
    // Made without a POV of its own, it took the scene's; the undo gives that back.
    expect(b.pov).toBe('Ana')
  })

  it('undoes a settle, bringing back every alternative and the one that was in the book', async () => {
    const { v } = await sample()
    await createAlternative(v, 'S1', { name: 'Mara', text: MARA, pov: 'Mara' })
    await settleAlternative(v, 'S1', 'Mara')
    const [settle] = await v.history.list()
    await undoHistory(v, settle!.id)
    const list = await listAlternatives(v, 'S1')
    expect(list.map((a) => [a.name, a.inBook])).toEqual([
      ['Original', true],
      ['Mara', false],
    ])
    expect(await text(v)).toBe(ANA)
    expect(meta(v)).toMatchObject({ pov: 'Ana', alternative: 'Original' })
    expect(await alt(v, 'Mara')).toBe(MARA)
  })

  it('undoes typing in a parked alternative in its own file', async () => {
    const { v } = await sample()
    await createAlternative(v, 'S1', { name: 'Mara', text: MARA })
    await saveAlternative(v, 'S1', 'Mara', `${MARA} Added.`, { typing: true })
    const [typed] = await v.history.list()
    expect(typed!.ops[0]).toMatchObject({ kind: 'text', alt: expect.any(String) })
    await undoHistory(v, typed!.id)
    expect(await alt(v, 'Mara')).toBe(MARA)
    expect(await text(v)).toBe(ANA)
  })
})

describe('alternatives and roles per chapter', () => {
  it('gives a scene’s alternatives folder its chapter', () => {
    const folders = new Map([['Manuscript/01 Arrival', 'one']])
    const f = withAlternatives(folders, [
      ['Manuscript/01 Arrival/01 The Storm.md', scene('S1', ANA)],
      ['Manuscript/Loose.md', scene('S9', 'x')],
    ])
    expect(f.get(`${ALTERNATIVES_DIR}/S1`)).toBe('one')
    expect(f.has(`${ALTERNATIVES_DIR}/S9`)).toBe(false)
  })

  it('lets a co-author of one chapter make alternatives there, and refuses them elsewhere', async () => {
    const shared = new MemoryFs({
      [`Manuscript/01 One/${FOLDER_ID_FILE}`]: '{"id":"one"}',
      'Manuscript/01 One/01 A.md': scene('A', 'In one.'),
      [`Manuscript/02 Two/${FOLDER_ID_FILE}`]: '{"id":"two"}',
      'Manuscript/02 Two/01 B.md': scene('B', 'In two.'),
    })
    const folders = new Map([
      ['Manuscript/01 One', 'one'],
      ['Manuscript/02 Two', 'two'],
    ])
    const fs = new RoleFs(
      shared,
      () => ({ role: 'viewer', chapters: { one: 'coauthor' } }),
      undefined,
      () => folders,
    )
    await fs.mkdir(ALTERNATIVES_DIR)
    await fs.write(`${ALTERNATIVES_DIR}/A/x.md`, 'mine')
    expect(await shared.read(`${ALTERNATIVES_DIR}/A/x.md`)).toBe('mine')
    await expect(fs.write(`${ALTERNATIVES_DIR}/B/x.md`, 'not mine')).rejects.toBeInstanceOf(
      ReadOnlyError,
    )
    expect(await shared.exists(`${ALTERNATIVES_DIR}/B/x.md`)).toBe(false)
  })
})

describe('alternative.changed webhook events', () => {
  const snap = (fs: MemoryFs) =>
    alternativesSnapshot(
      fs.files.keys(),
      (p) => parseFile(fs.files.get(p)!.text),
      (p) => p.split('/').pop()!.replace(/^\d+ /, '').replace(/\.md$/, ''),
    )

  it('names what was made, used, renamed, deleted and settled', async () => {
    const { v, fs } = await sample()
    let prev = snap(fs)
    const step = () => {
      const next = snap(fs)
      const out = alternativeEvents(prev, next).map((e) => `${e.action} ${e.name}`)
      prev = next
      return out
    }
    await createAlternative(v, 'S1', { name: 'Mara', text: MARA })
    expect(step()).toEqual(['created Mara'])
    await useAlternative(v, 'S1', 'Mara')
    expect(step()).toEqual(['used Mara'])
    await updateAlternative(v, 'S1', 'Mara', { name: 'Mara B' })
    expect(step()).toEqual(['updated Mara B'])
    await createAlternative(v, 'S1', { name: 'Dark', text: 'No one.' })
    step()
    await deleteAlternative(v, 'S1', 'Dark')
    expect(step()).toEqual(['deleted Dark'])
    await settleAlternative(v, 'S1', 'Original')
    expect(step()).toEqual(['settled Original'])
  })
})

describe('compiling with alternatives', () => {
  it('prints the one in the book, or the ones a preset prefers by name, else the book’s', async () => {
    const { v } = await sample()
    await createAlternative(v, 'S1', { name: 'Dark', text: 'No one came back.' })
    await createAlternative(v, 'S2', { name: 'Other', text: 'The tide stayed.' })
    const md = async (alternatives: string) => {
      const settings = { ...presetSettings('ebook', 'en'), format: 'md' as const, alternatives }
      const out = await compileFile({
        vault: v,
        world: null,
        settings,
        publish: readPublish(v.project),
        series: null,
      })
      return new TextDecoder().decode(out.data)
    }
    const book = await md('')
    expect(book).toContain('Ana saw the boat')
    expect(book).not.toContain('No one came back')
    const dark = await md('dark')
    expect(dark).toContain('No one came back.')
    expect(dark).not.toContain('Ana saw the boat')
    // The second scene has no "Dark": its own text.
    expect(dark).toContain('The tide went out.')
    expect(await alternativeNames(v)).toEqual([
      { name: 'Original', scenes: 2 },
      { name: 'Dark', scenes: 1 },
      { name: 'Other', scenes: 1 },
    ])
  })
})

describe('a switch of alternatives that fails half-way', () => {
  it('keeps the incoming text, and the scene stays the one in the book', async () => {
    let locked = false
    class Flaky extends MemoryFs {
      override async write(path: string, text: string): Promise<void> {
        if (locked && path.startsWith('Manuscript/')) throw new Error('EBUSY: file is locked')
        return super.write(path, text)
      }
    }
    const fs = new Flaky()
    const v = await Vault.create(fs, { title: 'T', language: 'en' })
    const s = await v.createScene(v.manuscript.id, 'One', undefined, 'The take in the book.\n')
    const take = 'A whole other take of the scene, two thousand words long.\n'
    const alt = await createAlternative(v, s.id, { name: 'Mara', text: take })
    // Another program holds the scene's file.
    locked = true
    await expect(useAlternative(v, s.id, alt.id)).rejects.toThrow('EBUSY')
    locked = false
    expect((await v.readScene(s.id)).body).toBe('The take in the book.\n')
    expect(await readAlternative(v, s.id, alt.id)).toBe(take)
    const list = await listAlternatives(v, s.id)
    expect(list.map((a) => [a.name, a.inBook])).toEqual([
      ['Original', true],
      ['Mara', false],
    ])
    // Once the file is free, the switch works.
    await useAlternative(v, s.id, alt.id)
    expect((await v.readScene(s.id)).body).toBe(take)
    expect(await readAlternative(v, s.id, 'Original')).toBe('The take in the book.\n')
  })
})
