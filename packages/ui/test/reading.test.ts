import { describe, expect, it } from 'vitest'
import { proseHandler, type SceneCounts } from '../src/prose/engine'

// The Board's reading grades are counted where the prose report is: the worker hands back each
// scene's counts as it is sent, and forgets a scene once it is gone.
describe('reading grades in the prose worker', () => {
  it('counts each scene sent, and drops the scenes gone', async () => {
    const handle = proseHandler()
    const first = (await handle({
      type: 'book',
      lang: 'en',
      scenes: { a: '# Quay\n\nThe cat sat on the *mat*. We had fun.', b: 'One two three.' },
    })) as SceneCounts
    // The heading reads as a sentence of its own, as in the prose report.
    expect(first.a).toMatchObject({ words: 10, sentences: 3 })
    expect(first.b).toMatchObject({ words: 3, sentences: 1 })
    const next = (await handle({ type: 'book', lang: 'en', scenes: { b: null } })) as SceneCounts
    expect(next).toEqual({ b: null })
  })
})
