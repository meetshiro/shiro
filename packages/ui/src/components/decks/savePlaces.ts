import { canEdit, type ProjectSummary } from '@shiro/core'

/**
 * Where a deck's worksheet can be saved ("Save to my book", docs/decks.md): the open book first,
 * then the writer's other books, then Unsorted (`unsorted`, its name) when there is one. A book
 * shared to read, comment on or suggest in can't take an Inbox note, and an encrypted book is
 * not offered, as the Inbox page counts it.
 */
export function savePlaces(
  books: ProjectSummary[],
  openId: string | null,
  unsorted: string | null,
): { id: string; name: string }[] {
  const writable = books.filter((p) => !p.e2e && (!p.role || canEdit(p.role)))
  const list = [
    ...writable.filter((p) => p.id === openId),
    ...writable.filter((p) => p.id !== openId),
  ].map((p) => ({ id: p.id, name: p.title }))
  if (unsorted) list.push({ id: 'unsorted', name: unsorted })
  return list
}
