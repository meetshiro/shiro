import type { CourseListing } from '@shiro/core'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { defineComponent, reactive } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import AiSwitch from '../src/components/settings/AiSwitch.vue'
import PrivacyPage from '../src/components/settings/PrivacyPage.vue'
import { createShiroI18n } from '../src/i18n'
import { useAiStore } from '../src/stores/ai'
import { useCoursesStore } from '../src/stores/courses'

// The phone apps, installed from a store (backend.store): no hosted AI runs before the writer
// allowed it on this device, and their account's own choice stays as it is (ai-consent.ts).
const account = reactive({ account: { id: 'u1' } as { id: string } | null })

function app(store = true) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const backend = Object.assign(new MemoryBackend({}), {
    store,
    cloud: { state: account },
  }) as unknown as Backend
  const global = {
    plugins: [pinia, createShiroI18n('en')],
    provide: { [BackendKey as symbol]: backend },
  }
  const w = mount(AiSwitch, { global })
  let courses!: ReturnType<typeof useCoursesStore>
  const privacy = () => mount(PrivacyPage, { global, props: { project: null } }).text()
  const Reads = defineComponent({
    setup() {
      courses = useCoursesStore()
      return () => null
    },
  })
  mount(Reads, { global })
  return { w, ai: useAiStore(), courses, privacy }
}

beforeEach(() => {
  localStorage.clear()
  account.account = { id: 'u1' }
})

describe('the consent to hosted AI in a phone app from a store', () => {
  it('keeps AI off until the writer allows it, and leaves the account’s choice alone', () => {
    const { ai } = app()
    expect(ai.asksConsent).toBe(true)
    expect(ai.disabled).toBe(true)
    expect(ai.off).toBe(true)
    expect(ai.chosenReach).toBe('all')
    ai.setConsent('yes')
    expect(ai.asksConsent).toBe(false)
    expect(ai.disabled).toBe(false)
    expect(ai.reach).toBe('all')
  })

  it('does not ask again after a no, until the writer turns AI on', async () => {
    const { w, ai } = app()
    ai.setConsent('no')
    expect(ai.asksConsent).toBe(false)
    expect(ai.disabled).toBe(true)
    expect(ai.chosenReach).toBe('all')
    await w.findAll('[role="radio"]').at(-1)!.trigger('click')
    await flushPromises()
    expect(ai.asksConsent).toBe(true)
    expect(ai.disabled).toBe(true)
  })

  it('remembers the answer for each account', () => {
    app().ai.setConsent('yes')
    expect(app().ai.disabled).toBe(false)
    account.account = { id: 'u2' }
    expect(app().ai.asksConsent).toBe(true)
  })

  it('asks nothing while the account has AI off, or outside a store’s app', () => {
    const { ai } = app()
    ai.reach = 'off'
    expect(ai.asksConsent).toBe(false)
    const web = app(false).ai
    expect(web.asksConsent).toBe(false)
    expect(web.disabled).toBe(false)
  })
})

describe('a phone app from a store', () => {
  // As docs/app-store/privacy-answers.md declares it in the private repository.
  it('says that an account’s words and AI use are counted', () => {
    const said = app().privacy()
    expect(said).toContain('counts the words written each day')
    expect(said).not.toContain('no usage data')
  })

  it('shows what a course is, never its price', () => {
    const listing = { prices: { cad: 4900, usd: 3900, eur: 3900 } } as unknown as CourseListing
    expect(app().courses.priceOf(listing)).toBe('')
    expect(app(false).courses.priceOf(listing)).not.toBe('')
  })
})
