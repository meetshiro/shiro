import { describe, expect, it } from 'vitest'
import { pickOf, recommendedModels } from '../src'

const anthropic = [
  { id: 'claude-opus-4-8' },
  { id: 'claude-haiku-5-5' },
  { id: 'claude-fable-5' },
  { id: 'claude-sonnet-5-5' },
  { id: 'claude-opus-5-5' },
]

describe('recommendedModels', () => {
  it('turns on only the catalogue picks, best first', () => {
    expect(recommendedModels('anthropic', anthropic)).toEqual([
      'claude-opus-5-5',
      'claude-sonnet-5-5',
      'claude-haiku-5-5',
    ])
  })
  it('finds the picks under their maker on OpenRouter', () => {
    const listed = [{ id: 'meta/llama-9' }, { id: 'anthropic/claude-sonnet-5-5' }]
    expect(recommendedModels('openrouter', listed)).toEqual(['anthropic/claude-sonnet-5-5'])
    expect(pickOf('openrouter', 'anthropic/claude-sonnet-5-5')?.pick).toBe('everyday')
  })
  it('does not take another provider’s pick', () => {
    expect(pickOf('openai', 'claude-opus-5-5')).toBeUndefined()
  })
  it('keeps everything on when it knows none of the models, and for a custom server', () => {
    expect(recommendedModels('mistral', [{ id: 'a' }, { id: 'b' }])).toEqual(['a', 'b'])
    expect(recommendedModels('custom', anthropic)).toHaveLength(5)
  })
})
