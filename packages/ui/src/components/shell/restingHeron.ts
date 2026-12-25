import heronSvg from '../../assets/brand/heron-offline-static.svg?raw'

/**
 * The heron at rest on one leg, as the brand draws it: its strokes without the file's own filter,
 * so each picture that shows it gives it one with an id of its own.
 */
export const RESTING_HERON = (
  /<g fill="currentColor"[^>]*>([\s\S]*?)<\/g>/.exec(heronSvg)?.[1] ?? ''
).trim()

/** The box those strokes sit in, as a viewBox. */
export const RESTING_HERON_BOX = '144 236 238 234'

/** Its width over its height, and where its foot is in that box, as fractions of each. */
export const RESTING_HERON_SHAPE = { ratio: 238 / 234, footX: 0.551, footY: 1 }
