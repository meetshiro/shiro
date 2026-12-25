import type { Vault } from '@shiro/core'

/**
 * The scene or note open in Write: the one the URL names, else the first scene of the manuscript.
 *
 * A file from another editor has no id until its first save: its id is `path:` and its path. That
 * save gives it an id, and for a moment the URL still names the old one. The scene is then found
 * by its file, so Write stays on the scene being written and does not jump to the first scene.
 */
export function sceneFromUrl(v: Vault, q: string | null): string | null {
  const kind = q ? v.node(q)?.kind : undefined
  if (q && (kind === 'scene' || kind === 'note')) return q
  if (q?.startsWith('path:')) {
    const path = q.slice('path:'.length)
    const now = v.documents().find((n) => n.path === path)
    if (now) return now.id
  }
  return v.scenes()[0]?.id ?? null
}
