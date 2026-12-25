import { newId } from './vault/ids'

/**
 * The stash: passages cut from the text to keep for later, per project, in `.shiro/stash.json`
 * (newest first). Each keeps its Markdown, the scene it came from and when. Putting one back in
 * the text leaves it in the stash until the writer removes it, so an undo never loses it.
 */
export interface StashItem {
  id: string
  /** The passage, as Markdown. */
  text: string
  /** The scene or note it was cut from, and its title then (the scene may be gone since). */
  from?: string
  title?: string
  /** When it was stashed, ISO. */
  at: string
}

/** Passages kept at most; the oldest go first. */
export const STASH_LIMIT = 500

export function parseStash(text: string): StashItem[] {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return []
  }
  if (!Array.isArray(raw)) return []
  const out: StashItem[] = []
  for (const x of raw as Record<string, unknown>[]) {
    if (!x || typeof x.id !== 'string' || typeof x.text !== 'string' || !x.text.trim()) continue
    if (out.some((y) => y.id === x.id)) continue
    out.push({
      id: x.id,
      text: x.text,
      at: typeof x.at === 'string' ? x.at : new Date(0).toISOString(),
      ...(typeof x.from === 'string' ? { from: x.from } : {}),
      ...(typeof x.title === 'string' ? { title: x.title } : {}),
    })
  }
  return out
}

/** Adds a passage at the top of the stash. Blank text leaves it unchanged. */
export function stashAdd(
  list: StashItem[],
  item: Omit<StashItem, 'id' | 'at'> & { id?: string; at?: string },
): StashItem[] {
  const text = item.text.replace(/^\s*\n|\n\s*$/g, '')
  if (!text.trim()) return list
  const next: StashItem = {
    id: item.id ?? newId(),
    text,
    at: item.at ?? new Date().toISOString(),
    ...(item.from ? { from: item.from } : {}),
    ...(item.title ? { title: item.title } : {}),
  }
  return [next, ...list].slice(0, STASH_LIMIT)
}

export function stashRemove(list: StashItem[], id: string): StashItem[] {
  return list.filter((x) => x.id !== id)
}
