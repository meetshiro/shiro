import { aiUseReport, readGenerated, type AiUseReport } from '@shiro/ai'
import { ref, watch } from 'vue'
import { useWorkspaceStore } from '../stores/workspace'

/** The AI use report for the open project, recomputed when the manuscript changes. */
export function useAiReport() {
  const workspace = useWorkspaceStore()
  const report = ref<AiUseReport | null>(null)
  let run = 0
  watch(
    () => [workspace.vault, workspace.version, workspace.world, workspace.worldVersion],
    async () => {
      const v = workspace.vault
      const w = workspace.world
      const mine = ++run
      // Images Shiro made for the World, read from their sidecars.
      const images = w
        ? await readGenerated(
            w.fs,
            w.list().flatMap((e) => e.media),
          ).catch(() => [])
        : []
      const r = v ? await aiUseReport(v, new Date(), images) : null
      if (mine === run) report.value = r
    },
    { immediate: true },
  )
  return report
}
