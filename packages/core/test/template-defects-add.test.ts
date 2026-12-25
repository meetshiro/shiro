import { describe, expect, it } from 'vitest'
import {
  addFromTemplate,
  applyBookTemplate,
  applyWhatsNew,
  createChapterFromTemplate,
  MemoryFs,
  parseBookTemplate,
  readOwnTemplates,
  Vault,
  whatsNew,
  World,
  notebookRoot,
  type BookTemplate,
  type ChapterTemplate,
} from '../src'
import { HARBOUR } from './fixtures/subtemplates'

const starter = { chapter: 'Chapter 1', scene: 'Scene 1' }
function tpl(edit: (f: Record<string, string>) => void = () => {}): BookTemplate {
  const files = { ...HARBOUR }
  edit(files)
  const r = parseBookTemplate(files, 'harbour', 'en')
  if (!r.template) throw new Error(r.problems.join('; '))
  return r.template
}
async function blank() {
  return Vault.create(new MemoryFs(), {
    title: 'Low Water',
    book: { genre: 'romance', fiction: true, shape: 'book', format: 'prose' },
    language: 'en',
  })
}
async function made(t: BookTemplate) {
  const v = await blank()
  await applyBookTemplate(v, {
    template: t,
    book: null,
    scene: null,
    target: 80000,
    start: 'chapters',
    starter,
    answers: {},
  })
  return v
}

describe('Add from a template, known defects (templates-review)', () => {
  it('A: Add from a template twice duplicates a cast member with no slot', async () => {
    const t = tpl((f) => {
      f['binder.yaml'] = f['binder.yaml']! + '  - { name: Old Tom, role: supporting }\n'
    })
    const v = await blank()
    await addFromTemplate(v, { template: t })
    await addFromTemplate(v, { template: t })
    const w = await World.open(v.fs, notebookRoot(v.project))
    const names = w.list().map((e) => e.name)
    expect(names.filter((n) => n.startsWith('Old Tom')).length).toBe(1)
  })

  it('A2: a cast member named as an entry the book has (another case, no accent) is that entry', async () => {
    const t = tpl((f) => {
      f['binder.yaml'] = f['binder.yaml']! + '  - { name: Zoé, role: supporting }\n'
    })
    const v = await blank()
    const w = await World.open(v.fs, notebookRoot(v.project))
    const lead = await w.create('character', 'lead 1', {})
    await w.update(lead.id, {}, 'I wrote this.\n')
    await w.create('character', 'Zoe', {})
    await addFromTemplate(v, { template: t, world: w })
    const names = w.list().map((e) => e.name)
    expect(names.filter((n) => /^lead 1/i.test(n))).toEqual(['lead 1'])
    expect(names.filter((n) => /^zo/i.test(n))).toEqual(['Zoe'])
    // It takes the role's slot, keeps its page, and its row names it.
    expect(w.find('lead 1')?.data.slot).toBe('cast.lead-1')
    expect(w.find('lead 1')?.body).toBe('I wrote this.\n')
    expect((v.project.cast as { entry: string }[]).map((c) => c.entry)).toEqual(
      expect.arrayContaining(['lead 1', 'Zoe']),
    )
  })

  it('B: Add from a template leaves {{cast.x}} raw in a note title', async () => {
    const t = tpl((f) => {
      f['binder.yaml'] = f['binder.yaml']!.replace(
        'notes:\n',
        'notes:\n  - { title: "{{cast.lead-1}}\'s log", slot: note.log }\n',
      )
    })
    const v = await blank()
    await addFromTemplate(v, { template: t })
    const titles = v.notes.children.map((n) => n.title)
    expect(titles.some((x) => x.includes('{{'))).toBe(false)
  })

  it('C: a binder synopsis fills the book’s variables, and an unknown one is a problem', async () => {
    const files = { ...HARBOUR }
    files['binder.yaml'] = files['binder.yaml']!.replace(
      '{ title: The letter, template: letter }',
      "{ title: The letter, template: letter, synopsis: 'Back in {{book.title}} on {{date}} {{nonsense}}' }",
    )
    const r = parseBookTemplate(files, 'harbour', 'en')
    // Refused in the app and the gallery (fix 10).
    expect(r.problems).toContainEqual(expect.stringMatching(/^binder\.yaml: Only /))
    const v = await made(r.template!)
    const s = v.manuscript.children[0]!.children[0]!
    expect(String(s.meta.synopsis)).toMatch(/^Back in Low Water on \d{1,2} \w+ \d{4}/)
    expect(String(s.meta.synopsis)).not.toContain('{{book.title}}')
  })

  it('D: a chapter template note keeps no template', async () => {
    const v = await made(tpl())
    const own = (await readOwnTemplates(v.fs, 'en')).templates
    const ch = own.find(
      (x) => x.kind === 'chapter' && x.id === 'harbour-chapter',
    ) as ChapterTemplate
    const r = await createChapterFromTemplate(v, ch, { parentId: v.manuscript.id })
    expect(r.notes[0]!.meta.template).toBe('tide-table')
  })

  it('E: What’s new copy is offered again once applied (template gains a French file)', async () => {
    const v1 = tpl((f) => {
      f['template.md'] = f['template.md']!.replace(
        'name: Harbour\n',
        "name: Harbour\nversion: '1.0'\n",
      )
      delete f['scenes/storm.fr.md']
    })
    const v = await made(v1)
    // the writer edits storm
    const p = 'Templates/Scenes/storm.md'
    await v.fs.write(p, (await v.fs.read(p)) + '\n> My own question?\n')
    const v2 = tpl((f) => {
      f['template.md'] = f['template.md']!.replace(
        'name: Harbour\n',
        "name: Harbour\nversion: '1.1'\n",
      )
      f['scenes/storm.md'] = f['scenes/storm.md']! + '\n> New in 1.1?\n'
      f['binder.yaml'] = f['binder.yaml']!.replace(
        '  - { title: Premise, template: premise }\n',
        '  - { title: Premise, template: premise }\n  - { title: Charts }\n',
      )
    })
    await whatsNew(v, v2)
    const copyName = (n: string) => `${n} (new version)`
    await applyWhatsNew(v, v2, { ids: ['copy:scene:storm'], copyName })
    const n2 = await whatsNew(v, v2)
    await applyWhatsNew(v, v2, { ids: ['copy:scene:storm'], copyName })
    expect(n2?.items.map((i) => i.id)).not.toContain('copy:scene:storm')
  })
})
