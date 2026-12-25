// The four lenses of a book, each a chunk of its own: opening a book in Write does not read the
// Board's, World's and Publish's code first. The route starts fetching the lens its address
// names beside the project view, and the others follow once the book is up, so changing lens
// stays instant.

export const LENS = {
  board: () => import('./BoardLens.vue'),
  write: () => import('./WriteLens.vue'),
  world: () => import('./WorldLens.vue'),
  publish: () => import('./PublishLens.vue'),
} as const
export type LensChunk = keyof typeof LENS

/** The chunk a lens in an address is in: World and Research are one. */
const chunkOf = (lens: unknown): LensChunk =>
  lens === 'board' || lens === 'publish'
    ? lens
    : lens === 'world' || lens === 'research'
      ? 'world'
      : 'write'

/** Starts fetching the lens an address names; nothing waits for it. */
export function preloadLens(lens: unknown) {
  void loadLens(lens)
}

/** Fetches the lens an address names, for a tap that waits for it before it goes. Never fails. */
export function loadLens(lens: unknown): Promise<void> {
  return LENS[chunkOf(lens)]().then(
    () => {},
    () => {},
  )
}

/** Fetches every lens, for after the first one is up. */
export function preloadLenses() {
  for (const lens of Object.keys(LENS) as LensChunk[]) void LENS[lens]().catch(() => {})
}
