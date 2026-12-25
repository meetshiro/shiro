import type { DayStats } from '@shiro/core'
import { shallowRef } from 'vue'

/**
 * The writer's days across every book, as the writer store merges them (stores/writer.ts). Kept
 * apart so the workspace store can read them for the day's goal without the two stores' types
 * depending on each other.
 */
export const writerDays = shallowRef<Record<string, DayStats>>({})
