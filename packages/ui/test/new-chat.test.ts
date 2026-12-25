import { newConversation, saveConversation, type Conversation, type Task } from '@shiro/ai'
import { MemoryFs } from '@shiro/core'
import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { createApp } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import { chatDate } from '../src/components/shell/chatDate'
import { useAiStore } from '../src/stores/ai'
import { useShiroStore } from '../src/stores/shiro'
import { useWorkspaceStore } from '../src/stores/workspace'

const project = (id: string) => ({
  '.shiro/project.json': JSON.stringify({
    id,
    title: id,
    type: 'novel',
    language: 'en',
    schema: 1,
  }),
})

function chat(title: string, at: string, task?: Partial<Task>): Conversation {
  const c = newConversation()
  c.title = title
  c.turns.push(
    { type: 'user', id: `${title}-u`, text: title, at, sees: [] },
    {
      type: 'assistant',
      id: `${title}-a`,
      text: 'Noted.',
      at,
      receipts: [],
      cards: [],
      model: 'm',
      ...(task ? { task: { state: 'paused', needsOk: false, items: [], ...task } as Task } : {}),
    },
  )
  return c
}

async function setup(chats: Conversation[] = []) {
  const backend = new MemoryBackend({ P: project('P'), Q: project('Q') })
  const app = createApp({})
  app.provide(BackendKey, backend as unknown as Backend)
  app.use(createPinia())
  return app.runWithContext(async () => {
    const workspace = useWorkspaceStore()
    expect(await workspace.open('P')).toBe(true)
    for (const c of chats) {
      // Saving dates a chat now: put its own date back, as if written then.
      const at = c.updatedAt
      await saveConversation(workspace.vault!.fs, c)
      c.updatedAt = at
      await workspace.vault!.fs.write(`.shiro/conversations/${c.id}.json`, JSON.stringify(c))
    }
    expect(await workspace.open('Q')).toBe(true)
    expect(await workspace.open('P')).toBe(true)
    const shiro = useShiroStore()
    await vi_wait(() => shiro.chats.length === chats.length)
    return { shiro, workspace, ai: useAiStore(), app }
  })
}

async function vi_wait(ok: () => boolean) {
  for (let i = 0; i < 50 && !ok(); i++) await new Promise((r) => setTimeout(r, 10))
}

describe('a new chat each time a project opens', () => {
  it('opens on an empty chat, and Resume points at the latest one', async () => {
    const old = chat('The ferry', '2026-11-01T10:00:00Z')
    old.updatedAt = '2026-11-01T10:00:00Z'
    const recent = chat('The letter', '2026-11-09T10:00:00Z')
    recent.updatedAt = '2026-11-09T10:00:00Z'
    const { shiro } = await setup([old, recent])
    expect(shiro.conv.turns).toEqual([])
    expect(shiro.resumeTarget?.title).toBe('The letter')
    shiro.open(shiro.resumeTarget!.id)
    expect(shiro.conv.title).toBe('The letter')
    // The open chat is not its own Resume.
    expect(shiro.resumeTarget?.title).toBe('The ferry')
  })

  it('resumes the chat whose task waits to go on, before a more recent one', async () => {
    const task = chat('Tension pass', '2026-11-01T10:00:00Z', { state: 'paused' })
    task.updatedAt = '2026-11-01T10:00:00Z'
    const recent = chat('The letter', '2026-11-09T10:00:00Z')
    recent.updatedAt = '2026-11-09T10:00:00Z'
    const { shiro } = await setup([recent, task])
    expect(shiro.resumeTarget?.title).toBe('Tension pass')
  })

  it('has nothing to resume in a project with no chat', async () => {
    const { shiro } = await setup()
    expect(shiro.resumeTarget).toBeNull()
  })

  it('never saves a chat with no message', async () => {
    const fs = new MemoryFs()
    await saveConversation(fs, newConversation())
    expect(await fs.exists('.shiro/conversations')).toBe(false)
  })
})

describe('the opening’s switch', () => {
  it('is off by default on a local model, on with a key, and the writer decides after', async () => {
    const { ai, app } = await setup()
    app.runWithContext(() => {
      ai.setMain({ route: 'local', provider: 'ollama', modelId: 'gemma' })
      expect(ai.openingOn).toBe(false)
      ai.opening = true
      expect(ai.openingOn).toBe(true)
      ai.opening = undefined
      ai.setMain({ route: 'key', provider: 'openai', modelId: 'gpt-6' })
      expect(ai.openingOn).toBe(true)
      ai.opening = false
      expect(ai.openingOn).toBe(false)
    })
  })
})

describe('chat dates', () => {
  const t = (k: string) =>
    ({ 'shiro.list.today': 'Today', 'shiro.list.yesterday': 'Yesterday' })[k]!
  const d = (date: Date, o: Intl.DateTimeFormatOptions) => date.toLocaleDateString('en-GB', o)
  const now = new Date('2026-11-11T15:00:00')
  it('says today, yesterday, the weekday, then the date', () => {
    expect(chatDate('2026-11-11T09:00:00', t, d, now)).toBe('Today')
    expect(chatDate('2026-11-10T09:00:00', t, d, now)).toBe('Yesterday')
    expect(chatDate('2026-11-07T09:00:00', t, d, now)).toBe('Saturday')
    expect(chatDate('2026-11-02T09:00:00', t, d, now)).toBe('2 Nov')
    expect(chatDate('nonsense', t, d, now)).toBe('')
  })
})
