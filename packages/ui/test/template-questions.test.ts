import { parseItemTemplate, type AvailableTemplate, type ItemTemplate } from '@shiro/core'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  questionControl,
  questionPreview,
  startingAnswers,
} from '../src/components/templates/questionSheet'
import { useTemplateQuestionsStore } from '../src/stores/templateQuestions'

// The sheet a template that asks opens before its item is made (docs/templates/README.md,
// “Questions when an item is made”): what it shows beside its questions, and when it opens at all.

const parse = (text: string, id: string) => {
  const r = parseItemTemplate(text, id)
  if (!r.template || r.problems.length) throw new Error(r.problems.join('; '))
  return r.template
}

const LETTER = parse(
  `---
template: scene
name: Letter
label: Post
synopsis: 'A letter from {{who}} to {{to}}.'
ask:
  - id: who
    question: Who writes?
    into: var.who
    choices:
      - { id: her, label: She writes, value: '{{cast.lead-1}}' }
      - { id: him, label: He writes, value: Jon, variant: letter-from-him }
  - { id: to, question: To whom?, type: name, into: var.to, default: her sister }
  - { id: voice, question: In whose point of view?, type: text, into: pov }
---

# The letter

> What does {{who}} want {{to}} to know?
`,
  'letter',
)
const FROM_HIM = parse(
  `---
template: scene
name: Letter from him
---

> Why does he write now?
`,
  'letter-from-him',
)
const vars = { values: { 'cast.lead-1': 'Mara' } }

describe('the sheet’s preview', () => {
  it('starts on the defaults, and shows the prompts, synopsis, point of view and label they make', () => {
    const answers = startingAnswers(LETTER)
    expect(answers).toEqual({ who: 'her', to: 'her sister', voice: '' })
    expect(questionPreview(LETTER, answers, [], vars)).toEqual({
      name: 'Letter',
      title: '',
      pov: '',
      label: 'Post',
      synopsis: 'A letter from Mara to her sister.',
      prompts: ['What does Mara want her sister to know?'],
      text: '# The letter',
      scenes: [],
      fields: [],
    })
  })

  it('follows the answers, a variant picked shown as the template it makes', () => {
    const p = questionPreview(LETTER, { who: 'her', to: 'Jon', voice: 'cast.lead-1' }, [], vars)
    expect(p.prompts).toEqual(['What does Mara want Jon to know?'])
    expect(p.pov).toBe('Mara')
    const him = questionPreview(LETTER, { who: 'him' }, [FROM_HIM], vars)
    expect(him.name).toBe('Letter from him')
    expect(him.prompts).toEqual(['Why does he write now?'])
  })

  it('shows a chapter’s scenes and an entry’s field prompts', () => {
    const chapter = parse(
      `---
template: chapter
name: Reveal
ask:
  - { id: culprit, question: Who did it?, type: name, into: var.culprit, default: the cook }
  - { id: lens, question: Whose eyes?, type: name, into: pov }
scenes:
  - { title: 'Unmasking {{culprit}}' }
  - { title: 'After', pov: Ines, label: Then }
---
`,
      'reveal',
    )
    expect(questionPreview(chapter, { lens: 'Mara' }).scenes).toEqual([
      { title: 'Unmasking the cook', pov: 'Mara' },
      { title: 'After', pov: 'Ines', label: 'Then' },
    ])
    const witness = parse(
      `---
template: entry
name: Witness
kind: character
ask:
  - { id: saw, question: What did they see?, type: text, into: var.saw }
  - { id: name, question: Their name?, type: name, into: title }
fields:
  story: Why do they say they saw {{saw}}?
---
`,
      'witness',
    )
    const p = questionPreview(witness, { saw: 'a light', name: 'Old Pell' })
    expect(p.title).toBe('Old Pell')
    expect(p.fields).toEqual([{ key: 'story', prompt: 'Why do they say they saw a light?' }])
  })

  it('answers a choice with cards, a name with a line, a text with a field', () => {
    expect(LETTER.ask!.map(questionControl)).toEqual(['choices', 'line', 'text'])
  })
})

describe('when the sheet opens', () => {
  beforeEach(() => setActivePinia(createPinia()))
  const available = (t: ItemTemplate) => ({ ...t, where: 'own' }) as AvailableTemplate<ItemTemplate>

  it('does not for a template that asks nothing: the item is made at once', async () => {
    const s = useTemplateQuestionsStore()
    await expect(s.ask(available(FROM_HIM))).resolves.toEqual({})
    expect(s.asking).toBeNull()
  })

  it('waits for Confirm, or makes nothing on Cancel', async () => {
    const s = useTemplateQuestionsStore()
    const confirmed = s.ask(available(LETTER))
    expect(s.asking?.template.id).toBe('letter')
    s.answer({ who: 'him' })
    await expect(confirmed).resolves.toEqual({ who: 'him' })
    const cancelled = s.ask(available(LETTER))
    s.answer(null)
    await expect(cancelled).resolves.toBeNull()
    expect(s.asking).toBeNull()
  })
})
