import { describe, expect, it } from 'vitest'
import {
  addFromTemplate,
  builtinTemplates,
  templateAdditions,
  MemoryFs,
  notebookRoot,
  readSetup,
  saveSettingUp,
  setSettingUp,
  settingUpOf,
  templateStructures,
  Vault,
  World,
  writeSetup,
  type BookTemplate,
} from '../src'

// A book made as soon as its setup starts (docs/start-with-ai, "Coming back"): what it keeps of the
// setup, that it still counts as empty, and that it is then made from its template as a book
// created from it would be.

const starter = { chapter: 'Chapter 1', scene: 'Scene 1' }
const template = (id: string) => builtinTemplates('en').find((t) => t.id === id) as BookTemplate
const romance = { genre: 'romance', fiction: true, shape: 'book', format: 'prose' } as const

async function make(
  t: BookTemplate,
  v: Vault,
  o: { makes?: boolean; start?: 'structure'; shiroOutlines?: boolean } = {},
) {
  const { book, scene } = templateStructures(t, 'en')
  const world = await World.open(v.fs, notebookRoot(v.project))
  await addFromTemplate(v, { template: t, book, scene, world, answers: { 'lead-1': 'Nell' }, ...o })
}

describe('setting up', () => {
  it('reads back what was kept, and drops what it does not know', () => {
    expect(settingUpOf({})).toBeNull()
    expect(settingUpOf({ setting_up: { by: 'nope', step: 'x' } })).toBeNull()
    expect(
      settingUpOf({
        setting_up: {
          by: 'template',
          step: 'leads',
          template: 'romance',
          answers: { a: 'b', n: 3 },
          target: 0,
        },
      }),
    ).toEqual({ by: 'template', step: 'leads', template: 'romance', answers: { a: 'b' } })
    expect(settingUpOf({ setting_up: { by: 'ai', step: 'reading', kind: 'unread' } })).toEqual({
      by: 'ai',
      step: 'reading',
      kind: 'unread',
    })
    expect(settingUpOf({ setting_up: { by: 'ai', step: 'reading', kind: 'yes' } })).toEqual({
      by: 'ai',
      step: 'reading',
    })
    // From an idea in a book that was there before: kept, and nothing but true counts.
    expect(settingUpOf({ setting_up: { by: 'ai', step: 'spark', existing: true } })).toEqual({
      by: 'ai',
      step: 'spark',
      existing: true,
    })
    expect(settingUpOf({ setting_up: { by: 'ai', step: 'spark', existing: 'yes' } })).toEqual({
      by: 'ai',
      step: 'spark',
    })
  })

  it('is kept in a book that is not open, and leaves the rest of its project file', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Low Water',
      book: romance,
      language: 'en',
      start: true,
      starter,
    })
    await saveSettingUp(v.fs, { by: 'template', step: 'leads', template: 'romance' })
    const again = await Vault.open(v.fs)
    expect(settingUpOf(again.project)?.step).toBe('leads')
    expect(again.project.title).toBe('Low Water')
    await saveSettingUp(v.fs, null)
    expect(settingUpOf((await Vault.open(v.fs)).project)).toBeNull()
  })

  it('still counts as an empty book, and is made from its template as a new book from it is', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Low Water',
      book: romance,
      language: 'en',
      start: true,
      starter,
    })
    await setSettingUp(v, { by: 'template', step: 'leads', template: 'romance' })
    expect((await templateAdditions(v, template('romance'), {})).makes).toBe(true)
    await make(template('romance'), v)
    const made = await Vault.create(new MemoryFs(), {
      title: 'Low Water',
      book: romance,
      language: 'en',
      start: true,
      starter,
      setup: { answers: { 'lead-1': 'Nell' } },
    })
    expect(v.scenes().map((s) => s.title)).toEqual(made.scenes().map((s) => s.title))
    expect(v.project.template).toBe(made.project.template)
  })

  it('makes a book that is not empty any more when asked, at the depth asked', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Low Water',
      book: romance,
      language: 'en',
      start: true,
      starter,
    })
    await v.createScene(v.notes.id, 'Braindump', undefined, 'A baker and her rival.')
    expect((await templateAdditions(v, template('romance'), {})).makes).toBe(false)
    await make(template('romance'), v, { makes: true, start: 'structure' })
    expect(v.project.template).toBe('romance')
    // Signposts: one starter chapter, the beats on the Structure board.
    expect(v.manuscript.children).toHaveLength(1)
  })

  it('when asked to make the book, keeps a skeleton of the writer’s chapters and adds to it', async () => {
    const fresh = () =>
      Vault.create(new MemoryFs(), {
        title: 'Low Water',
        book: romance,
        language: 'en',
        start: true,
        starter,
      })
    // Titled, empty chapters of the writer's: added to, never trashed.
    const v = await Vault.create(new MemoryFs(), {
      title: 'Low Water',
      book: romance,
      language: 'en',
      start: true,
    })
    const a = await v.createFolder(v.manuscript.id, 'The storm')
    await v.createScene(a.id, 'Scene 1', undefined, '')
    const b = await v.createFolder(v.manuscript.id, 'The harbour')
    await v.createScene(b.id, 'Scene 1', undefined, '')
    await make(template('romance'), v, { makes: true, start: 'structure', shiroOutlines: true })
    expect(v.manuscript.children.map((c) => c.title)).toEqual(['The storm', 'The harbour'])
    expect(await v.fs.exists('.trash')).toBe(false)
    // One chapter the writer named, or a starter chapter with a second scene, is theirs too.
    const one = await fresh()
    await one.rename(one.manuscript.children[0]!.id, 'Arrival')
    await make(template('romance'), one, { makes: true, start: 'structure', shiroOutlines: true })
    expect(one.manuscript.children.map((c) => c.title)).toEqual(['Arrival'])
    const two = await fresh()
    await two.createScene(two.manuscript.children[0]!.id, 'Scene 2', undefined, '')
    await make(template('romance'), two, { makes: true, start: 'structure', shiroOutlines: true })
    expect(two.scenes()).toHaveLength(2)
    expect(await two.fs.exists('.trash')).toBe(false)
  })

  it('makes none of the template’s own chapters when Shiro writes the outline', async () => {
    const book = { genre: 'how-to', fiction: false, shape: 'book', format: 'prose' } as const
    const fresh = () =>
      Vault.create(new MemoryFs(), { title: 'Sit', book, language: 'en', start: true, starter })
    const how = template('how-to-book')
    // As a template makes it: its own sections, "Getting started" and the tasks.
    const plain = await fresh()
    await make(how, plain, { makes: true, start: 'structure' })
    expect(plain.manuscript.children.length).toBeGreaterThan(1)
    // With AI: the starter chapter alone, until Shiro's outline is kept.
    const v = await fresh()
    await make(how, v, { makes: true, start: 'structure', shiroOutlines: true })
    expect(v.project.template).toBe('how-to-book')
    expect(v.manuscript.children.map((c) => c.title)).toEqual(['Chapter 1'])
    expect(v.scenes()).toHaveLength(1)
  })

  it('keeps what With AI waits with, and forgets it', async () => {
    const fs = new MemoryFs()
    expect(await readSetup(fs)).toBeNull()
    await writeSetup(fs, { braindump: 'An island.' })
    expect(await readSetup<{ braindump: string }>(fs)).toEqual({ braindump: 'An island.' })
    await writeSetup(fs, null)
    expect(await readSetup(fs)).toBeNull()
  })

  it('says a saved state that cannot be read, never "nothing there"', async () => {
    const fs = new MemoryFs()
    await fs.write('.shiro/setting-up.json', '{"braindump": "An isl')
    await expect(readSetup(fs)).rejects.toThrow()
    const failing = Object.assign(new MemoryFs(), {
      read: () => Promise.reject(new Error('offline')),
    })
    await failing.write('.shiro/setting-up.json', '{}')
    await expect(readSetup(failing)).rejects.toThrow('offline')
  })
})
