import { describe, expect, it } from 'vitest'
import {
  BUILT_IN,
  buildChain,
  migrateModelSettings,
  savedChain,
  useOfAction,
  type ModelRef,
} from '../src'

/** The first model an action runs on from the saved settings, or null when Shiro builds it. */
const resolveModel = (...a: Parameters<typeof savedChain>) => savedChain(...a)[0] ?? null

const cloud = (modelId: string): ModelRef => ({ route: 'cloud', provider: 'shiro', modelId })
const key = (modelId: string): ModelRef => ({ route: 'key', provider: 'anthropic', modelId })
const local = (modelId: string): ModelRef => ({ route: 'local', provider: 'llamacpp', modelId })

const shiro = [
  cloud('claude-opus-5-5'),
  cloud('claude-sonnet-5-5'),
  cloud('claude-haiku-5-5'),
  cloud('gpt-6-luna'),
]
const keys = [key('claude-opus-5-5'), key('claude-sonnet-5-5'), key('claude-haiku-5-5')]

describe('chains built from the sources', () => {
  it('runs on Shiro first, then the same model on a key', () => {
    expect(buildChain(BUILT_IN.translate, [...shiro, ...keys])).toEqual([
      cloud('claude-sonnet-5-5'),
      key('claude-sonnet-5-5'),
    ])
  })

  it('takes a small job to the fast model of each payer', () => {
    expect(buildChain(BUILT_IN.suggestions, [...shiro, ...keys])).toEqual([
      cloud('gpt-6-luna'),
      key('claude-haiku-5-5'),
    ])
  })

  it('never borrows Shiro for small jobs when the writer leads with a key', () => {
    expect(buildChain(BUILT_IN.titles, [...shiro, ...keys], { payer: 'key' })).toEqual([
      key('claude-haiku-5-5'),
    ])
  })

  it('falls back to the lead model elsewhere', () => {
    expect(
      buildChain(BUILT_IN.chat, [...shiro, ...keys], { lead: key('claude-opus-5-5') }),
    ).toEqual([key('claude-opus-5-5'), cloud('claude-opus-5-5')])
  })

  it('ends on this computer when a model is downloaded', () => {
    const chain = buildChain(BUILT_IN.translate, [...keys, local('gemma.gguf')])
    expect(chain).toEqual([key('claude-sonnet-5-5'), local('gemma.gguf')])
  })

  it('is empty with no sources', () => {
    expect(buildChain(BUILT_IN.translate, [])).toEqual([])
  })
})

describe('saved chains', () => {
  it('reads the main and small models from before chains as leads', () => {
    const m = migrateModelSettings({
      main: key('claude-opus-5-5'),
      quick: local('small.gguf'),
      perTask: { chat: cloud('claude-sonnet-5-5') },
    } as never)
    expect(m.chains).toEqual({})
    expect(m.leads).toEqual({
      write: key('claude-opus-5-5'),
      ask: key('claude-opus-5-5'),
      behind: local('small.gguf'),
    })
    expect(resolveModel(BUILT_IN.translate, m)).toEqual(key('claude-opus-5-5'))
    // The chat had a model of its own: it moves to the chat's built-in action.
    expect(m.actions).toEqual({ 'shiro/chat': cloud('claude-sonnet-5-5') })
    expect(resolveModel(BUILT_IN.chat, m)).toEqual(cloud('claude-sonnet-5-5'))
    expect(resolveModel(BUILT_IN.titles, m)).toEqual(local('small.gguf'))
  })

  it('puts an action set apart before its category, without repeating a model', () => {
    const m = migrateModelSettings({
      chains: { write: [key('claude-sonnet-5-5'), cloud('claude-sonnet-5-5')] },
      actions: { 'com.meetshiro.core/tighter': cloud('claude-sonnet-5-5') },
    })
    const tighter = useOfAction({ key: 'com.meetshiro.core/tighter', kind: 'rewrite' })
    expect(savedChain(tighter, m)).toEqual([cloud('claude-sonnet-5-5'), key('claude-sonnet-5-5')])
    expect(savedChain(BUILT_IN.translate, m)).toEqual([
      key('claude-sonnet-5-5'),
      cloud('claude-sonnet-5-5'),
    ])
  })

  it('forgets the old task models that were not one feature', () => {
    const m = migrateModelSettings({
      chains: {},
      perTask: { rewrite: key('claude-opus-5-5'), embeddings: cloud('search') },
    } as never)
    expect(m.actions).toBeUndefined()
    expect(m.search).toEqual(cloud('search'))
  })

  it('keeps at most four models', () => {
    const m = migrateModelSettings({ chains: { ask: [...shiro, ...keys] } })
    expect(m.chains.ask).toHaveLength(4)
  })
})
