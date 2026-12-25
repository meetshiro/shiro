/**
 * Where the writer was in the scene Write showed alone when it closed for another lens (World,
 * the Board, Publish): Write opens on that scene again, and there, not at its end (2026-12-21).
 * Kept per project while the app is open, and taken once.
 */
export interface SceneLeftAt {
  scene: string
  anchor: number
  head: number
  scroll: number
}

const left = new Map<string, SceneLeftAt>()

export function leaveScene(project: string, at: SceneLeftAt): void {
  left.set(project, at)
}

export function takeSceneLeftAt(project: string | null): SceneLeftAt | null {
  if (!project) return null
  const at = left.get(project) ?? null
  left.delete(project)
  return at
}
