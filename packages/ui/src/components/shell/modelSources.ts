import type { ModelRef } from '@shiro/ai'
import { ref } from 'vue'

/** Where a model runs, as the writer knows it: Shiro, their keys, this computer. */
export type Source = 'cloud' | 'keys' | 'local'
export const SOURCES: Source[] = ['cloud', 'keys', 'local']

export const sourceOf = (r: ModelRef): Source =>
  r.route === 'cloud' ? 'cloud' : r.route === 'local' ? 'local' : 'keys'

/** The model menus' source filter, shared by every menu for the session: a view, not a choice. */
export const sourceFilter = ref<Source | 'all'>('all')
