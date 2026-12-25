import { BUILTIN_SKILLS } from '@shiro/ai'
import { createFieldEditor, fieldHolds, fieldMarkdown } from '@shiro/editor'
import { describe, expect, it } from 'vitest'

// The skill page writes instructions in a Tiptap field whose value is Markdown (SkillText.vue):
// opening a skill and saving it untouched must give back SKILL.md's body as it was, sections a
// voice keeps (## How <name> talks, ## After the first chapter) among them.
const voice = [
  '## How Ada talks',
  '',
  '- **Short lines.** She cuts people off.',
  '- Says “darling” a lot, *never* “honey”.',
  '',
  '## After the first chapter',
  '',
  '1. Fewer adverbs.',
  '2. More weather.',
  '',
  '> A line she would say.',
  '',
  'A closing paragraph with `code` and a [link](https://example.com).',
].join('\n')

const roundTrip = (md: string) => {
  const ed = createFieldEditor({ markdown: md, lang: 'en' })
  const out = fieldMarkdown(ed)
  ed.destroy()
  return out
}

describe('skill text', () => {
  it('keeps a voice skill’s sections as written', () => {
    expect(fieldHolds(voice)).toBe(true)
    expect(roundTrip(voice)).toBe(voice)
  })
  it('keeps every built-in skill’s words and lines (a list may gain a blank line before it)', () => {
    const lines = (md: string) => md.split('\n').filter((l) => l.trim())
    for (const s of BUILTIN_SKILLS) {
      if (!fieldHolds(s.body)) continue
      expect(lines(roundTrip(s.body)), s.name).toEqual(lines(s.body))
    }
  })
  it('shows a table as plain text rather than lose it', () => {
    expect(fieldHolds('| a | b |\n| - | - |\n| 1 | 2 |')).toBe(false)
  })
})
