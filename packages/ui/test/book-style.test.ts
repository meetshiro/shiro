import { HOSTED_MODELS, ScriptedAdapter, serializeSkill, type ModelHandle } from '@shiro/ai'
import { createPinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import { readsAsProse, useBookStyle } from '../src/composables/useBookStyle'
import { useAiStore } from '../src/stores/ai'
import { useSkillsStore } from '../src/stores/skills'
import { useStartStore } from '../src/stores/start'
import { useWorkspaceStore } from '../src/stores/workspace'

// How it reads (docs/start-with-ai, "How it reads"): Like your pages learns from the writer's
// prose, never their notes, and never takes the place of a voice they have.

vi.mock('@shiro/ai', async (real) => ({
  ...(await real<typeof import('@shiro/ai')>()),
  learnVoice: async () => ({
    skill: {
      name: 'your-voice',
      title: 'Your voice',
      description: 'Use for every scene.',
      kind: 'voice',
      languages: ['en'],
      short: 'Short sentences.',
      body: 'Short sentences.',
    },
    usage: { input: 0, output: 0 },
  }),
}))

const PROSE = Array.from(
  { length: 30 },
  () =>
    'She walked down to the water before anyone was up. The boats sat still on the grey lake, and the gulls had not started yet. She stood there until her hands were cold, and then a while longer.',
).join('\n\n')
const NOTES = Array.from(
  { length: 300 },
  (_, i) => `- Chapter ${i}: Mara finds the letter, confronts her brother about the farm`,
).join('\n')

const STYLE = {
  written: [
    { id: 'style-a', name: 'A', line: 'A', rules: 'Rules.', sample: 'One.' },
    { id: 'style-b', name: 'B', line: 'B', rules: 'Rules.', sample: 'Two.' },
  ],
  samples: {},
  pick: 'pages',
  prose: true,
}

async function book(
  o: { braindump?: string; voice?: boolean; style?: object; replies?: { text: string }[] } = {},
) {
  const id = `S${Math.random().toString(36).slice(2, 8)}`
  const backend = new MemoryBackend({
    [id]: {
      '.shiro/project.json': JSON.stringify({
        id,
        title: 'The Still Lake',
        type: 'novel',
        language: 'en',
        schema: 1,
        setting_up: { by: 'ai', step: 'setup', workflow: 'idea-to-draft' },
      }),
      '.shiro/setting-up.json': JSON.stringify({
        braindump: o.braindump ?? '',
        files: [],
        reading: {
          fiction: true,
          genre: null,
          template: null,
          structure: '',
          words: 80000,
          found: [],
          missing: [],
          answers: {},
          plan: [],
        },
        written: { steps: [], ask: [], ...(o.style ? { style: o.style } : {}) },
      }),
      ...(o.voice
        ? {
            '.shiro/skills/your-voice/SKILL.md': serializeSkill({
              name: 'your-voice',
              title: 'My own voice',
              description: 'The writer’s voice.',
              kind: 'voice',
              languages: ['en'],
              short: 'Long sentences.',
              body: 'Long sentences.',
            }),
          }
        : {}),
    },
  })
  const app = createApp({})
  app.provide(BackendKey, backend as unknown as Backend)
  const pinia = createPinia()
  app.use(pinia)
  return app.runWithContext(async () => {
    expect(await useWorkspaceStore(pinia).open(id)).toBe(true)
    const start = useStartStore(pinia)
    await vi.waitFor(() => expect(start.state?.written).toBeTruthy(), { timeout: 5000 })
    const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
    const handle: ModelHandle = {
      adapter: new ScriptedAdapter(o.replies ?? []),
      id: 'm',
      name: 'Test model',
      profile,
    }
    vi.spyOn(useAiStore(pinia), 'handle').mockResolvedValue(handle)
    return { app, pinia, start, skills: useSkillsStore(pinia) }
  })
}

describe('Like your pages', () => {
  it('reads prose as prose, and notes as notes', () => {
    expect(readsAsProse(PROSE)).toBe(true)
    expect(readsAsProse(NOTES)).toBe(false)
    expect(readsAsProse(`# Ideas\n\n${NOTES}\n\nShe left. He stayed.`)).toBe(false)
  })

  it('is not offered on the notes alone, however long', async () => {
    const { start } = await book({ braindump: `${PROSE}\n\n${PROSE}` })
    expect(start.pagesEnough).toBe(false)
  })

  it('keeps the voice the book had, and saves the new one under a name of its own', async () => {
    const { app, skills } = await book({ voice: true })
    await vi.waitFor(() => expect(skills.all.some((s) => s.name === 'your-voice')).toBe(true))
    const name = await app.runWithContext(() =>
      useBookStyle().apply('pages', {
        written: [],
        described: '',
        pages: PROSE,
        lang: 'en',
        describedTitle: 'The book’s style',
      }),
    )
    expect(name).toBe('Your voice')
    await vi.waitFor(() => expect(skills.all.some((s) => s.name === 'your-voice-2')).toBe(true))
    expect(skills.all.find((s) => s.name === 'your-voice')?.title).toBe('My own voice')
  })
})

describe('Write two others', () => {
  const others = {
    text: JSON.stringify({
      styles: [
        { name: 'Cold light', line: 'C', rules: 'Rules.', sample: 'Three.' },
        { name: 'Dry wit', line: 'D', rules: 'Rules.', sample: 'Four.' },
      ],
    }),
  }

  it('leaves Shiro’s pick on Like your pages', async () => {
    const { start } = await book({ style: STYLE, replies: [others] })
    expect(await start.writeStyles()).toBe(true)
    expect(start.state?.written?.style?.written.map((w) => w.name)).toEqual([
      'Cold light',
      'Dry wit',
    ])
    expect(start.state?.written?.style?.pick).toBe('pages')
  })

  it('moves the pick to the first new style when the style picked was replaced', async () => {
    const { start } = await book({ style: { ...STYLE, pick: 'style-b' }, replies: [others] })
    expect(await start.writeStyles()).toBe(true)
    expect(start.state?.written?.style?.pick).toBe('style-cold-light')
  })

  it('waits while another answer is written again, its spinner left alone', async () => {
    const { start } = await book({ style: STYLE, replies: [others] })
    start.busy = true
    start.asking = 'logline'
    expect(await start.writeStyles()).toBe(false)
    expect(start.asking).toBe('logline')
  })
})
