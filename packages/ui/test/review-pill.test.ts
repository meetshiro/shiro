import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ReviewPill from '../src/components/base/ReviewPill.vue'
import { createShiroI18n } from '../src/i18n'

// The pill wears Shiro's ensō only for what Shiro wrote (docs/design, "AI actions"): changes the
// writer suggested by hand, in Suggest, show Suggest's own mark instead.
const pill = (ai?: boolean) =>
  mount(ReviewPill, {
    props: { count: 1, ...(ai === undefined ? {} : { ai }) },
    global: { plugins: [createShiroI18n('en')] },
  })

describe('the review pill', () => {
  it('shows the ensō for Shiro’s suggestions', () => {
    const w = pill()
    expect(w.find('[data-ai-mark]').exists()).toBe(true)
    expect(w.find('[data-testid="review-human"]').exists()).toBe(false)
  })

  it('shows Suggest’s mark, not the ensō, for the writer’s own tracked changes', () => {
    const w = pill(false)
    expect(w.find('[data-ai-mark]').exists()).toBe(false)
    expect(w.find('[data-testid="review-human"]').exists()).toBe(true)
    expect(w.text()).toContain('1 waiting')
  })
})
