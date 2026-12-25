import { describe, expect, it } from 'vitest'
import { mentionRuns, tagEndingAt, taggedLabels } from '../src/components/shell/mentionTags'

const tags = (text: string, labels: string[]) =>
  mentionRuns(text, labels)
    .filter((r) => r.tag)
    .map((r) => r.text)

describe('@ tags in the message box', () => {
  it('keeps plain text whole when nothing is tagged', () => {
    expect(mentionRuns('What happens next?', ['Rousse'])).toEqual([
      { text: 'What happens next?', tag: false },
    ])
    expect(mentionRuns('', ['Rousse'])).toEqual([])
  })

  it('splits the text around each tag, names with spaces included', () => {
    expect(mentionRuns('Does @Rousse know about @Salt Flats?', ['Rousse', 'Salt Flats'])).toEqual([
      { text: 'Does ', tag: false },
      { text: '@Rousse', tag: true },
      { text: ' know about ', tag: false },
      { text: '@Salt Flats', tag: true },
      { text: '?', tag: false },
    ])
  })

  it('prefers the longest name and needs a word boundary on both sides', () => {
    expect(tags('@Scene 12 then @Scene 1.', ['Scene 1', 'Scene 12'])).toEqual([
      '@Scene 12',
      '@Scene 1',
    ])
    expect(tags('@Roussel and mail@Rousse', ['Rousse'])).toEqual([])
    expect(tags("(@Rousse's letter)", ['Rousse'])).toEqual(['@Rousse'])
  })

  it('treats names as text, not patterns', () => {
    expect(tags('@A.B and @AxB', ['A.B'])).toEqual(['@A.B'])
  })

  it('lists the labels tagged', () => {
    expect([...taggedLabels('@Rousse and @Mara', ['Rousse', 'Mara', 'Iris'])]).toEqual([
      'Rousse',
      'Mara',
    ])
  })

  it('finds the tag that ends at the caret', () => {
    const text = 'Ask @Rousse now'
    expect(tagEndingAt(text, ['Rousse'], 11)).toBe(4)
    expect(tagEndingAt(text, ['Rousse'], 12)).toBeNull()
    expect(tagEndingAt(text, ['Rousse'], 3)).toBeNull()
  })
})
