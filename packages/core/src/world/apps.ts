// Invented apps (a Notebook entry of kind `app`): the social network, dating app or mail service
// the story's screens show (docs/write/screens.md). An app knows which kind of screen it is for
// and each character's handle on it, kept in its front matter:
//
//   type: app
//   screen: post
//   handles:
//     - who: "[[Maya Sorel]]"
//       handle: "@maya.sorel"
import { screenKind, type ScreenKind } from '../compile/screens'
import type { Entry } from './world'

export const APP_KEYS = ['screen', 'handles'] as const

export interface AppHandle {
  /** The character, as a wikilink or a name. */
  who: string
  handle: string
}

/** The kind of screen an app is for; null when it has none (any kind may name it). */
export function appScreen(e: Pick<Entry, 'data'>): ScreenKind | null {
  return typeof e.data.screen === 'string' ? screenKind(e.data.screen) : null
}

export function appHandles(e: Pick<Entry, 'data'>): AppHandle[] {
  const raw = e.data.handles
  if (!Array.isArray(raw)) return []
  return raw.flatMap((h) =>
    h && typeof h === 'object' && typeof h.who === 'string' && typeof h.handle === 'string'
      ? [{ who: h.who, handle: h.handle }]
      : [],
  )
}

/** A character's name in a handle row: `[[Maya Sorel]]` or `[[id|Maya]]` reads as the name shown. */
export const handleWho = (who: string) => {
  const m = /^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/.exec(who.trim())
  return (m ? (m[2] ?? m[1]!) : who).trim()
}

/**
 * The handle a character has on an app: the apps' names and the character's (full name, first
 * name or one of its aliases) compared without case. Null when the app or the handle is unknown.
 */
export function handleOn(
  apps: Pick<Entry, 'name' | 'data'>[],
  app: string,
  person: { name: string; aliases?: string[] } | string,
): string | null {
  const key = (s: string) => s.trim().toLocaleLowerCase()
  const a = apps.find((x) => key(x.name) === key(app))
  if (!a) return null
  const names =
    typeof person === 'string'
      ? [person]
      : [person.name, person.name.split(/\s+/)[0] ?? '', ...(person.aliases ?? [])]
  const wanted = new Set(names.filter(Boolean).map(key))
  return appHandles(a).find((h) => wanted.has(key(handleWho(h.who))))?.handle ?? null
}
