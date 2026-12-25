import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import AuthorshipReplay from '../src/components/write/AuthorshipReplay.vue'
import { createShiroI18n } from '../src/i18n'

// Write and Publish both keep the replay mounted and closed, with no scene, so its setup runs
// each time one of them opens.

describe('AuthorshipReplay', () => {
  it('mounts closed without an error', async () => {
    const errors: unknown[] = []
    const wrapper = mount(AuthorshipReplay, {
      props: { scene: null, title: '' },
      global: {
        plugins: [createPinia(), createShiroI18n('en')],
        provide: { [BackendKey]: new MemoryBackend({}) },
        config: { errorHandler: (err) => void errors.push(err) },
      },
    })
    await flushPromises()
    expect(errors).toEqual([])
    wrapper.unmount()
  })
})
