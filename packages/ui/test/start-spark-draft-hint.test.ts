import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import StartSpark from '../src/components/start/StartSpark.vue'
import { useSparkDraft } from '../src/composables/useSparkDraft'
import { DRAFT_WORDS, looksLikeDraft, readsLikeDraft } from '../src/draftHint'
import { createShiroI18n } from '../src/i18n'

// A manuscript dropped into the idea box was read as notes, cut to the model's window: the spec's
// "This looks like a draft. Import it instead?" was not there.

const prose = (words: number) => Array.from({ length: words }, () => 'tide').join(' ')
const manuscript = (heads: string[], words = DRAFT_WORDS + 300) =>
  heads.map((h) => `${h}\n\n${prose(Math.ceil(words / heads.length))}`).join('\n\n')

describe('A draft given to the idea', () => {
  it('reads as one when long, with chapter-like headings', async () => {
    expect(readsLikeDraft(manuscript(['# One', '# Two', '# Three']))).toBe(true)
    expect(readsLikeDraft(manuscript(['Chapter 1', 'Chapter 2', 'Chapitre 3']))).toBe(true)
    // Too short, or headings too few: notes.
    expect(readsLikeDraft(manuscript(['# One', '# Two', '# Three'], 2000))).toBe(false)
    expect(readsLikeDraft(manuscript(['# One', '# Two']))).toBe(false)
    const md = new File([manuscript(['## Prologue', '## Part one', '## Part two'])], 'book.md')
    expect(await looksLikeDraft(md)).toBe(true)
    // A kind a draft is not written in.
    expect(await looksLikeDraft(new File([manuscript(['# A', '# B', '# C'])], 'data.json'))).toBe(
      false,
    )
  })

  it('offers the import in the idea box, with the file handed over', async () => {
    const w = mount(
      {
        components: { StartSpark },
        setup() {
          const keeper = useSparkDraft({ key: null })
          return { keeper }
        },
        template:
          '<StartSpark ref="s" later :keeper="keeper" @import="(f) => $emit(\'import\', f)" />',
      },
      {
        global: {
          plugins: [createPinia(), createShiroI18n('en')],
          provide: { [BackendKey]: new MemoryBackend({}) },
        },
      },
    )
    await flushPromises()
    const spark = w.findComponent(StartSpark).vm as unknown as { add: (f: File[]) => void }
    spark.add([new File(['A lighthouse keeper.'], 'notes.txt')])
    await vi.waitFor(() => expect(w.text()).toContain('notes.txt'))
    expect(w.find('[data-testid="start-spark-draft"]').exists()).toBe(false)
    const book = new File([manuscript(['# One', '# Two', '# Three'])], 'The Island.md')
    spark.add([book])
    await vi.waitFor(() =>
      expect(w.find('[data-testid="start-spark-draft"]').text()).toContain(
        'The Island.md looks like a draft.',
      ),
    )
    await w.find('[data-testid="start-spark-import"]').trigger('click')
    expect(w.emitted('import')?.[0]).toEqual([book])
  })
})
