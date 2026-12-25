import { ACCENTS } from '@shiro/core'
import type { AvailableTemplate, ItemTemplate, TemplateGroups } from '@shiro/core'
import type { Component } from 'vue'

/**
 * One thing a New can make (World's, Research's, Write's): a kind of entry, a page, a board, a
 * scene, a chapter, a template.
 */
export interface NewThing {
  id: string
  label: string
  icon: Component
  testid: string
  run: () => void
  /** A second line under the label: where it goes, "Default", "Off". */
  hint?: string
  /** Other names search finds it by ("toc" for Contents), in the app's language and English. */
  aliases?: string[]
  /** The book has it already, and only one can be: dimmed, with a tick; choosing it opens it. */
  have?: boolean
}

/** A flyout of a New, and a group of its gallery: More pages, World, Boards, Before the story. */
export interface NewGroup {
  id: string
  label: string
  icon: Component
  items: NewThing[]
  /** Other names for the whole group ("front matter"): search lists every item of it. */
  aliases?: string[]
  /** Its flyout row's testid, when the outline's tests know it by another (Write's templates). */
  testid?: string
  /**
   * A flyout of templates, shown as every template menu shows them (This book, More templates):
   * `items` are the same templates, for search and the gallery.
   */
  templates?: {
    groups: TemplateGroups<ItemTemplate>
    pick: (t: AvailableTemplate<ItemTemplate>) => void
  }
}

const fold = (s: string) => s.normalize('NFD').replace(ACCENTS, '').toLocaleLowerCase()

/** Whether `thing` answers `query`: by its name or one of its other names. */
export function thingMatches(thing: NewThing, query: string): boolean {
  const q = fold(query.trim())
  if (!q) return true
  return [thing.label, ...(thing.aliases ?? [])].some((n) => fold(n).includes(q))
}

/**
 * The things whose name holds what was typed, in their groups' order; groups left empty go. A
 * query naming a group (its label or another name for it) keeps the whole group.
 */
export function searchThings(groups: NewGroup[], query: string): NewGroup[] {
  const q = fold(query.trim())
  if (!q) return groups
  return groups
    .map((g) =>
      [g.label, ...(g.aliases ?? [])].some(
        (n) => fold(n) === q || (q.length > 3 && fold(n).includes(q)),
      )
        ? g
        : { ...g, items: g.items.filter((i) => thingMatches(i, q)) },
    )
    .filter((g) => g.items.length)
}

/** Other names, as i18n keeps them: a comma-separated list, "" for none. */
export function aliasList(...lists: (string | undefined)[]): string[] {
  return lists
    .flatMap((l) => (l ?? '').split(','))
    .map((s) => s.trim())
    .filter(Boolean)
}
