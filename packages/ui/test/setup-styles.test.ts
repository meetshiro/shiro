import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SetupStyles from '../src/components/home/SetupStyles.vue'
import { createShiroI18n } from '../src/i18n'

// With AI's style question (SetupStyles.vue): a style in the writer's own words.

describe('the style in the writer’s own words', () => {
  it('emptied, lets go of the words kept before', async () => {
    const q = {
      id: 'style',
      question: 'How should it read?',
      type: 'choice',
      step: 'style',
      into: 'style',
      choices: [{ id: 'own', label: 'Shiro’s own' }],
      default: 'own',
    }
    const w = mount(SetupStyles, {
      props: {
        q: q as never,
        picked: 'describe',
        own: 'Wry, present tense.',
        labelledby: 'l',
        testid: 's',
      },
      global: { plugins: [createShiroI18n('en')] },
    })
    const input = w.get('input')
    await input.setValue('')
    await input.trigger('blur')
    expect(w.emitted('own')).toEqual([['']])
  }, 60_000)
})
