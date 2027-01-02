import { shallowRef } from 'vue'

/**
 * Write's count as its line under the text would say it (WordCount), for the phone's ⋯ menu: the
 * screen is the text's there. `next` shows the next unit; a chapter's page has one count only.
 */
export const phoneCount = shallowRef<{ text: string; next?: () => void } | null>(null)
