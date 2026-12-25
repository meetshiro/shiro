import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import StartSpark from '../src/components/start/StartSpark.vue'
import { useSparkDraft } from '../src/composables/useSparkDraft'
import { createShiroI18n } from '../src/i18n'

// Spark in a book saves each file on its Uploads board as it is added. Start pressed before one is
// saved says so, and reads once it is in; it used to do nothing and say nothing.

describe('StartSpark', () => {
  it('says the files are still saving, then reads once they are', async () => {
    const pinia = createPinia()
    const backend = new MemoryBackend({})
    const w = mount(
      {
        components: { StartSpark },
        setup() {
          const keeper = useSparkDraft({
            key: null,
            initial: () => ({
              text: 'An island that is not there.',
              files: [{ id: 0, name: 'notes.txt', kind: 'text' }],
            }),
          })
          return { keeper }
        },
        template: '<StartSpark ref="s" :keeper="keeper" @read="(...a) => $emit(\'read\', ...a)" />',
      },
      { global: { plugins: [pinia, createShiroI18n('en')], provide: { [BackendKey]: backend } } },
    )
    await flushPromises()
    const spark = w.findComponent(StartSpark)
    ;(spark.vm as unknown as { read: () => void }).read()
    await flushPromises()
    expect(w.emitted('read')).toBeUndefined()
    expect(w.find('[data-testid="start-spark-saving"]').text()).toContain('Saving your files first')
    // The file saved: Start goes on by itself, the line gone.
    const keeper = (w.vm as unknown as { keeper: ReturnType<typeof useSparkDraft> }).keeper
    keeper.draft.files[0]!.att = {
      name: 'notes.txt',
      path: 'World/Media/assets/notes.txt',
      kind: 'text',
      mime: 'text/plain',
      size: 3,
    }
    await flushPromises()
    expect(w.emitted('read')).toHaveLength(1)
    expect(w.find('[data-testid="start-spark-saving"]').exists()).toBe(false)
  })
})
