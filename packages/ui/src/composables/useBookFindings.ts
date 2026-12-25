import { computed } from 'vue'
import { useStoryStore } from '../stores/story'
import { useWorkspaceStore } from '../stores/workspace'

const RANK: Record<string, number> = { error: 0, warning: 1, info: 2 }

/**
 * What World › Checks found in the open book and is still open, most serious first: findings with
 * a passage in one of its scenes, or about no scene at all. The book's panel lists them.
 */
export function useBookFindings() {
  const story = useStoryStore()
  const workspace = useWorkspaceStore()
  const here = computed(() => {
    void workspace.version
    return new Set(workspace.vault?.scenes().map((n) => n.id) ?? [])
  })
  const findings = computed(() =>
    story.findings
      .filter(
        (f) =>
          !story.isDismissed(f.id) &&
          (!f.passages.length || f.passages.some((p) => here.value.has(p.scene))),
      )
      .sort((a, b) => (RANK[a.severity] ?? 3) - (RANK[b.severity] ?? 3)),
  )
  return { here, findings }
}
