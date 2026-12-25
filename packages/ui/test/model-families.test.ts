import { describe, expect, it } from 'vitest'
import { bareName, familyOf } from '../src/components/shell/modelFamilies'

describe('bareName', () => {
  it('drops the maker a service puts before the name', () => {
    expect(bareName('OpenAI: GPT-6.1 Sol')).toBe('GPT-6.1 Sol')
    expect(bareName('Google: Gemini 4 Neon')).toBe('Gemini 4 Neon')
    expect(familyOf(bareName('Anthropic: Claude Opus 5.5'))).toEqual({
      family: 'Claude',
      short: 'Opus 5.5',
    })
  })
  it('leaves names without one alone', () => {
    expect(bareName('Claude Sonnet 5.5')).toBe('Claude Sonnet 5.5')
    expect(bareName('gemma-4-26b-q4.gguf')).toBe('gemma-4-26b-q4.gguf')
  })
})

describe('familyOf', () => {
  it('says the family once and keeps the rest of the name', () => {
    expect(familyOf('Claude Haiku 5.5')).toEqual({ family: 'Claude', short: 'Haiku 5.5' })
    expect(familyOf('Mistral Small 4')).toEqual({ family: 'Mistral', short: 'Small 4' })
  })
  it('keeps the family in the name when only a number would be left', () => {
    expect(familyOf('Gemma 4 E2B')).toEqual({ family: 'Gemma', short: 'Gemma 4 E2B' })
    expect(familyOf('GPT-6.1 Sol')).toEqual({ family: 'GPT', short: 'GPT-6.1 Sol' })
    expect(familyOf('Qwen 3.6 35B')).toEqual({ family: 'Qwen', short: 'Qwen 3.6 35B' })
  })
  it('leaves names it does not know alone', () => {
    expect(familyOf('my-finetune-q4')).toEqual({ family: null, short: 'my-finetune-q4' })
    expect(familyOf('claudette 2')).toEqual({ family: null, short: 'claudette 2' })
  })
})
