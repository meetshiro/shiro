import { createPinia, setActivePinia } from 'pinia'
import { parseFile } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import { createApp } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import { createShiroI18n } from '../src/i18n'
import { usePluginsStore } from '../src/stores/plugins'
import { useTemplateEditStore } from '../src/stores/templateEdit'
import { useWorkspaceStore } from '../src/stores/workspace'

// Edit template as a book (docs/templates/README.md, “Edit template”) and Save project as template
// over a template in two languages: the other language stays, the version goes up, and the book it
// was edited as is never one of the writer's.

const head = (lines: string[]) => `---\n${lines.join('\n')}\n---\n`
const TIDES: Record<string, string> = {
  'tides/template.md': head([
    'template: book',
    "name: 'Tides'",
    'fiction: true',
    'start: chapters',
  ]),
  'tides/template.fr.md': head([
    'template: book',
    "name: 'Marées'",
    'fiction: true',
    'start: chapters',
  ]),
  'tides/binder.yaml':
    "chapters:\n  - title: 'Low water'\n    scenes:\n      - 'The flats'\nnotes:\n  - { title: 'Premise', slot: note.premise }\n",
  'tides/binder.fr.yaml':
    "chapters:\n  - title: 'Marée basse'\n    scenes:\n      - 'Les vasières'\nnotes:\n  - { title: 'Prémisse', slot: note.premise }\n",
}
const words = {
  role: {
    lead: 'Lead {n}',
    supporting: 'Supporting {n}',
    mentioned: 'Mentioned {n}',
    new: 'New {n}',
  },
  pov: { question: 'Points of view', one: 'One', turns: 'In turn' },
}
const starter = { chapter: 'Chapter 1', scene: 'Scene 1' }

async function setup() {
  localStorage.clear()
  const backend = new MemoryBackend({
    p1: {
      '.shiro/project.json': JSON.stringify({ id: 'p1', title: 'Salt', language: 'en', schema: 1 }),
    },
  })
  const app = createApp({})
  app.provide(BackendKey, backend)
  const pinia = createPinia()
  app.use(pinia)
  app.use(createShiroI18n('en'))
  setActivePinia(pinia)
  const workspace = app.runWithContext(() => useWorkspaceStore())
  const plugins = app.runWithContext(() => usePluginsStore())
  const edit = app.runWithContext(() => useTemplateEditStore())
  await workspace.refresh()
  await plugins.changeTemplates({
    put: [
      {
        manifest: {
          id: 'my.templates.tides',
          name: 'Tides',
          version: '1.0.0',
          description: 'A book template.',
          author: 'Me',
          repository: 'https://meetshiro.com',
          permissions: [],
          templates: ['tides'],
          contributes: {},
        },
        files: TIDES,
      },
    ],
    remove: [],
  })
  const tides = () => plugins.installed.find((p) => p.manifest.id === 'my.templates.tides')!
  return { backend, workspace, plugins, edit, tides }
}

describe('Save project as template over a template in two languages', () => {
  it('keeps the other language, and the version goes up', async () => {
    const { plugins, tides } = await setup()
    // Saved again from an English book, with a chapter renamed.
    await plugins.saveProjectTemplate(
      { id: 'tides', name: 'Tides' },
      {
        'template.md': TIDES['tides/template.md']!,
        'binder.yaml': TIDES['tides/binder.yaml']!.replace('Low water', 'Slack water'),
      },
      {},
      { language: 'en', madeFrom: true },
    )
    const files = tides().files
    expect(files['tides/binder.yaml']).toContain('Slack water')
    expect(parseFile(files['tides/template.fr.md'] ?? '').data.name).toBe('Marées')
    expect(files['tides/binder.fr.yaml']).toBe(TIDES['tides/binder.fr.yaml'])
    expect(tides().manifest.version).toBe('1.0.1')
  })
})

describe('Edit template', () => {
  it('opens the template as a book in memory, saves back to it, and leaves nothing behind', async () => {
    const { backend, workspace, edit, tides } = await setup()
    const listed = (await backend.list()).map((p) => p.id)
    const id = await edit.start('tides', 'en', starter)
    expect(id).toBe('template-edit-tides')
    expect(await workspace.open(id!)).toBe(true)
    expect(edit.active).toBe(true)
    const v = workspace.vault!
    expect(v.scenes().map((s) => s.title)).toEqual(['The flats'])
    // It is no book of the writer's.
    expect(workspace.projects.map((p) => p.id)).not.toContain(id)
    expect((await backend.list()).map((p) => p.id)).toEqual(listed)
    expect(await edit.changed()).toBe(false)

    await v.rename(v.scenes()[0]!.id, 'The sands')
    expect(await edit.changed()).toBe(true)
    const saved = await edit.save(words)
    expect(saved).toEqual({ name: 'Tides', text: [], prompted: [] })
    expect(await edit.changed()).toBe(false)
    expect(tides().manifest.version).toBe('1.0.1')
    expect(tides().files['tides/binder.yaml']).toContain('The sands')
    expect(tides().files['tides/binder.fr.yaml']).toContain('Les vasières')
    expect(parseFile(tides().files['tides/template.md']!).data).toMatchObject({
      name: 'Tides',
      start: 'chapters',
    })

    edit.stop()
    expect(workspace.vault).toBeNull()
    expect(workspace.temporary).toBeNull()
    expect(await workspace.open(id!)).toBe(false)
    expect((await backend.list()).map((p) => p.id)).toEqual(listed)
  })

  it('opens only a template of the writer’s', async () => {
    const { edit } = await setup()
    expect(await edit.start('romance', 'en', starter)).toBeNull()
  })
})
