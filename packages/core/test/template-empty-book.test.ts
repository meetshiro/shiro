import { describe, expect, it } from 'vitest'
import {
  addFromTemplate,
  builtinTemplates,
  listTrash,
  MemoryFs,
  notebookRoot,
  templateAdditions,
  templateStructures,
  Vault,
  World,
  type BookTemplate,
} from '../src'

// Add from a template on an empty book makes the book from the template (docs/templates/README.md,
// “Add from a template”); on a book with anything of the writer's, it adds. What counts as the
// writer's.

const starter = { chapter: 'Chapter 1', scene: 'Scene 1' }
const template = (id: string) => builtinTemplates('en').find((t) => t.id === id) as BookTemplate

async function blank(genre = 'romance') {
  return Vault.create(new MemoryFs(), {
    title: 'Low Water',
    book: { genre, fiction: true, shape: 'book', format: 'prose' },
    language: 'en',
    start: true,
    starter,
  })
}
async function add(v: Vault, t: BookTemplate) {
  const { book, scene } = templateStructures(t, 'en')
  const world = await World.open(v.fs, notebookRoot(v.project))
  const seen = await templateAdditions(v, t, {}, world, book)
  await addFromTemplate(v, { template: t, book, scene, world })
  return { seen, world }
}
const titles = (v: Vault) => v.scenes().map((s) => s.title)

describe('an empty book', () => {
  it('is made from the template, its starter chapter in the trash where Undo finds it', async () => {
    const v = await blank()
    const { seen } = await add(v, template('romance'))
    expect(seen.makes).toBe(true)
    expect(titles(v)).not.toEqual([starter.scene])
    expect(v.project.template).toBe('romance')
    expect((await listTrash(v.fs)).map((i) => i.title)).toEqual([starter.chapter])
  })
})

describe('an empty book of another kind', () => {
  it('becomes the kind of book the template makes: a blank prose book takes Feature film’s format', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Low Water',
      type: 'novel',
      language: 'en',
      start: true,
      starter,
    })
    expect(v.project.format ?? 'prose').toBe('prose')
    const { seen } = await add(v, template('feature-film'))
    expect(seen.makes).toBe(true)
    expect(v.project.format).toBe('screenplay')
    expect(v.project.genre).toBe(template('feature-film').genre)
  })
})

describe('a book with something of the writer’s in it', () => {
  it('keeps its binder when it has labels of its own', async () => {
    const v = await blank()
    await v.saveProject({ labels: [{ name: 'Later', color: 'ochre' }] })
    const { seen } = await add(v, template('romance'))
    expect(seen.makes).toBe(false)
    expect(titles(v)).toEqual([starter.scene])
  })

  it('keeps its binder and its own scene template', async () => {
    const v = await blank()
    await v.fs.mkdir('Templates/Scenes')
    await v.fs.write(
      'Templates/Scenes/meet-cute.md',
      '---\ntemplate: scene\nname: My meet cute\n---\n',
    )
    const { seen } = await add(v, template('romance'))
    expect(seen.makes).toBe(false)
    expect(titles(v)).toEqual([starter.scene])
    expect(await v.fs.read('Templates/Scenes/meet-cute.md')).toContain('My meet cute')
  })

  it('does not make a second lead when its World has the cast already, as a series’ shared one does', async () => {
    const v = await blank()
    const world = await World.open(v.fs, notebookRoot(v.project))
    await world.create('character', 'Nell', { slot: 'cast.lead-1' })
    const { seen } = await add(v, template('romance'))
    expect(seen.makes).toBe(false)
    const leads = (await World.open(v.fs, notebookRoot(v.project)))
      .list()
      .filter((e) => e.data.slot === 'cast.lead-1')
    expect(leads.map((e) => e.name)).toEqual(['Nell'])
  })

  it('keeps the edition Publish opens on, when the book chose one', async () => {
    const v = await blank()
    await v.saveScene(v.scenes()[0]!.id, 'INT. KITCHEN - NIGHT\n')
    await v.saveProject({ publish: { preset: 'manuscript' } })
    await add(v, template('feature-film'))
    expect((v.project.publish as { preset?: string }).preset).toBe('manuscript')
  })
})

describe('a copy of what a template made', () => {
  it('a split scene’s new part and a duplicated entry leave the template’s slot to the original', async () => {
    const v = await blank()
    await add(v, template('romance'))
    const kiss = v.scenes().find((s) => s.meta.slot === 'beat.first-kiss')!
    await v.saveScene(kiss.id, 'They kiss.\n\n***\n\nThen they don’t.\n')
    const { splitScene } = await import('../src')
    await splitScene(v, kiss.id, 'They kiss.\n', 'Then they don’t.\n', {
      title: 'After',
      snapshot: 'Before',
    })
    expect(v.scenes().filter((s) => s.meta.slot === 'beat.first-kiss')).toHaveLength(1)
    const world = await World.open(v.fs, notebookRoot(v.project))
    const lead = world.list().find((e) => e.data.slot === 'cast.lead-1')!
    await world.duplicate(lead.id, `${lead.name} (copy)`)
    expect(world.list().filter((e) => e.data.slot === 'cast.lead-1')).toHaveLength(1)
  })
})
