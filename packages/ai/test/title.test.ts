import { describe, expect, it } from 'vitest'
import {
  BUILT_IN,
  checkTitle,
  HOSTED_MODELS,
  newConversation,
  savedChain,
  ScriptedAdapter,
  titleConversation,
  type ModelHandle,
  type ModelRef,
  migrateModelSettings,
} from '../src'

/** The first model an action runs on from the saved settings, or null when Shiro builds it. */
const resolveModel = (...a: Parameters<typeof savedChain>) => savedChain(...a)[0] ?? null

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({ adapter, id: 'm', name: 'M', profile })

function conversation(text: string) {
  const c = newConversation()
  c.turns.push(
    { type: 'user', id: 'u1', text, at: '', sees: [] },
    {
      type: 'assistant',
      id: 'a1',
      text: 'Joss is curt because he blames her for the ferry.',
      at: '',
      receipts: [],
      cards: [],
      model: 'm',
    },
  )
  return c
}

describe('Conversation titles', () => {
  it('names the conversation from the first message and the answer', async () => {
    const a = new ScriptedAdapter([{ text: 'Title: "Why Joss is cold to Mara."' }])
    const title = await titleConversation(handle(a), conversation('Why is Joss so cold here?'))
    expect(title).toBe('Why Joss is cold to Mara')
    const prompt = JSON.stringify(a.requests[0]!.messages)
    expect(prompt).toContain('Why is Joss so cold here?')
    expect(prompt).toContain('he blames her for the ferry')
    expect(prompt).toContain('in the language the writer used')
  })

  it('gives nothing for a reply too long or empty, or a conversation with no message', async () => {
    expect(checkTitle('x'.repeat(60))).toBeNull()
    expect(checkTitle('  \n ')).toBeNull()
    expect(checkTitle('Titre : « La tempête »')).toBe('La tempête')
    const a = new ScriptedAdapter([])
    expect(await titleConversation(handle(a), newConversation())).toBeNull()
    expect(a.requests).toHaveLength(0)
  })

  it('follows the background model until it is given its own', () => {
    const main: ModelRef = { route: 'key', provider: 'anthropic', modelId: 'big' }
    const quick: ModelRef = { route: 'local', provider: 'ollama', modelId: 'small' }
    const own: ModelRef = { route: 'key', provider: 'openai', modelId: 'mine' }
    const m = (x: object) => migrateModelSettings(x as never)
    expect(resolveModel(BUILT_IN.titles, m({ main, quick }))).toEqual(quick)
    expect(
      resolveModel(BUILT_IN.titles, m({ main, quick, actions: { 'shiro/titles': own } })),
    ).toEqual(own)
  })
})
