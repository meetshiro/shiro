import type { ImportSource } from '@shiro/core'
import { shallowRef } from 'vue'

/**
 * A file handed from Write to Home's import ("Is this a whole book?", Make it a new book
 * instead): Home opens its import dialog, which reads this file as if it had just been picked.
 */
export const importHandoff = shallowRef<ImportSource | null>(null)
