import type { Vault, World } from '@shiro/core'
import type { SceneStore } from './useSceneSession'

const stores = new WeakMap<World, SceneStore>()

/**
 * A Carnet's pages as Write's editor saves them (docs/specs/2026-12-06-carnet.md, "Editing
 * pages"): read and saved through the World, merged with changes made elsewhere as a scene is,
 * recovery copies kept as a scene's. No snapshots: the history holds every saved change of a page.
 */
export function pageStore(vault: Vault, world: World): SceneStore {
  const known = stores.get(world)
  if (known) return known
  const store: SceneStore = {
    get project() {
      return vault.project
    },
    node: (id) => (world.get(id) ? { id } : undefined),
    readScene: async (id) => ({ body: await world.readPage(id) }),
    saveSceneMerged: async (id, body, _patch, opts) => {
      const r = await world.savePage(id, body, {
        ...(opts.base === undefined ? {} : { base: opts.base }),
        ...(opts.live === undefined ? {} : { live: opts.live }),
      })
      return { node: { id: r.entry.id }, body: r.body, conflicts: r.conflicts, theirs: r.theirs }
    },
    takeSnapshot: async () => null,
    addSnapshot: async () => null,
    listSnapshots: async () => [],
    readRecovery: (id) => vault.readRecovery(id),
    writeRecovery: (id, body) => vault.writeRecovery(id, body),
    clearRecovery: (id) => vault.clearRecovery(id),
  }
  stores.set(world, store)
  return store
}
