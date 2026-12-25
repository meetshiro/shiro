import { getActivePinia, type Pinia } from 'pinia'
import type { Cloud } from '../cloud/cloud'
import { forgetSealedRecordings } from '../voice/notes'
import { useAiHistoryStore } from './aiHistory'
import { forgetOpenings } from './opening'

/**
 * What the app keeps of an encrypted book outside the book's own copy, readable, and erases when
 * the device locks its encrypted books (docs/sync/e2e.md, "The device"): the AI history's prompts
 * and results of the calls made in them, the new chat's openings written for them, and the voice
 * messages recorded in them. The writer's other history stays.
 */
export async function forgetSealedTraces(books: readonly string[], pinia?: Pinia) {
  forgetOpenings(books)
  await forgetSealedRecordings(books)
  await useAiHistoryStore(pinia).forgetSealed(books)
}

const following = new WeakSet<Cloud>()

/** Erases those traces each time this device locks its encrypted books: Lock now, sign-out. */
export function followSealedLocks(cloud: Cloud | null | undefined) {
  if (!cloud || following.has(cloud)) return
  following.add(cloud)
  const pinia = getActivePinia()
  cloud.onLockE2E((books) => forgetSealedTraces(books, pinia))
}
