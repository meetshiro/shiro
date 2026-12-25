import { describe, expect, it } from 'vitest'
import {
  BUILT_IN,
  buildChain,
  findSetup,
  firstKind,
  isUntouched,
  loadSetups,
  setupAllows,
  setupSettings,
  shiroSetups,
  useUnder,
  type ModelRef,
} from '../src'

const cloud = (modelId: string): ModelRef => ({ route: 'cloud', provider: 'shiro', modelId })
const key = (modelId: string): ModelRef => ({ route: 'key', provider: 'anthropic', modelId })
const local = (modelId: string): ModelRef => ({ route: 'local', provider: 'llamacpp', modelId })

const shiro = [cloud('claude-opus-5-5'), cloud('claude-sonnet-5-5'), cloud('gpt-6-luna')]

describe('AI setups', () => {
  it('ship as Local, Light, Balanced and Best, built from the sources', () => {
    const s = loadSetups(undefined)
    expect(s.map((x) => x.id)).toEqual(['local', 'light', 'balanced', 'best'])
    expect(s.every(isUntouched)).toBe(true)
  })

  it('drop models off this computer from a saved Local setup', () => {
    const [l] = loadSetups([
      {
        id: 'local',
        kind: 'local',
        chains: { write: [cloud('claude-sonnet-5-5'), local('g.gguf')] },
      },
    ])
    expect(l!.chains.write).toEqual([local('g.gguf')])
  })

  it('lock Local to models on this computer', () => {
    expect(setupAllows('local', cloud('claude-sonnet-5-5'))).toBe(false)
    expect(setupAllows('local', local('g.gguf'))).toBe(true)
    expect(setupAllows('balanced', cloud('claude-sonnet-5-5'))).toBe(true)
  })

  it('make Best ask for the strongest model to write and answer, not for small jobs', () => {
    expect(buildChain(useUnder('best', BUILT_IN.chat), shiro)[0]).toEqual(cloud('claude-opus-5-5'))
    expect(buildChain(useUnder('balanced', BUILT_IN.chat), shiro)[0]).toEqual(
      cloud('claude-sonnet-5-5'),
    )
    expect(useUnder('best', BUILT_IN.titles)).toBe(BUILT_IN.titles)
  })

  it('make Light run the cheapest model of each source everywhere', () => {
    const all = [...shiro, cloud('claude-haiku-5-5')]
    expect(buildChain(useUnder('light', BUILT_IN.chat), all)[0]).toEqual(cloud('claude-haiku-5-5'))
    expect(buildChain(useUnder('light', BUILT_IN['manuscript-letter']), all)[0]).toEqual(
      cloud('claude-haiku-5-5'),
    )
    const keys = [key('claude-opus-5-5'), key('claude-sonnet-5-5'), key('claude-haiku-5-5')]
    expect(buildChain(useUnder('light', BUILT_IN.translate), keys)[0]).toEqual(
      key('claude-haiku-5-5'),
    )
    expect(useUnder('light', BUILT_IN.titles)).toBe(BUILT_IN.titles)
  })

  it('add Light to a list saved before it, but not back once deleted', () => {
    const saved = [
      { id: 'local', kind: 'local', chains: {} },
      { id: 'balanced', kind: 'balanced', chains: {} },
      { id: 's-1', kind: 'best', name: 'Mine', chains: {} },
    ]
    expect(loadSetups(saved).map((s) => s.id)).toEqual(['local', 'light', 'balanced', 's-1'])
    expect(loadSetups(saved, ['local', 'light', 'balanced', 'best']).map((s) => s.id)).toEqual([
      'local',
      'balanced',
      's-1',
    ])
  })

  it('fall back to the everyday model for Best when the strongest is not offered', () => {
    const free = [cloud('claude-sonnet-5-5'), cloud('gpt-6-luna')]
    expect(buildChain(useUnder('best', BUILT_IN.chat), free)[0]).toEqual(cloud('claude-sonnet-5-5'))
  })

  it('start a first book on Balanced with Shiro or a key, Local with only local models', () => {
    expect(firstKind({ hosted: true, keys: false, local: true })).toBe('balanced')
    expect(firstKind({ hosted: false, keys: true, local: false })).toBe('balanced')
    expect(firstKind({ hosted: false, keys: false, local: true })).toBe('local')
    expect(firstKind({ hosted: false, keys: false, local: false })).toBe('balanced')
  })

  it('find a missing setup by its kind, else Balanced', () => {
    const s = [...shiroSetups(), { id: 's-1', kind: 'best' as const, name: 'Mine', chains: {} }]
    expect(findSetup(s, 's-1')!.id).toBe('s-1')
    expect(findSetup(s, 's-gone', 'local')!.id).toBe('local')
    expect(
      findSetup(
        s.filter((x) => x.id !== 'best'),
        's-gone',
        'best',
      )!.id,
    ).toBe('s-1')
    expect(findSetup(s, 's-gone')!.id).toBe('balanced')
  })

  it('share actions set apart and the search model between setups', () => {
    const shared = { actions: { 'shiro/chat': key('claude-opus-5-5') } }
    const [l, b] = shiroSetups()
    expect(setupSettings(l!, shared).actions).toEqual(shared.actions)
    expect(setupSettings(b!, shared).actions).toEqual(shared.actions)
  })
})
