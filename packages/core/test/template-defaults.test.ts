import { describe, expect, it } from 'vitest'
import {
  addFromTemplate,
  applyBookTemplate,
  builtinTemplates,
  clearTemplateDefault,
  createDefaultScene,
  defaultChapterTemplate,
  defaultEntryTemplate,
  defaultNoteTemplate,
  defaultSceneTemplate,
  MemoryFs,
  mergeTemplates,
  ownTemplates,
  readTrashLog,
  removeOwnTemplate,
  sceneDefaults,
  setFolderTemplate,
  setTemplateDefault,
  takeTemplate,
  templateAdditions,
  templateDefaultsOf,
  templateGroups,
  Vault,
  type BookTemplate,
  type TextTemplate,
} from '../src'
import { harbour } from './fixtures/subtemplates'
import { tipText } from './fixtures/save-template'

// A book's subtemplates and defaults (docs/templates/README.md, “Subtemplates” and “Defaults”).

const starter = { chapter: 'Chapter 1', scene: 'Scene 1' }
const blank = (language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') =>
  Vault.create(new MemoryFs(), { title: 'Low Water', type: 'novel', language })

async function harbourBook(
  answers: Record<string, string> = {},
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
) {
  const v = await Vault.create(new MemoryFs(), {
    title: 'Low Water',
    book: { genre: 'romance', fiction: true, shape: 'book', format: 'prose' },
    language,
  })
  const t = harbour(language)
  await applyBookTemplate(v, {
    template: t,
    book: null,
    scene: null,
    target: null,
    start: 'chapters',
    starter,
    answers,
  })
  return v
}

/** The book's `project.json` as it is on disk. */
const projectFile = async (v: Vault) =>
  JSON.parse(await v.fs.read('.shiro/project.json')) as Record<string, unknown>

describe('a book made from a book template', () => {
  it('has every subtemplate in Templates/, the French beside the English', async () => {
    const v = await harbourBook()
    for (const path of [
      'Templates/Scenes/storm.md',
      'Templates/Scenes/storm.fr.md',
      'Templates/Scenes/meet-cute.md',
      'Templates/Scenes/letter.md',
      'Templates/Scenes/letter.fr.md',
      'Templates/World/keeper.md',
      'Templates/World/keeper.fr.md',
      'Templates/World/romance-lead.md',
      'Templates/World/romance-lead.fr.md',
      'Templates/Notes/tide-table.md',
      'Templates/Notes/premise.md',
      'Templates/Notes/premise.fr.md',
    ])
      expect(await v.fs.exists(path), path).toBe(true)
    // Its own folder's Meet cute, not the library's.
    expect(await v.fs.read('Templates/Scenes/meet-cute.md')).toContain('in the rain')
    expect(await v.fs.exists('Templates/Scenes/meet-cute.fr.md')).toBe(false)
  })

  it('keeps its defaults in project.json beside the template’s id', async () => {
    const v = await harbourBook()
    const p = await projectFile(v)
    expect(p.template).toBe('harbour')
    expect(p.template_defaults).toEqual({
      chapter: 'harbour-chapter',
      scene: 'storm',
      note: null,
      entry: { character: 'keeper' },
      role: { lead: 'keeper' },
    })
  })

  it('gets an answer’s subtemplates and defaults only when it is chosen', async () => {
    const one = await harbourBook({ timeline: 'one' })
    expect(await one.fs.exists('Templates/Scenes/then.md')).toBe(false)
    expect(templateDefaultsOf(one.project).scene).toBe('storm')
    const two = await harbourBook({ timeline: 'two' })
    expect(await two.fs.exists('Templates/Scenes/then.md')).toBe(true)
    expect(templateDefaultsOf(two.project).scene).toBe('then')
  })

  it('reads its own templates in its language', async () => {
    const v = await harbourBook({}, 'fr')
    const storm = (await ownTemplates(v.fs, 'fr')).find((t) => t.id === 'storm')!
    expect(storm.name).toBe('Tempête')
    expect(storm.sources.en).toContain('name: Storm')
  })
})

describe('taking a template from More templates', () => {
  it('copies it, both languages, into This book', async () => {
    const v = await harbourBook()
    const library = builtinTemplates('en')
    const interview = library.find(
      (t) => t.kind === 'scene' && t.id === 'interview',
    ) as TextTemplate
    const before = templateGroups<TextTemplate>(
      mergeTemplates(await ownTemplates(v.fs, 'en'), library),
      { kind: 'scene', genre: 'romance' },
    )
    expect(before.more.map((t) => t.id)).toContain('interview')
    const copy = await takeTemplate(v, interview)
    expect(copy).toMatchObject({ id: 'interview', kind: 'scene', where: 'own' })
    expect(await v.fs.exists('Templates/Scenes/interview.md')).toBe(true)
    expect(await v.fs.exists('Templates/Scenes/interview.fr.md')).toBe(true)
    const after = templateGroups<TextTemplate>(
      mergeTemplates(await ownTemplates(v.fs, 'en'), library),
      { kind: 'scene', genre: 'romance', defaultId: 'storm' },
    )
    expect(after.book[0]!.id).toBe('storm')
    expect(after.book.map((t) => t.id)).toContain('interview')
    expect(after.more.map((t) => t.id)).not.toContain('interview')
  })

  it('leaves the book’s own copy as the writer has it', async () => {
    const v = await harbourBook()
    await v.fs.write('Templates/Scenes/letter.md', '---\ntemplate: scene\nname: My letter\n---\n')
    const letter = builtinTemplates('en').find(
      (t) => t.kind === 'scene' && t.id === 'letter',
    ) as TextTemplate
    expect((await takeTemplate(v, letter)).name).toBe('My letter')
  })
})

describe('New scene’s default', () => {
  /** A part holding a chapter, in a book whose default scene is Storm. */
  async function book() {
    const v = await harbourBook()
    const part = await v.createFolder(v.manuscript.id, 'Part 1', undefined, { part: true })
    const chapter = await v.createFolder(part.id, 'Chapter 2')
    const other = await v.createFolder(part.id, 'Chapter 3')
    return { v, part, chapter, other }
  }

  it('is the deepest folder’s, then the book’s, then a plain scene', async () => {
    const { v, part, chapter } = await book()
    await setFolderTemplate(v, part.id, 'scene', 'meet-cute')
    await setFolderTemplate(v, chapter.id, 'scene', 'letter')
    expect((await sceneDefaults(v, chapter.id)).template?.id).toBe('letter')
    expect(defaultSceneTemplate(v, chapter.id)).toEqual({
      id: 'letter',
      from: 'folder',
      folderId: chapter.id,
    })
    await setFolderTemplate(v, chapter.id, 'scene', null)
    expect((await sceneDefaults(v, chapter.id)).template?.id).toBe('meet-cute')
    await setFolderTemplate(v, part.id, 'scene', null)
    const fromBook = await sceneDefaults(v, chapter.id)
    expect(fromBook.template?.id).toBe('storm')
    expect(fromBook.default.from).toBe('book')
    await clearTemplateDefault(v, { kind: 'scene' })
    const plain = await sceneDefaults(v, chapter.id)
    expect(plain.template).toBeNull()
    expect(plain.default).toEqual({ id: null, from: 'plain' })
    expect(plain.body).toBe('')
  })

  it('passes over a default the book no longer holds', async () => {
    const { v, chapter } = await book()
    await setFolderTemplate(v, chapter.id, 'scene', 'gone')
    expect((await sceneDefaults(v, chapter.id)).template?.id).toBe('storm')
  })

  it('keeps a folder’s defaults in its file, with its other details', async () => {
    const { v, part, chapter } = await book()
    await setFolderTemplate(v, chapter.id, 'scene', 'letter')
    await setFolderTemplate(v, part.id, 'chapter', 'harbour-chapter')
    await v.updateFolder(chapter.id, { summary: 'The storm comes in.' })
    const again = await Vault.open(v.fs)
    expect(again.node(chapter.id)?.meta).toMatchObject({
      template: 'letter',
      summary: 'The storm comes in.',
    })
    expect(again.node(part.id)?.meta.chapter_template).toBe('harbour-chapter')
  })

  it('makes the scene with the template’s metadata, over the Fields defaults', async () => {
    const { v, chapter, other } = await book()
    await v.saveProject({ details: { groups: [], defaults: { label: 'Plain', status: 'Idea' } } })
    const { node } = await createDefaultScene(v, chapter.id)
    expect(node.meta).toMatchObject({ label: 'Storm', status: 'To write' })
    const body = v.bodyOf(node.id)
    expect(tipText(node.meta)).toContain('What does the storm keep them from?')
    // Moved to a chapter with another default, it keeps what it was made with.
    await setFolderTemplate(v, other.id, 'scene', 'letter')
    await v.move(node.id, other.id, 0)
    const moved = v.node(node.id)!
    expect(moved.meta).toMatchObject({ label: 'Storm', status: 'To write' })
    expect(v.bodyOf(node.id)).toBe(body)
    expect(tipText(moved.meta)).toContain('What does the storm keep them from?')
  })
})

describe('the other defaults', () => {
  it('gives New chapter the part’s chapter template, then the book’s', async () => {
    const v = await harbourBook()
    const part = await v.createFolder(v.manuscript.id, 'Part 1', undefined, { part: true })
    expect(defaultChapterTemplate(v, part.id)).toEqual({ id: 'harbour-chapter', from: 'book' })
    await setFolderTemplate(v, part.id, 'chapter', 'reveal-chapter')
    expect(defaultChapterTemplate(v, part.id)).toMatchObject({
      id: 'reveal-chapter',
      from: 'folder',
    })
    expect(defaultChapterTemplate(v, v.manuscript.id)).toMatchObject({ id: 'harbour-chapter' })
  })

  it('gives New entry the role’s, then the kind’s, then the plain entry', async () => {
    const v = await harbourBook()
    const own = await ownTemplates(v.fs, 'en')
    await setTemplateDefault(v, { kind: 'role', role: 'supporting' }, 'romance-lead')
    expect(defaultEntryTemplate(v, 'character', 'supporting', own).id).toBe('romance-lead')
    expect(defaultEntryTemplate(v, 'character', 'mentioned', own).id).toBe('keeper')
    expect(defaultEntryTemplate(v, 'place', undefined, own)).toEqual({ id: null, from: 'plain' })
    // A role's plain entry is the plain entry, not the kind's default.
    await setTemplateDefault(v, { kind: 'role', role: 'lead' }, null)
    expect(defaultEntryTemplate(v, 'character', 'lead', own)).toEqual({ id: null, from: 'book' })
    await clearTemplateDefault(v, { kind: 'role', role: 'lead' })
    expect(defaultEntryTemplate(v, 'character', 'lead', own).id).toBe('keeper')
  })

  it('removes a template in every language the book keeps it in', async () => {
    const v = await harbourBook()
    // A book made from Shiro's templates holds each one in English, French, German and Spanish.
    const english = await v.fs.read('Templates/Scenes/storm.md')
    await v.fs.write('Templates/Scenes/storm.de.md', english.replace(/^name: .*$/m, 'name: Sturm'))
    await v.fs.write('Templates/Scenes/storm.es.md', english)
    await removeOwnTemplate(v, 'scene', 'storm')
    for (const l of ['md', 'fr.md', 'de.md', 'es.md'])
      expect(await v.fs.exists(`Templates/Scenes/storm.${l}`)).toBe(false)
    // Left behind, the German file was the template again, in German, in an English book.
    expect((await ownTemplates(v.fs, 'en')).some((t) => t.id === 'storm')).toBe(false)
  })

  it('gives New note the book’s note template', async () => {
    const v = await harbourBook()
    expect(defaultNoteTemplate(v)).toEqual({ id: null, from: 'book' })
    await setTemplateDefault(v, { kind: 'note' }, 'tide-table')
    expect(defaultNoteTemplate(v, await ownTemplates(v.fs, 'en')).id).toBe('tide-table')
    expect((await projectFile(v)).template_defaults).toMatchObject({ note: 'tide-table' })
  })

  it('are cleared when the template they name is removed from the book', async () => {
    const v = await harbourBook()
    const chapter = v.manuscript.children[0]!
    await setFolderTemplate(v, chapter.id, 'scene', 'storm')
    const removed = await removeOwnTemplate(v, 'scene', 'storm')
    expect(removed).toEqual({ defaults: [{ kind: 'scene' }], folders: [chapter.id] })
    expect(await v.fs.exists('Templates/Scenes/storm.md')).toBe(false)
    expect(await v.fs.exists('Templates/Scenes/storm.fr.md')).toBe(false)
    expect(templateDefaultsOf(v.project).scene).toBeUndefined()
    expect(v.node(chapter.id)!.meta.template).toBeUndefined()
    expect((await sceneDefaults(v, chapter.id)).template).toBeNull()
    // Both languages wait in the trash as one item, for the writer to restore.
    const trashed = Object.values(await readTrashLog(v.fs))
    expect(trashed).toHaveLength(1)
    expect(trashed[0]!.from).toBe('Templates/Scenes/storm.md')
    expect(trashed[0]!.files?.map((f) => f.from)).toEqual(['Templates/Scenes/storm.fr.md'])
    await removeOwnTemplate(v, 'entry', 'keeper')
    expect(await projectFile(v)).toMatchObject({
      template_defaults: { chapter: 'harbour-chapter', note: null },
    })
    expect(templateDefaultsOf(v.project).entry).toBeUndefined()
    expect(templateDefaultsOf(v.project).role).toBeUndefined()
  })
})

describe('Add from a template', () => {
  const add = async (v: Vault, t: BookTemplate = harbour()) => ({
    seen: await templateAdditions(v, t),
    made: await addFromTemplate(v, { template: t }),
  })

  it('copies the subtemplates the book does not have, by id, and offers the defaults', async () => {
    const v = await blank()
    await v.fs.mkdir('Templates/Scenes')
    await v.fs.write('Templates/Scenes/storm.md', '---\ntemplate: scene\nname: My storm\n---\n')
    await setTemplateDefault(v, { kind: 'scene' }, null)
    const { seen, made } = await add(v)
    expect(seen.templates.map((t) => `${t.kind}:${t.id}`).sort()).toEqual([
      'chapter:harbour-chapter',
      'entry:keeper',
      'entry:romance-lead',
      'note:premise',
      'note:tide-table',
      'scene:letter',
      'scene:meet-cute',
    ])
    expect(made.templates).toEqual(seen.templates)
    // The writer's own storm stays; the rest come in both languages.
    expect(await v.fs.read('Templates/Scenes/storm.md')).toContain('My storm')
    expect(await v.fs.exists('Templates/Scenes/storm.fr.md')).toBe(false)
    expect(await v.fs.exists('Templates/World/keeper.fr.md')).toBe(true)
    // The book's own default is kept and not offered again; the others are offered, not saved.
    expect(seen.defaults).toEqual({
      chapter: 'harbour-chapter',
      note: null,
      entry: { character: 'keeper' },
      role: { lead: 'keeper' },
    })
    expect(templateDefaultsOf(v.project)).toEqual({ scene: null })
  })

  it('has nothing more to copy once it has them', async () => {
    const v = await harbourBook()
    const again = await templateAdditions(v, harbour())
    expect(again.templates).toEqual([])
    expect(again.defaults).toEqual({})
  })
})
