import { describe, expect, it } from 'vitest'
import { plainMarkdown } from '../src/prose/analyze'

describe('plainMarkdown', () => {
  it('reads Markdown typed in a rich field as plain text', () => {
    expect(plainMarkdown('**Storm** comes *early*')).toBe('Storm comes early')
    expect(plainMarkdown('- the lamp\n- the ferry')).toBe('the lamp the ferry')
    expect(plainMarkdown('# Idea\n\n> quoted')).toBe('Idea\nquoted')
    expect(plainMarkdown('\\#idea and snake\\_case, 2 \\* 3')).toBe('#idea and snake_case, 2 * 3')
    expect(plainMarkdown('a\\\nb')).toBe('a b')
    expect(plainMarkdown('see [[Mara]] and [the site](https://x.org) <https://y.org>')).toBe(
      'see Mara and the site https://y.org',
    )
    expect(plainMarkdown('==marked== and `code`')).toBe('marked and code')
  })
})
