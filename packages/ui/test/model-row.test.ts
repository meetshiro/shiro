import { describe, expect, it } from 'vitest'
import { contextSize, splitName } from '../src/components/settings/ModelRow.vue'

describe('model rows', () => {
  it('set the version apart, and drop the brand the header already names', () => {
    expect(splitName('Claude Opus 5.5', /^Claude\s+/)).toEqual({ name: 'Opus', version: '5.5' })
    expect(splitName('Claude Opus 5.5')).toEqual({ name: 'Claude Opus', version: '5.5' })
    expect(splitName('GPT-6.1 Sol')).toEqual({ name: 'GPT-6.1 Sol', version: '' })
    expect(splitName('Gemma 4 E4B')).toEqual({ name: 'Gemma 4 E4B', version: '' })
  })

  it('give context in the unit each kind of model counts in', () => {
    expect(contextSize(131072)).toEqual({ k: 128 })
    expect(contextSize(800000)).toEqual({ k: 800 })
    expect(contextSize(200000)).toEqual({ k: 200 })
    expect(contextSize(1000000)).toEqual({ m: 1 })
  })
})
