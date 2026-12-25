import {
  FOLDER_ID_FILE,
  MemoryFs,
  serializeCanvas,
  Vault,
  World,
  type ProjectAccess,
} from '@shiro/core'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createApp, type Component } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { describe, expect, it } from 'vitest'
import { BackendKey } from '../src/backend/types'
import { MemoryBackend } from '../src/backend/memory'
import BoardGrid from '../src/components/board/BoardGrid.vue'
import BoardHeader from '../src/components/board/BoardHeader.vue'
import CanvasCommit from '../src/components/whiteboard/CanvasCommit.vue'
import WhiteboardCanvas from '../src/components/whiteboard/WhiteboardCanvas.vue'
import SceneDetailsPanel from '../src/components/board/SceneDetailsPanel.vue'
import { createShiroI18n } from '../src/i18n'
import { useWorkspaceStore } from '../src/stores/workspace'
import BoardLens from '../src/views/lenses/BoardLens.vue'

// The Board as each collaborator role sees it: a viewer looks, a chapter co-author changes their
// chapter only, and a whiteboard, the book's own file, needs the book's role.

const scene = (id: string) => `---\nid: ${id}\ntype: scene\nsynopsis: About ${id}\n---\n\nText.\n`
const card = (id: string, file: string, x: number) => ({
  id,
  type: 'file',
  file,
  shiroId: id.toUpperCase(),
  x,
  y: 0,
  width: 240,
  height: 140,
})

async function board(component: Component, access: ProjectAccess, props = {}) {
  const fs = new MemoryFs({
    '.shiro/project.json': JSON.stringify({
      id: 'P',
      title: 'Salt',
      extensions: ['people', 'places', 'timeline'],
      language: 'en',
      schema: 1,
    }),
    [`Manuscript/01 One/${FOLDER_ID_FILE}`]: '{"id":"one"}',
    'Manuscript/01 One/01 Flats.md': scene('A'),
    [`Manuscript/02 Two/${FOLDER_ID_FILE}`]: '{"id":"two"}',
    'Manuscript/02 Two/01 Storm.md': scene('B'),
    'World/Whiteboards/Plot.md': '---\nid: W\ntype: whiteboard\ncanvas: Plot.canvas\n---\n',
    [BOARD]: serializeCanvas({
      nodes: [
        card('a', 'Manuscript/01 One/01 Flats.md', 0) as never,
        card('b', 'Manuscript/02 Two/01 Storm.md', 400) as never,
      ],
      edges: [],
    }),
  })
  const before = await fs.read(BOARD)
  const pinia = createPinia()
  const backend = new MemoryBackend({})
  // A cloud project where the writer has this role.
  Object.assign(backend, { cloud: { access: () => access, state: { account: null } } })
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(pinia)
  const workspace = app.runWithContext(() => useWorkspaceStore())
  workspace.vault = await Vault.open(fs)
  workspace.world = await World.open(fs, 'World')
  workspace.currentId = 'P'
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/p/:projectId/:lens', name: 'lens', component: { template: '<div />' } }],
  })
  const w = mount(component, {
    props: component === WhiteboardCanvas ? { entry: workspace.world.get('W'), ...props } : props,
    attachTo: document.body,
    global: {
      plugins: [pinia, createShiroI18n('en'), router],
      provide: { [BackendKey]: backend },
    },
  })
  await flushPromises()
  return { w, fs, before, workspace }
}

const BOARD = 'World/Whiteboards/Plot.canvas'

describe('a whiteboard by role', () => {
  it('lets a viewer look, open and move around, and change nothing', async () => {
    const { w, fs, before } = await board(WhiteboardCanvas, { role: 'viewer' })
    expect(w.find('[data-testid="canvas-view-only"]').text()).toBe(
      'Your role lets you look at this whiteboard, not change it.',
    )
    const buttons = w.findAll('.toolbar button').map((b) => b.attributes('aria-label') ?? b.text())
    expect(buttons).toEqual(['Zoom out', 'Zoom in', 'Fit to screen'])
    const flats = w.get('[data-node="a"]')
    expect(flats.attributes('aria-label')).toMatch(/^Flats, scene 1 of chapter 1\./)
    expect(flats.find('.link-dot').exists()).toBe(false)
    expect(flats.find('.resize').exists()).toBe(false)
    await flats.trigger('keydown', { key: 'ArrowRight' })
    await flats.trigger('keydown', { key: 'Delete' })
    await flushPromises()
    await new Promise((r) => setTimeout(r, 450))
    expect(w.findAll('[data-node]')).toHaveLength(2)
    expect(await fs.read(BOARD)).toBe(before)
    w.unmount()
  })

  it('lets a commenter and an editor of the book look only, too', async () => {
    for (const role of ['commenter', 'editor'] as const) {
      const { w } = await board(WhiteboardCanvas, { role })
      expect(w.find('[data-testid="canvas-view-only"]').exists()).toBe(true)
      w.unmount()
    }
  })

  it('lets a co-author of the book change it', async () => {
    const { w, fs, before } = await board(WhiteboardCanvas, { role: 'coauthor' })
    expect(w.find('[data-testid="canvas-view-only"]').exists()).toBe(false)
    expect(w.findAll('.toolbar button').some((b) => b.text() === 'Note')).toBe(true)
    await w.get('[data-node="a"]').trigger('keydown', { key: 'ArrowRight' })
    await new Promise((r) => setTimeout(r, 450))
    await flushPromises()
    expect(await fs.read(BOARD)).not.toBe(before)
    w.unmount()
  })

  it('keeps a whiteboard from a co-author of one chapter: it is the book’s', async () => {
    const { w } = await board(WhiteboardCanvas, { role: 'viewer', chapters: { two: 'coauthor' } })
    expect(w.find('[data-testid="canvas-view-only"]').exists()).toBe(true)
    w.unmount()
  })
})

describe('committing a whiteboard by chapter', () => {
  // Storm before Flats: each scene takes the other's place, in the other chapter.
  const swapped = {
    nodes: [
      card('b', 'Manuscript/02 Two/01 Storm.md', 0) as never,
      card('a', 'Manuscript/01 One/01 Flats.md', 400) as never,
    ],
    edges: [],
  }
  const commit = async (mayReorder: (path: string) => boolean) => {
    const r = await board(
      CanvasCommit,
      { role: 'coauthor', chapters: { one: 'viewer' } },
      {
        open: false,
        canvas: swapped,
        scope: null,
        mayReorder,
        mayCreate: true,
      },
    )
    await r.w.setProps({ scope: { vault: r.workspace.vault! }, open: true })
    await flushPromises()
    const dialog = document.body.querySelector('.shiro-dialog')!
    const button = [...dialog.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Commit',
    )!
    return { ...r, dialog, button }
  }
  it('names the chapters the writer may not reorder, and holds the commit', async () => {
    const { w, dialog, button } = await commit((path) => !path.includes('One'))
    expect(dialog.textContent).toContain('2 scenes move.')
    expect(dialog.querySelector('[role="alert"]')!.textContent!.trim()).toBe(
      'Your role does not let you reorder One.',
    )
    expect(button.disabled).toBe(true)
    w.unmount()
  })
  it('lets the commit through when every chapter it changes is the writer’s', async () => {
    const { w, dialog, button } = await commit(() => true)
    expect(dialog.querySelector('[role="alert"]')).toBeNull()
    expect(button.disabled).toBe(false)
    w.unmount()
  })
})

describe('the rest of the Board by role', () => {
  it('shows View only to a viewer, and not to a chapter co-author', async () => {
    const viewer = await board(BoardHeader, { role: 'viewer' })
    expect(viewer.w.find('[data-testid="board-view-only"]').text()).toBe('View only')
    viewer.w.unmount()
    const chapter = await board(BoardHeader, { role: 'viewer', chapters: { two: 'coauthor' } })
    expect(chapter.w.find('[data-testid="board-view-only"]').exists()).toBe(false)
    chapter.w.unmount()
  })

  it('lets a scene’s details be changed only by who may change its chapter', async () => {
    const access: ProjectAccess = { role: 'viewer', chapters: { two: 'coauthor' } }
    const one = await board(SceneDetailsPanel, access, { sceneId: 'A' })
    expect(one.w.text()).toContain('Your role lets you read these details, not change them.')
    expect((one.w.find('fieldset').element as HTMLFieldSetElement).disabled).toBe(true)
    expect(one.w.find('[aria-label="Add a beat"], .add').exists()).toBe(false)
    expect(one.w.find('fieldset[disabled] .shiro-select').exists()).toBe(true)
    // Nothing is offered to add: a reader sees what the scene holds.
    expect(one.w.find('.chip').exists()).toBe(false)
    one.w.unmount()
    const two = await board(SceneDetailsPanel, access, { sceneId: 'B' })
    expect(two.w.text()).not.toContain('Your role lets you read these details')
    expect((two.w.find('fieldset').element as HTMLFieldSetElement).disabled).toBe(false)
    // An empty property waits as a chip; chosen, it is a row, and a change is saved at once.
    await two.w.find('[data-testid="add-location"]').trigger('click')
    const place = two.w.find('[data-testid="picker-place"] input')
    await place.setValue('The quay')
    await place.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(two.workspace.vault!.node('B')!.meta.location).toBe('[[The quay]]')
    two.w.unmount()
  })

  it('lets only the book’s role add a plotline, and a chapter’s write its beats', async () => {
    const access: ProjectAccess = { role: 'viewer', chapters: { two: 'coauthor' } }
    const { w } = await board(BoardGrid, access, { sceneIds: ['A', 'B'] })
    expect(w.findAll('button').some((b) => b.text().includes('Plotline'))).toBe(false)
    const cells = w.findAll('td .cell')
    expect(cells.map((c) => c.attributes('aria-disabled') ?? 'no')).toEqual(['true', 'no'])
    await cells[0]!.trigger('click')
    expect(w.find('#beat-input').exists()).toBe(false)
    await cells[1]!.trigger('click')
    expect(w.find('#beat-input').exists()).toBe(true)
    w.unmount()
    const owner = await board(BoardGrid, { role: 'owner' }, { sceneIds: ['A', 'B'] })
    expect(owner.w.findAll('button').some((b) => b.text().includes('Plotline'))).toBe(true)
    owner.w.unmount()
  })
})

describe('Cards by role', () => {
  it('lets a viewer read the cards, and neither add, move nor take any away', async () => {
    const { w } = await board(BoardLens, { role: 'viewer' })
    const slots = w.findAll('.slot')
    expect(slots).toHaveLength(2)
    expect(slots.map((s) => s.attributes('draggable'))).toEqual(['false', 'false'])
    expect(w.findAll('.add')).toHaveLength(0)
    expect(document.getElementById('board-help')!.textContent!.trim()).toBe(
      'Your role in this book lets you read the Board, not change it.',
    )
    await slots[0]!.trigger('keydown', { key: ' ' })
    expect(slots[0]!.attributes('aria-pressed')).toBeUndefined()
    w.unmount()
  })

  it('lets a chapter co-author add and move scenes in that chapter only', async () => {
    const { w } = await board(BoardLens, { role: 'viewer', chapters: { two: 'coauthor' } })
    expect(w.findAll('.slot').map((s) => s.attributes('draggable'))).toEqual(['false', 'true'])
    // A new scene in Two; no new chapter, which is the book's.
    expect(w.findAll('.add').map((b) => b.attributes('aria-label') ?? b.text())).toEqual([
      'New scene in Two',
    ])
    w.unmount()
  })
})
