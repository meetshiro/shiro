import { afterEach, describe, expect, it } from 'vitest'
import {
  applyCloudLineup,
  BUILT_IN,
  CLOUD_SETUPS,
  cloudLineup,
  cloudPick,
  isFreeCloudModel,
  useUnder,
  type HostedModel,
} from '../src'

const shipped = cloudLineup()
afterEach(() => {
  applyCloudLineup(shipped)
})

const opus6: HostedModel = {
  ...shipped.models.find((m) => m.id === 'claude-opus-5-5')!,
  id: 'claude-opus-6',
  name: 'Claude Opus 6',
}

describe('the lineup Shiro Cloud publishes (docs/ai/setups.md)', () => {
  it('moves Best to a model the app did not ship with', () => {
    const next = {
      ...shipped,
      defaults: { ...shipped.defaults, max: 'claude-opus-6' },
      models: [...shipped.models, opus6],
    }
    expect(applyCloudLineup(next)).toBe(true)
    expect(cloudPick(useUnder('best', BUILT_IN['chat-edits']))).toBe('claude-opus-6')
    expect(cloudPick(useUnder('balanced', BUILT_IN['chat-edits']))).toBe('claude-sonnet-5-5')
    expect(cloudLineup().models.map((m) => m.id)).toContain('claude-opus-6')
    expect(applyCloudLineup(next)).toBe(false)
  })

  it('moves the opening and picture names with the lineup, like every other small job', () => {
    expect(cloudPick(BUILT_IN['opening'])).toBe(shipped.defaults.open)
    expect(cloudPick(BUILT_IN['picture-names'])).toBe(shipped.defaults.picture)
    const next = {
      ...shipped,
      defaults: { ...shipped.defaults, open: 'gpt-6-luna', picture: 'claude-sonnet-5-5' },
    }
    expect(applyCloudLineup(next)).toBe(true)
    expect(cloudPick(BUILT_IN['opening'])).toBe('gpt-6-luna')
    expect(cloudPick(BUILT_IN['picture-names'])).toBe('claude-sonnet-5-5')
  })

  it('writes the manuscript letter on whatever runs Max', () => {
    expect(cloudPick(BUILT_IN['manuscript-letter'])).toBe(shipped.defaults.max)
    const next = {
      ...shipped,
      defaults: { ...shipped.defaults, max: 'claude-opus-6' },
      models: [...shipped.models, opus6],
    }
    expect(applyCloudLineup(next)).toBe(true)
    expect(cloudPick(BUILT_IN['manuscript-letter'])).toBe('claude-opus-6')
  })

  it('keeps what it has when the lineup does not hold together', () => {
    expect(applyCloudLineup({ defaults: { max: 'x' }, models: [{ id: 'x' }] })).toBe(false)
    expect(applyCloudLineup(null)).toBe(false)
    // A task pointing at a model the lineup does not list keeps its model.
    applyCloudLineup({ ...shipped, defaults: { ...shipped.defaults, chat: 'nope' } })
    expect(cloudLineup().defaults.chat).toBe('claude-sonnet-5-5')
  })

  it('follows the free allowance the server runs', () => {
    applyCloudLineup({ ...shipped, free: ['claude-haiku-5-5'] })
    expect(isFreeCloudModel('claude-sonnet-5-5')).toBe(false)
    expect(isFreeCloudModel('claude-haiku-5-5')).toBe(true)
  })

  it('runs every text model on the free allowance', () => {
    for (const m of shipped.models) expect(isFreeCloudModel(m.id), m.id).toBe(true)
    expect(shipped.free).toContain('claude-fable-5-2')
  })

  it('offers each setup its own models, and takes the server’s', () => {
    expect(shipped.setups?.best).toEqual([
      'gpt-6.3-astra',
      'claude-fable-5-2',
      'claude-opus-5-5',
      'gemini-4-neon',
      'grok-4.7',
    ])
    expect(shipped.setups?.balanced[0]).toBe('gpt-6.2-sol')
    // The Astra before it still runs for a writer who chose it; no setup offers it.
    expect(shipped.models.map((m) => m.id)).toContain('gpt-6.2-astra')
    // Every model a setup offers is one Cloud runs.
    const ids = new Set(shipped.models.map((m) => m.id))
    for (const id of [...shipped.setups!.balanced, ...shipped.setups!.best])
      expect(ids.has(id), id).toBe(true)
    expect(
      applyCloudLineup({ ...shipped, setups: { balanced: ['claude-sonnet-5-5', 7, ''] } }),
    ).toBe(true)
    expect(CLOUD_SETUPS.balanced).toEqual(['claude-sonnet-5-5'])
    expect(CLOUD_SETUPS.best).toEqual(shipped.setups!.best)
    // An older server says nothing: the app keeps what it has.
    const old: Record<string, unknown> = { ...shipped }
    delete old.setups
    applyCloudLineup(old)
    expect(CLOUD_SETUPS.balanced).toEqual(['claude-sonnet-5-5'])
  })
})
