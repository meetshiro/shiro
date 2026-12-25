import { MemoryFs, Vault } from '@shiro/core'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import StartPage from '../src/components/settings/StartPage.vue'
import { createShiroI18n } from '../src/i18n'
import {
  fillSample,
  givenSamples,
  putSamplesOnShelf,
  sampleOfKind,
  shelvedSample,
} from '../src/onboarding/samples'
import { useAiStore } from '../src/stores/ai'
import { answersFromAccount, answersToAccount, useOnboardingStore } from '../src/stores/onboarding'
import { useWorkspaceStore } from '../src/stores/workspace'

afterEach(() => localStorage.clear())

/** A first run on an empty shelf, answered with AI on or off, its samples put on the shelf. */
async function firstRun(ai: boolean | null, saved?: object) {
  localStorage.clear()
  if (saved) localStorage.setItem('shiro.onboarding', JSON.stringify(saved))
  const backend = new MemoryBackend({})
  const pinia = createPinia()
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(pinia)
  const { onboarding, workspace, aiStore } = app.runWithContext(() => ({
    onboarding: useOnboardingStore(),
    workspace: useWorkspaceStore(),
    aiStore: useAiStore(),
  }))
  if (ai !== null) onboarding.answer({ ai, level: 'some' })
  await putSamplesOnShelf()
  const titles = () =>
    workspace.projects.filter((p) => onboarding.samples.includes(p.id)).map((p) => p.title)
  return { onboarding, workspace, aiStore, backend, pinia, titles }
}

describe('the samples the first run gives', () => {
  it('are the practical guide and the Heron Point novel when AI is off', async () => {
    const { onboarding, titles } = await firstRun(false)
    expect(onboarding.answers?.samples).toEqual(['practical', 'heron'])
    expect(titles().sort()).toEqual(['Shiro: A Practical Guide', 'The Light at Heron Point'])
    expect(Object.values(onboarding.sampleIds).sort()).toEqual(['heron', 'practical'])
  })

  it('are the same two when AI is on, or not answered', async () => {
    const on = await firstRun(true)
    expect(on.onboarding.answers?.samples).toEqual(['practical', 'heron'])
    expect(on.titles().sort()).toEqual(['Shiro: A Practical Guide', 'The Light at Heron Point'])
    const none = await firstRun(null)
    expect(none.titles().sort()).toEqual(['Shiro: A Practical Guide', 'The Light at Heron Point'])
    expect(givenSamples(none.onboarding.answers)).toEqual(['practical', 'heron'])
  })

  it('go on the shelf once: a second call adds nothing', async () => {
    const { onboarding, workspace } = await firstRun(false)
    const before = workspace.projects.length
    await putSamplesOnShelf()
    expect(workspace.projects.length).toBe(before)
    expect(onboarding.samples).toHaveLength(2)
  })

  it('stay the same when AI is switched later: Home and Settings offer the set given', async () => {
    const { onboarding, workspace, aiStore, backend, pinia } = await firstRun(false)
    aiStore.off = false
    await nextTick()
    // The answers follow Privacy, the samples do not.
    expect(onboarding.answers?.ai).toBe(true)
    expect(onboarding.answers?.samples).toEqual(['practical', 'heron'])
    const set = givenSamples(onboarding.answers)
    expect(sampleOfKind(set, false)).toBe('heron')
    expect(sampleOfKind(set, true)).toBe('practical')
    // Home's sample line opens the shelf copy of the writer's own novel.
    const heron = shelvedSample(
      'heron',
      workspace.projects,
      onboarding.samples,
      onboarding.sampleIds,
    )
    expect(workspace.projects.find((p) => p.id === heron)?.title).toBe('The Light at Heron Point')
    expect(
      shelvedSample('novel', workspace.projects, onboarding.samples, onboarding.sampleIds),
    ).toBeNull()
    // Settings › Getting started offers fresh copies of the same two.
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { template: '<div />' } }],
    })
    const w = mount(StartPage, {
      global: {
        plugins: [pinia, createShiroI18n('en'), router],
        provide: { [BackendKey]: backend },
      },
    })
    await flushPromises()
    expect(w.find('[data-testid="open-sample-practical"]').exists()).toBe(true)
    expect(w.find('[data-testid="open-sample-heron"]').exists()).toBe(true)
    expect(w.find('[data-testid="open-sample-guide"]').exists()).toBe(false)
    expect(w.text()).toContain('The Light at Heron Point')
    w.unmount()
  })

  it('switching AI off later changes no sample', async () => {
    const { onboarding, aiStore } = await firstRun(true)
    aiStore.off = true
    await nextTick()
    expect(onboarding.answers?.ai).toBe(false)
    expect(givenSamples(onboarding.answers)).toEqual(['practical', 'heron'])
  })

  it('shelved by an older build are found by their title, and count as the older set', () => {
    const answers = answersFromAccount({ at: 'x', ai: false })
    // Answered before Shiro kept the set: the older set, whatever AI is now.
    expect(givenSamples(answers)).toEqual(['guide', 'novel'])
    const projects = [
      { id: 'a', title: 'The Margin' },
      { id: 'b', title: 'The Margin' },
    ]
    expect(shelvedSample('novel', projects, ['b'], {})).toBe('b')
    expect(shelvedSample('guide', projects, ['a', 'b'], {})).toBeNull()
    // A copy kept by its sample id is never taken for another one by its title.
    expect(shelvedSample('novel', projects, ['a'], { a: 'heron' })).toBeNull()
  })

  it('finds a sample Shiro Cloud lists as one, made in another browser, by its title', () => {
    const projects = [
      { id: 'mine', title: 'Shiro: A Practical Guide' },
      { id: 'there', title: 'Shiro: A Practical Guide', sample: true as const },
      { id: 'heron', title: 'The Light at Heron Point', sample: true as const },
    ]
    // This browser's list is empty: the cloud's word is enough, and a book of the same name the
    // writer made is never taken for it.
    expect(shelvedSample('practical', projects, [], {})).toBe('there')
    expect(shelvedSample('heron', projects, [], {})).toBe('heron')
    expect(shelvedSample('guide', projects, [], {})).toBeNull()
  })

  it('keeps sample ids saved by this device, and reads an older save that had none', async () => {
    const { onboarding } = await firstRun(null, {
      answers: { locale: 'en', ai: true, level: 'some', at: '2026-11-10T08:00:00Z' },
      samples: ['old1'],
    })
    // Already shelved on this device: nothing more is added.
    expect(onboarding.samples).toEqual(['old1'])
    expect(onboarding.sampleIds).toEqual({})
    onboarding.addSample('new1', 'heron')
    await nextTick()
    const saved = JSON.parse(localStorage.getItem('shiro.onboarding')!) as {
      samples: string[]
      sampleIds: Record<string, string>
    }
    expect(saved.samples).toEqual(['old1', 'new1'])
    expect(saved.sampleIds).toEqual({ new1: 'heron' })
  })

  it('travel with the answers on the account', () => {
    const a = {
      locale: 'en' as const,
      ai: false,
      level: 'some' as const,
      samples: ['practical', 'heron'],
      at: '2026-11-15T08:00:00.000Z',
    }
    expect(answersToAccount(a)).toMatchObject({ samples: 'practical,heron' })
    expect(answersFromAccount(answersToAccount(a))).toEqual(a)
    expect(answersToAccount({ ...a, samples: undefined })).not.toHaveProperty('samples')
  })
})

describe('fillSample', () => {
  it('writes text as text and pictures as bytes', async () => {
    const fs = new MemoryFs()
    const picture = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')
    await fillSample(
      {
        '.shiro/project.json': JSON.stringify({
          id: 'X',
          title: 'Bytes',
          format: 'prose',
          language: 'en',
          schema: 1,
        }),
        'Manuscript/01 One/01 One.md': '---\nid: S1\ntype: scene\n---\n\nHello there.\n',
        'World/Media/map.png': picture,
        'assets/cover.svg': svg,
      },
      fs,
    )
    expect(await fs.readBytes('World/Media/map.png')).toEqual(picture)
    expect(await fs.readBytes('assets/cover.svg')).toEqual(svg)
    expect(await fs.read('Manuscript/01 One/01 One.md')).toContain('Hello there.')
    const vault = await Vault.open(fs, 'x')
    expect(vault.project.title).toBe('Bytes')
    expect(vault.project.id).not.toBe('X')
  })
})
