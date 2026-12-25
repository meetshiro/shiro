import { describe, expect, it } from 'vitest'
import { BUILT_IN, BUILT_IN_IDS, fillKind, kindOf, type ModelRef } from '../src'

const key = (provider: ModelRef['provider'], modelId: string): ModelRef => ({
  route: 'key',
  provider,
  modelId,
})
const anthropic = [
  key('anthropic', 'claude-opus-5-5'),
  key('anthropic', 'claude-sonnet-5-5'),
  key('anthropic', 'claude-haiku-5-5'),
]

describe('model kinds', () => {
  it('knows the kind of a model by any route', () => {
    expect(kindOf({ route: 'cloud', provider: 'shiro', modelId: 'gpt-6-luna' })).toBe('fast')
    expect(kindOf(key('anthropic', 'claude-haiku-5-5'))).toBe('fast')
    expect(kindOf(key('openrouter', 'anthropic/claude-sonnet-5-5'))).toBe('everyday')
    expect(kindOf(key('custom', 'my-model'))).toBeUndefined()
  })

  it('treats the small jobs as fast work', () => {
    const fast = BUILT_IN_IDS.filter((id) => BUILT_IN[id].size === 'fast').sort()
    expect(fast).toEqual(
      [
        'helpers',
        'opening',
        'picture-names',
        'reading',
        'suggestions',
        'titles',
        'trackers',
      ].sort(),
    )
  })

  it('fills Luna with Haiku when only an Anthropic key is there', () => {
    expect(fillKind({ kind: 'fast', modelId: 'gpt-6-luna' }, anthropic)?.modelId).toBe(
      'claude-haiku-5-5',
    )
  })

  it('keeps the same model when a key offers it, OpenRouter names included', () => {
    expect(
      fillKind({ kind: 'everyday', modelId: 'claude-sonnet-5-5' }, [
        key('openrouter', 'anthropic/claude-opus-5-5'),
        key('openrouter', 'anthropic/claude-sonnet-5-5'),
      ])?.modelId,
    ).toBe('anthropic/claude-sonnet-5-5')
  })

  it('knows Claude on OpenRouter by the dot OpenRouter writes', () => {
    // Listed in this order, the first of a kind would win: Fable for Opus, Sol for Sonnet.
    const listed = [
      key('openrouter', 'anthropic/claude-fable-5.2'),
      key('openrouter', 'openai/gpt-6.2-sol'),
      key('openrouter', 'anthropic/claude-opus-5.5'),
      key('openrouter', 'anthropic/claude-sonnet-5.5'),
    ]
    expect(fillKind({ kind: 'best', modelId: 'claude-opus-5-5' }, listed)?.modelId).toBe(
      'anthropic/claude-opus-5.5',
    )
    expect(fillKind({ kind: 'everyday', modelId: 'claude-sonnet-5-5' }, listed)?.modelId).toBe(
      'anthropic/claude-sonnet-5.5',
    )
    // A variant is another way to call a model, at another price: never "the same".
    expect(
      fillKind({ kind: 'everyday', modelId: 'claude-sonnet-5-5' }, [
        key('openrouter', 'anthropic/claude-sonnet-5.5:batch'),
        key('openrouter', 'openai/gpt-6.2-sol'),
      ])?.modelId,
    ).toBe('openai/gpt-6.2-sol')
  })

  it('takes the nearest kind, cheaper first for fast work', () => {
    const big = [key('anthropic', 'claude-opus-5-5'), key('anthropic', 'claude-sonnet-5-5')]
    expect(fillKind({ kind: 'fast' }, big)?.modelId).toBe('claude-sonnet-5-5')
    expect(fillKind({ kind: 'best' }, [key('anthropic', 'claude-haiku-5-5')])?.modelId).toBe(
      'claude-haiku-5-5',
    )
  })

  it('leaves models Shiro has not measured alone', () => {
    expect(fillKind({ kind: 'fast' }, [key('custom', 'my-model')])).toBeNull()
  })
})
