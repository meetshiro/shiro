import { liveEditingOn, type LiveText } from '@shiro/core'
import { computed } from 'vue'
import { useBackend } from '../backend/types'
import { useWorkspaceStore } from '../stores/workspace'

/**
 * Live editing (docs/coediting/README.md): in a cloud project with it on, each open scene's
 * editor is bound to the scene's shared text. Local projects never have it: their files are on
 * disk and nothing of them reaches the network.
 */
export function useLive() {
  const workspace = useWorkspaceStore()
  const cloud = useBackend().cloud ?? null
  const on = computed(() => {
    void workspace.version
    const id = workspace.currentId
    return !!id && !!cloud?.isCloud(id) && liveEditingOn(workspace.vault?.project)
  })
  /** The shared text of a scene, when live editing applies to it. */
  function textFor(sceneId: string | null | undefined): LiveText | null {
    if (!on.value || !sceneId) return null
    const v = workspace.vault
    const n = v?.node(sceneId)
    if (!v || !n || n.kind === 'folder') return null
    return v.fs.liveText?.(n.path) ?? null
  }
  return { on, textFor }
}
