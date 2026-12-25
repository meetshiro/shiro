import { MemoryFs, Vault } from '@shiro/core'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { defineComponent, h, ref, watch } from 'vue'
import { createMemoryHistory, createRouter, useRoute, useRouter } from 'vue-router'
import { sceneFromUrl } from '../src/composables/sceneFromUrl'
import { useSceneSession } from '../src/composables/useSceneSession'
import { projectView } from './first-save-project'

// A miniature of ProjectView (its `sceneId`, with the real `sceneFromUrl`) and of WriteLens
// (`onSaved`, `load`, the watch on `props.sceneId`), around the real session, vault and router.
async function run(slowDisk: boolean) {
  const fs = new MemoryFs({
    '.shiro/project.json': JSON.stringify({
      id: 'P',
      title: 'T',
      type: 'novel',
      language: 'en',
      schema: 1,
    }),
    'Manuscript/01 One/01 Arrival.md': '---\nid: S1\ntype: scene\n---\n\nThe train was late.\n',
    // A file added from outside (Obsidian, a git pull, an import): no id in its front matter.
    'Manuscript/01 One/02 Inn.md': 'Rain, from another editor.\n',
  })
  if (slowDisk) {
    // The desktop reads through IPC: a read is a task, not a microtask.
    const read = fs.read.bind(fs)
    fs.read = async (p: string) => {
      await new Promise((r) => setTimeout(r, 5))
      return read(p)
    }
  }
  const vault = await Vault.open(fs)
  const version = ref(0)
  const loads: string[] = []
  let state!: {
    loadedId: () => string | null
    body: () => string | null
    type: (md: string) => void
  }

  const Write = defineComponent({
    props: { sceneId: { type: String, default: null } },
    setup(props) {
      const route = useRoute()
      const router = useRouter()
      const loadedId = ref<string | null>(null)
      const body = ref<string | null>(null)
      const session = useSceneSession(() => vault, {
        idleMs: 20,
        onSaved(id) {
          version.value++ // workspace.touch()
          if (id !== props.sceneId && !(props.sceneId && vault.node(props.sceneId))) {
            loadedId.value = id
            void router.replace({ query: { ...route.query, scene: id } })
          }
        },
      })
      async function load(id: string | null) {
        if (id === loadedId.value && body.value !== null) return
        if (!id) return
        loads.push(id)
        const { body: text } = await session.load(id)
        loadedId.value = id
        body.value = text
      }
      watch(
        () => props.sceneId,
        (id) => void load(id),
        { immediate: true },
      )
      state = {
        loadedId: () => loadedId.value,
        body: () => body.value,
        type: (md) => {
          body.value = md
          session.change(md)
        },
      }
      return () => h('div')
    },
  })
  const Project = projectView(vault, version, Write)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: Project }],
  })
  const inn = vault.scenes()[1]!.id
  expect(inn).toBe('path:Manuscript/01 One/02 Inn.md')
  await router.push({ path: '/', query: { scene: inn } })
  await router.isReady()
  mount(Project, { global: { plugins: [router] } })
  await new Promise((r) => setTimeout(r, 50))
  expect(state.loadedId()).toBe(inn)
  // The writer types in the Inn scene; a moment later the autosave gives the file its id.
  state.type('Rain, from another editor. And the fire was out.\n')
  await new Promise((r) => setTimeout(r, 300))
  const now = vault.scenes()[1]!.id
  return {
    loads,
    loadedId: state.loadedId(),
    body: state.body(),
    now,
    url: router.currentRoute.value.query.scene,
  }
}

describe('the scene open in Write', () => {
  it('is the one the URL names, else the first of the manuscript', async () => {
    const v = await Vault.open(
      new MemoryFs({
        'Manuscript/01 Arrival.md': '---\nid: S1\ntype: scene\n---\n\nThe train was late.\n',
        'Manuscript/02 Inn.md': 'Rain, from another editor.\n',
      }),
    )
    expect(sceneFromUrl(v, 'S1')).toBe('S1')
    expect(sceneFromUrl(v, null)).toBe('S1')
    expect(sceneFromUrl(v, 'gone')).toBe('S1')
    const inn = 'path:Manuscript/02 Inn.md'
    expect(sceneFromUrl(v, inn)).toBe(inn)
    // Its first save gives the file an id; the URL still has the old one for a moment.
    const { id } = await v.saveScene(inn, 'Rain, from another editor. And more.\n')
    expect(id).not.toBe(inn)
    expect(sceneFromUrl(v, inn)).toBe(id)
    expect(sceneFromUrl(v, 'path:Manuscript/09 Nothing.md')).toBe('S1')
  })
})

describe('the first save of a scene without an id', () => {
  it('stays on the scene being written (disk reads as tasks, like the desktop)', async () => {
    const r = await run(true)
    expect(r.url).toBe(r.now)
    expect(r.loadedId).toBe(r.now)
    expect(r.body).toContain('the fire was out')
  })
  it('does not load another scene in between (in-memory disk)', async () => {
    const r = await run(false)
    expect(r.loads).not.toContain('S1')
    expect(r.loadedId).toBe(r.now)
  })
})
