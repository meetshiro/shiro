import { describe, expect, it } from 'vitest'
import * as core from '../src'

// Turning a book into a script, in the languages Shiro is written in: the project's name and the
// language the model is told to write in.
describe('a script made from a book', () => {
  it.each([
    ['fr', 'scénario', 'pièce'],
    ['de', 'Drehbuch', 'Theaterstück'],
    ['es', 'guion', 'obra de teatro'],
    ['hi', 'पटकथा', 'नाटक'],
    ['ja', '脚本', '戯曲'],
  ])('is named in %s', (lang, film, play) => {
    expect(core.scriptProjectTitle('X', 'screenplay', lang)).toBe(`X (${film})`)
    expect(core.scriptProjectTitle('X', 'stage-play', lang)).toBe(`X (${play})`)
  })
})
