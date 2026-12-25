import { afterEach, describe, expect, it } from 'vitest'
import { displayName, noteListed, pickOf, profileOf, recommendedModels } from '../src/catalogue'

// Ids as OpenRouter's public /models listed them on 2026-11-23: dots in Claude's versions,
// Gemini 4's element names, `:batch` variants.
describe('profiles of models the catalogue does not list', () => {
  afterEach(() => noteListed('openrouter', []))

  it('gives current Gemini, GPT and Claude models the Agent harness', () => {
    for (const id of [
      'google/gemini-4-argon',
      'google/gemini-4-carbon',
      'google/gemini-3.8-flash',
      'openai/gpt-6.2-astra-pro',
      'openai/gpt-5.6-luna-pro',
    ]) {
      const p = profileOf('openrouter', id)
      expect(p.harness, id).toBe('agent')
      expect(p.max, id).toBe(false)
      expect(p.context, id).toBeGreaterThanOrEqual(128000)
    }
    expect(profileOf('google', 'gemini-4-hydrogen').harness).toBe('agent')
    expect(profileOf('openai', 'gpt-6.1-terra').harness).toBe('agent')
  })

  it('reads Claude versions written with a dot, and drops OpenRouter variants', () => {
    expect(profileOf('openrouter', 'anthropic/claude-sonnet-5.5')).toEqual(
      profileOf('anthropic', 'claude-sonnet-5-5'),
    )
    expect(profileOf('openrouter', 'anthropic/claude-opus-5.5:batch').max).toBe(true)
    expect(profileOf('openrouter', 'anthropic/claude-fable-5.2').harness).toBe('agent')
    expect(displayName('openrouter', 'anthropic/claude-sonnet-5.5')).toBe(
      displayName('anthropic', 'claude-sonnet-5-5'),
    )
    expect(pickOf('openrouter', 'anthropic/claude-sonnet-5.5')?.id).toBe('claude-sonnet-5-5')
    // A variant is never a default of its own.
    expect(pickOf('openrouter', 'anthropic/claude-sonnet-5.5:batch')).toBeUndefined()
    expect(
      recommendedModels('openrouter', [
        { id: 'anthropic/claude-sonnet-5.5' },
        { id: 'anthropic/claude-sonnet-5.5:batch' },
        { id: 'openai/gpt-6.1-terra' },
      ]),
    ).toEqual(['anthropic/claude-sonnet-5.5'])
  })

  it('keeps old, media and unknown models on Guided', () => {
    expect(profileOf('openrouter', 'google/gemini-omni-1.2-flash').harness).toBe('guided')
    expect(profileOf('openrouter', 'google/gemini-nano-banana-2.1').harness).toBe('guided')
    expect(profileOf('openrouter', 'google/gemini-2.5-pro').harness).toBe('guided')
    expect(profileOf('openai', 'gpt-4o').harness).toBe('guided')
    expect(profileOf('openai', 'gpt-6-image').harness).toBe('guided')
    expect(profileOf('custom', 'my-model').harness).toBe('guided')
  })

  it('trusts what the provider lists about tools and context', () => {
    noteListed('openrouter', [
      { id: 'qwen/qwen3.8-max', context: 262144, tools: true, structured: false },
      { id: 'some/old-model', context: 4096, tools: false },
      { id: 'some/small-model', context: 32768, tools: true, structured: true },
      { id: 'google/gemini-4-argon', context: 200000, tools: true },
    ])
    expect(profileOf('openrouter', 'qwen/qwen3.8-max')).toMatchObject({
      harness: 'agent',
      structuredOutput: 'prompt',
      context: 262144,
      max: false,
    })
    expect(profileOf('openrouter', 'some/old-model').harness).toBe('guided')
    // Too little room for Shiro's tools.
    expect(profileOf('openrouter', 'some/small-model').harness).toBe('guided')
    expect(profileOf('openrouter', 'google/gemini-4-argon').context).toBe(200000)
    // A model the catalogue measured keeps its own profile.
    expect(profileOf('openrouter', 'google/gemini-4-neon').max).toBe(true)
  })
})
