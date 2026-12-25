import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { defineComponent } from 'vue'
import { describe, expect, it, beforeEach } from 'vitest'
import { BackendKey } from '../src/backend/types'
import { MemoryBackend } from '../src/backend/memory'
import { createShiroI18n } from '../src/i18n'
import { useDecksStore } from '../src/stores/decks'

// What's wrong (docs/decks.md): a worksheet's answers are kept on this device as they are typed,
// by deck and by recipe (or template card), so a writer who leaves finds them again.

function store() {
  let s!: ReturnType<typeof useDecksStore>
  const Probe = defineComponent({
    setup() {
      s = useDecksStore()
      return () => null
    },
  })
  mount(Probe, {
    global: {
      plugins: [createShiroI18n(), createPinia()],
      provide: { [BackendKey as symbol]: new MemoryBackend({ projects: {} }) },
    },
  })
  return s
}

describe('a worksheet’s answers', () => {
  beforeEach(() => localStorage.clear())

  it('come back after the deck is opened again', () => {
    store().setAnswers('story', 'it-drags', ['By the harvest.', ''])
    expect(store().answers('story', 'it-drags')).toEqual(['By the harvest.', ''])
  })

  it('belong to one deck and one worksheet', () => {
    const s = store()
    s.setAnswers('story', 'it-drags', ['One.'])
    expect(s.answers('story', 'card:S-15')).toEqual([])
    expect(s.answers('character', 'it-drags')).toEqual([])
  })
})
