import { MemoryFs, Vault } from '@shiro/core'
import { flushPromises } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { describe, expect, it } from 'vitest'
import { BackendKey } from '../src/backend/types'
import { MemoryBackend } from '../src/backend/memory'
import { templatePlaces } from '../src/components/write/slashCommands'
import { useTemplatesStore } from '../src/stores/templates'
import { useWorkspaceStore } from '../src/stores/workspace'

// The two groups every template menu shows, and the defaults they mark (docs/templates/README.md,
// “Template menus” and “Defaults”), read in one place: the templates store.

const scene = (name: string) => `---
template: scene
name: ${name}
---

> What happens?
`

async function book(files: Record<string, string>, project: Record<string, unknown> = {}) {
  const fs = new MemoryFs({
    '.shiro/project.json': JSON.stringify({
      id: 'P',
      title: 'Salt',
      language: 'en',
      schema: 1,
      genre: 'romance',
      ...project,
    }),
    ...files,
  })
  const pinia = createPinia()
  const app = createApp({})
  app.provide(BackendKey, new MemoryBackend({}))
  app.use(pinia)
  const workspace = app.runWithContext(() => useWorkspaceStore())
  const templates = app.runWithContext(() => useTemplatesStore())
  const v = await Vault.open(fs)
  workspace.vault = v
  workspace.currentId = 'P'
  const own = Object.keys(files).filter((f) => f.startsWith('Templates/')).length
  for (let i = 0; i < 50; i++) {
    await flushPromises()
    if (templates.available.filter((x) => x.where === 'own').length === own) break
    await new Promise((r) => setTimeout(r, 5))
  }
  return { v, workspace, templates }
}

const ids = (list: { id: string }[]) => list.map((x) => x.id)

describe('template menus', () => {
  it('shows This book, the default first and marked, and More templates folded', async () => {
    const { templates } = await book(
      {
        'Templates/Scenes/arrival.md': scene('Arrival'),
        'Templates/Scenes/the-storm.md': scene('The storm'),
      },
      { template_defaults: { scene: 'the-storm' } },
    )
    const g = templates.sceneGroups()
    expect(ids(g.book)).toEqual(['the-storm', 'arrival'])
    expect(g.defaultId).toBe('the-storm')
    expect(g.open).toBe(false)
    // Shiro's own, which name no genre, are under More templates; none of the book's is.
    expect(ids(g.more)).toContain('letter')
    expect(ids(g.more)).not.toContain('arrival')
    expect(g.more.every((x) => x.where !== 'own')).toBe(true)
  })

  it('opens More templates in a book with no templates of its own', async () => {
    const { templates } = await book({}, { genre: undefined })
    const g = templates.sceneGroups()
    expect(g.book).toEqual([])
    expect(g.defaultId).toBeNull()
    expect(g.open).toBe(true)
    expect(ids(g.more)).toContain('letter')
    expect(templates.noteGroups().open).toBe(true)
  })

  it('takes a template from More templates into This book', async () => {
    const { v, templates } = await book({ 'Templates/Scenes/arrival.md': scene('Arrival') })
    const letter = templates.sceneGroups().more.find((x) => x.id === 'letter')!
    const copy = await templates.take(letter)
    expect(copy.where).toBe('own')
    expect(await v.fs.exists('Templates/Scenes/letter.md')).toBe(true)
    expect(await v.fs.exists('Templates/Scenes/letter.fr.md')).toBe(true)
    const g = templates.sceneGroups()
    expect(ids(g.book)).toContain('letter')
    expect(ids(g.more)).not.toContain('letter')
    // The book's own is used as it is.
    expect(await templates.take(copy)).toBe(copy)
  })

  it('marks a folder’s choice as the default there, the deepest folder winning', async () => {
    const { v, templates } = await book(
      {
        'Templates/Scenes/arrival.md': scene('Arrival'),
        'Templates/Scenes/the-storm.md': scene('The storm'),
      },
      { template_defaults: { scene: 'arrival' } },
    )
    const part = await v.createFolder(v.manuscript.id, 'Part One', undefined, { part: true })
    const chapter = await v.createFolder(part.id, 'Chapter 1')
    expect(templates.sceneGroups(chapter.id).defaultId).toBe('arrival')
    expect(ids(templates.ownScenes)).toEqual(['arrival', 'the-storm'])

    await templates.setFolderScene(part.id, 'the-storm')
    expect(templates.folderScene(part.id)).toBe('the-storm')
    expect(templates.sceneGroups(chapter.id).defaultId).toBe('the-storm')
    await templates.setFolderScene(chapter.id, 'arrival')
    expect(templates.sceneGroups(chapter.id).defaultId).toBe('arrival')

    // The book's default clears the folder's choice: the folder above decides again.
    await templates.setFolderScene(chapter.id, null)
    expect(templates.folderScene(chapter.id)).toBeNull()
    expect(templates.sceneGroups(chapter.id).defaultId).toBe('the-storm')
  })

  it('gives New note and New entry the book’s default of their own', async () => {
    const { templates } = await book(
      {
        'Templates/Notes/log.md': `---\ntemplate: note\nname: Log\n---\n\n> What changed?\n`,
        'Templates/World/lead.md': `---\ntemplate: entry\nname: Lead\nkind: character\nfields:\n  wound: What hurt them?\n---\n`,
      },
      { template_defaults: { note: 'log', entry: { character: 'lead' } } },
    )
    expect(templates.defaultNote()?.id).toBe('log')
    expect(templates.defaultEntry('character')?.id).toBe('lead')
    expect(templates.defaultEntry('place')).toBeNull()
    expect(templates.entryGroups('character').defaultId).toBe('lead')
  })
})

describe('template places in the slash menu', () => {
  const g = {
    book: [{ id: 'arrival' }, { id: 'storm' }],
    more: [{ id: 'letter' }],
    elsewhere: [{ id: 'the-body' }],
    defaultId: 'arrival',
    open: false,
  }
  it('folds More templates into a family of its own, other genres only found by typing', () => {
    expect(templatePlaces(g)).toEqual([
      { template: { id: 'arrival' }, group: 'book', family: 'template', isDefault: true },
      { template: { id: 'storm' }, group: 'book', family: 'template', isDefault: false },
      { template: { id: 'letter' }, group: 'more', family: 'more-templates', isDefault: false },
      {
        template: { id: 'the-body' },
        group: 'elsewhere',
        family: 'more-templates',
        isDefault: false,
      },
    ])
  })
  it('lists More templates as the Template family while This book is empty', () => {
    const places = templatePlaces({ ...g, book: [], defaultId: null, open: true })
    expect(places.map((p) => p.family)).toEqual(['template', 'template'])
  })
})
