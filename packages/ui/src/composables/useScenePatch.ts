import { analyzerFor } from '@shiro/ai'
import { fieldsOf, type BinderNode } from '@shiro/core'
import { useBoardRights } from './useBoardRights'
import { useWorkspaceStore } from '../stores/workspace'

/**
 * Writes a change to a scene's front matter, the way the details panel always has: what a field
 * Shiro fills (or filled) held goes to its earlier values, and editing a value Shiro filled makes
 * it the writer's, so its AI dot goes (docs/analysis 6.4). The details panel and List mode's cells
 * both write through it, so a value edited in either keeps its history the same way.
 */
export function useScenePatch() {
  const workspace = useWorkspaceStore()
  const rights = useBoardRights()

  /** Whether the writer's role lets them change the scene. */
  function mayEdit(id: string): boolean {
    const n = workspace.vault?.node(id)
    return !!n && n.kind === 'scene' && rights.value.scene(n.path)
  }

  async function write(id: string, p: Record<string, unknown>) {
    const v = workspace.vault
    const node = v?.node(id) as BinderNode | undefined
    if (!v || !node || !mayEdit(id)) return
    const analyzerOf = (key: string) => analyzerFor({ fields: fieldsOf(v) }, key)
    const meta = node.meta ?? {}
    const dots = Array.isArray(meta.ai_filled) ? (meta.ai_filled as string[]) : []
    const leaving = Object.keys(p)
      .filter((k) => k !== 'ai_filled' && (dots.includes(k) || !!analyzerOf(k)))
      .filter((k) => JSON.stringify(meta[k] ?? null) !== JSON.stringify(p[k] ?? null))
      .map((k) => ({
        key: k,
        value: meta[k],
        by: dots.includes(k) ? ('shiro' as const) : ('writer' as const),
        when: new Date().toISOString(),
      }))
    if (leaving.length) await v.readings.remember(id, leaving)
    if (dots.some((k) => k in p)) {
      const left = dots.filter((k) => !(k in p))
      p = { ...p, ai_filled: left.length ? left : undefined }
    }
    await v.updateMeta(id, p)
  }

  /** One scene's change. */
  async function patchScene(id: string, p: Record<string, unknown>) {
    await write(id, p)
    workspace.touch()
  }

  /**
   * The same change to several scenes, as one entry of the history, so one Undo takes it back.
   * `each` gives a scene's own change when it differs from scene to scene.
   */
  async function patchScenes(
    ids: string[],
    p: Record<string, unknown> | ((id: string) => Record<string, unknown>),
  ) {
    const v = workspace.vault
    const list = ids.filter(mayEdit)
    if (!v || !list.length) return
    const of = (id: string) => (typeof p === 'function' ? p(id) : p)
    if (list.length === 1) await write(list[0]!, of(list[0]!))
    else
      await v.history.batch({}, async () => {
        for (const id of list) await write(id, of(id))
      })
    workspace.touch()
  }

  return { patchScene, patchScenes, mayEdit }
}
