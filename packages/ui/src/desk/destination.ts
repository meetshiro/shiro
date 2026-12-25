import type { ProjectSummary } from '@shiro/core'

// Where a capture from the desk goes (docs/desk, section 3.3): the book open in the app, else the
// book opened last, else the personal inbox on Shiro Cloud, else nowhere yet.

export type CaptureDestination =
  | { kind: 'project'; id: string; title: string }
  /** The writer's own inbox on Shiro Cloud ("Unsorted"), when signed in. */
  | { kind: 'personal' }

/** How many books the list offers: one for each of Cmd/Ctrl+1 to 9. */
export const DESTINATION_KEYS = 9

/**
 * The destinations the capture window offers, in order: the book open in the app, then the other
 * books on this computer, most recent first, then the personal inbox. A cloud book is offered only
 * while it is the open one: writing to a closed one would connect to it first.
 */
export function captureDestinations(
  projects: ProjectSummary[],
  open: string | null,
  personal: boolean,
): CaptureDestination[] {
  const here = projects.find((p) => p.id === open)
  const books = [
    ...(here ? [here] : []),
    ...projects.filter((p) => p.id !== here?.id && p.storage !== 'cloud'),
  ].slice(0, DESTINATION_KEYS)
  return [
    ...books.map((p): CaptureDestination => ({ kind: 'project', id: p.id, title: p.title })),
    ...(personal ? [{ kind: 'personal' } as const] : []),
  ]
}

/** The one a capture goes to unless the writer picks another: the first, by the order above. */
export function defaultDestination(list: CaptureDestination[]): CaptureDestination | null {
  return list[0] ?? null
}

export const sameDestination = (a: CaptureDestination | null, b: CaptureDestination | null) =>
  !!a && !!b && a.kind === b.kind && (a.kind === 'personal' || a.id === (b as { id: string }).id)
