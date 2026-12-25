import { storeToRefs } from 'pinia'
import { computed } from 'vue'
import { useWriterStore } from '../stores/writer'

export type { HomeProject, WriterRun } from '../stores/writer'

/**
 * Projects with their activity (where the writer stopped, daily words, goals) for Home and
 * Progress, and the writer's run across them (stores/writer.ts).
 */
export function useHome() {
  const writer = useWriterStore()
  const { items, loading, days, today } = storeToRefs(writer)
  const run = computed(() => writer.run)
  return { items, loading, days, today, run, load: writer.load }
}
