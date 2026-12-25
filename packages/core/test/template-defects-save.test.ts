import { describe, expect, it } from 'vitest'
import {
  addFromTemplate,
  applyBookTemplate,
  bookTemplateFiles,
  createChapterFromTemplate,
  MemoryFs,
  parseBookTemplate,
  readOwnTemplates,
  Vault,
  type BookTemplate,
  type ChapterTemplate,
} from '../src'
import { HARBOUR } from './fixtures/subtemplates'
import { everything, words, library } from './fixtures/save-template'

const starter = { chapter: 'Chapter 1', scene: 'Scene 1' }
function tpl(edit: (f: Record<string, string>) => void = () => {}): BookTemplate {
  const files = { ...HARBOUR }
  edit(files)
  const r = parseBookTemplate(files, 'harbour', 'en')
  if (!r.template) throw new Error(r.problems.join('; '))
  return r.template
}
async function made(t: BookTemplate) {
  const v = await Vault.create(new MemoryFs(), {
    title: 'Low Water',
    book: { genre: 'romance', fiction: true, shape: 'book', format: 'prose' },
    language: 'en',
  })
  await applyBookTemplate(v, {
    template: t,
    book: null,
    scene: null,
    target: 80000,
    start: 'chapters',
    starter,
    answers: {},
    available: library('en'),
  })
  return v
}

describe('Save project as template, known defects (templates-review)', () => {
  it('M: a renamed note with no slot comes again on Add from a template', async () => {
    const t = tpl()
    const v = await made(t)
    const premise = v.notes.children.find((n) => n.title === 'Premise')!
    await v.rename(premise.id, 'What it is about')
    await addFromTemplate(v, { template: t, available: library('en') })
    const titles = v.notes.children.map((n) => n.title)
    expect(titles).not.toContain('Premise')
  })

  it('P: typed field stored the same way and once', async () => {
    const t = tpl((f) => {
      f['entries/keeper.md'] = f['entries/keeper.md']!.replace(
        'fields:\n',
        "fields:\n  mood: { type: list, options: [calm, wild], prompt: 'How is the sea?' }\n",
      )
    })
    const a = await made(t)
    const b = await Vault.create(new MemoryFs(), { title: 'X', language: 'en' })
    await addFromTemplate(b, { template: t, available: library('en') })
    await addFromTemplate(b, { template: t, available: library('en') })
    expect(b.project.fields?.filter((f) => f.key === 'mood').length).toBe(1)
    expect(b.project.fields).toEqual(a.project.fields)
  })

  it('R: save project as template keeps a chapter-template note’s template', async () => {
    const v = await made(tpl())
    const own = (await readOwnTemplates(v.fs, 'en')).templates
    const ch = own.find(
      (x) => x.kind === 'chapter' && x.id === 'harbour-chapter',
    ) as ChapterTemplate
    await createChapterFromTemplate(v, ch, { parentId: v.manuscript.id })
    const out = await bookTemplateFiles(v, { id: 'saved', name: 'Saved' }, everything, words, null)
    expect(out.files['binder.yaml']).toMatch(/Loose ends.*template: tide-table/)
  })

  it('S: scene templates of the binder survive Save project as template', async () => {
    const v = await made(tpl())
    const out = await bookTemplateFiles(v, { id: 'saved', name: 'Saved' }, everything, words, null)
    expect(out.files['binder.yaml']).toMatch(/The letter.*template: letter/)
  })
})
