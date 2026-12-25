import type { TipScene } from '../../stores/notices'

/**
 * Where a scene's light (the sun, the moon, the crescent) stands as a lens tour goes on: low over
 * the left of the horizon on the first step, climbing along an arc to its usual place, high on the
 * right, on the last. `home` is where TipArt draws it; `from` and `to` are the arc's two ends, in
 * the picture's own units (viewBox 344 × 88). The lamp scenes keep their lamp still.
 */
const PATHS: Partial<
  Record<TipScene, { home: [number, number]; from: [number, number]; to: [number, number] }>
> = {
  day: { home: [262, 40], from: [46, 58], to: [262, 40] },
  moss: { home: [74, 66], from: [60, 74], to: [232, 40] },
  night: { home: [252, 34], from: [44, 60], to: [252, 34] },
  plum: { home: [296, 38], from: [40, 60], to: [296, 38] },
  ochre: { home: [172, 70], from: [64, 78], to: [180, 44] },
}

/** The light's place at `progress` (0 = first step, 1 = last), or null when it stays put. */
export function lightAt(scene: TipScene, progress: number): { x: number; y: number } | null {
  const p = PATHS[scene]
  if (!p) return null
  const t = Math.max(0, Math.min(1, progress))
  // Across at an even pace, up quickly then levelling off: a rising arc.
  return {
    x: p.from[0] + (p.to[0] - p.from[0]) * t,
    y: p.from[1] + (p.to[1] - p.from[1]) * Math.sin((t * Math.PI) / 2),
  }
}

/** How far the light moves from where TipArt draws it, or null when it stays put. */
export function lightShift(scene: TipScene, progress: number): { dx: number; dy: number } | null {
  const at = lightAt(scene, progress)
  const home = PATHS[scene]?.home
  if (!at || !home) return null
  return { dx: at.x - home[0], dy: at.y - home[1] }
}
