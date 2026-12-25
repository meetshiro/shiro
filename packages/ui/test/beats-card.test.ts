import { MemoryFs, Vault } from '@shiro/core'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { describe, expect, it } from 'vitest'
import { BackendKey } from '../src/backend/types'
import { MemoryBackend } from '../src/backend/memory'
import BeatsCard from '../src/components/write/BeatsCard.vue'
import { createAppI18n, setSceneWord } from '../src/i18n/messages'
import { useWorkspaceStore } from '../src/stores/workspace'

// The beats card (docs/start-with-ai, "Beats"), as Write, the scene drawer and With AI's beats
// sheet show it.

async function card(meta: Record<string, unknown>, fiction = true) {
  const fs = new MemoryFs({
    '.shiro/project.json': JSON.stringify({
      id: 'P',
      title: 'Salt',
      language: 'en',
      schema: 1,
      fiction,
    }),
  })
  const pinia = createPinia()
  const backend = new MemoryBackend({})
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(pinia)
  const workspace = app.runWithContext(() => useWorkspaceStore())
  const v = await Vault.open(fs)
  workspace.vault = v
  workspace.currentId = 'P'
  const ch = await v.createFolder(v.manuscript.id, 'One')
  const s = await v.createScene(ch.id, 'Quay', undefined, '', meta)
  const w = mount(BeatsCard, {
    props: { scene: s.id, bare: true },
    attachTo: document.body,
    global: { plugins: [pinia, createAppI18n('en')], provide: { [BackendKey]: backend } },
  })
  await flushPromises()
  return { w, v, id: s.id }
}

describe('the beats card', () => {
  it('in a scene structure, Enter goes on to the next slot and leaves every beat in its own', async () => {
    const { w, v, id } = await card({
      scene_structure: 'scene-and-sequel',
      beats: ['She wants the ferry', 'It has left', 'She is stranded'],
    })
    const rows = () => w.findAll<HTMLTextAreaElement>('[data-testid="beat-text"]')
    const goal = rows()[0]!.element
    goal.focus()
    goal.setSelectionRange(goal.value.length, goal.value.length)
    await rows()[0]!.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(document.activeElement).toBe(rows()[1]!.element)
    expect(
      rows()
        .map((r) => r.element.value)
        .slice(0, 3),
    ).toEqual(['She wants the ferry', 'It has left', 'She is stranded'])
    rows()[1]!.element.blur()
    await new Promise((r) => setTimeout(r, 700))
    expect(v.node(id)?.meta.beats).toEqual([
      'She wants the ferry',
      'It has left',
      'She is stranded',
    ])
    w.unmount()
  })

  it('says key points in a book of sections', async () => {
    setSceneWord('section')
    const { w } = await card({ beats: ['Why sit'] }, false)
    expect(w.find('[data-testid="beats-card"]').attributes('aria-label')).toBe('Key points')
    expect(w.find('[data-testid="beat-text"]').attributes('aria-label')).toBe('Key point 1')
    w.unmount()
    setSceneWord('scene')
    const { w: f } = await card({ beats: ['The quay'] })
    expect(f.find('[data-testid="beats-card"]').attributes('aria-label')).toBe('Beats')
    f.unmount()
  })
})
