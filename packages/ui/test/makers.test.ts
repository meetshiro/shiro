import { describe, expect, it } from 'vitest'
import { byMaker, makerName, makerOf } from '../src/components/settings/makers'

describe('makers', () => {
  it('reads the maker from a maker, an owner, an ID or a name', () => {
    expect(makerOf('ByteDance')).toBe('bytedance')
    expect(makerOf('openai/gpt-6.1-sol')).toBe('openai')
    expect(makerOf('fal-ai/flux/dev')).toBe('bfl')
    expect(makerOf('black-forest-labs')).toBe('bfl')
    expect(makerOf('Pruna AI')).toBe('pruna')
    expect(makerOf('qwen/qwen3-max')).toBe('alibaba')
    expect(makerOf('x-ai/grok-5')).toBe('xai')
    expect(makerOf('someone')).toBeUndefined()
    expect(makerOf(undefined, 'Wan 3')).toBe('alibaba')
  })

  it('names a maker it has no mark for after its owner', () => {
    expect(makerName(undefined, 'acme-labs')).toBe('Acme Labs')
    expect(makerName('bfl')).toBe('Black Forest Labs')
  })

  it('groups a list under its makers in the order they first appear', () => {
    const list = ['openai/a', 'google/b', 'openai/c', 'acme/d']
    const groups = byMaker(list, (id) => [id.split('/')[0], id])
    expect(groups.map((g) => [g.name, g.items])).toEqual([
      ['OpenAI', ['openai/a', 'openai/c']],
      ['Google', ['google/b']],
      ['Acme', ['acme/d']],
    ])
  })
})
