import type { OrderKind } from '../order'

/**
 * The query language's JSON form (docs/analysis section 9.2): files keep this, with entries by
 * id, so a rename or a later change to the text syntax never breaks them.
 */

export type Source =
  'scenes' | 'chapters' | 'books' | 'entries' | 'facts' | 'marks' | 'findings' | 'relations'
export const SOURCES: readonly Source[] = [
  'scenes',
  'chapters',
  'books',
  'entries',
  'facts',
  'marks',
  'findings',
  'relations',
]

export type Op =
  | '='
  | '!='
  | '<'
  | '<='
  | '>'
  | '>='
  | 'has'
  | 'has any'
  | 'has all'
  | 'in'
  | 'is empty'
  | 'is not empty'
  | 'contains'

/** A position a query names: a scene id, `book:<id>`, `[[Title]]`, or one of the words. */
export type PositionWord = 'here' | 'start' | 'end'

export type Expr =
  | { path: string }
  /** `$.path`: the item a check is looking at. */
  | { item: string }
  | { value: unknown }
  | { position: PositionWord }
  | { reader: true }
  /** In minutes, in the book's calendar's days and hours. */
  | { duration: number }
  | { minus: [Expr, Expr] }
  | { plus: [Expr, Expr] }
  | { fact: [Expr, string] }

export type Cond =
  | { all: Cond[] }
  | { any: Cond[] }
  | { not: Cond }
  /** The short form for a path against a value, as files mostly hold. */
  | { path: string; op: Op; value?: unknown }
  | { left: Expr; op: Op; right?: Expr }
  | { exists: Query }
  | { marked: string }
  | { knows: [Expr, Expr] }
  | { before: Expr }
  | { after: Expr }
  /** An expression on its own: true when it holds a value that is not false or empty. */
  | { truthy: Expr }

export type Measure = 'count' | 'sum' | 'avg' | 'min' | 'max' | 'first' | 'last' | 'list'

export interface Query {
  v?: 1
  source: Source
  /** `entries character`, `facts allegiance`, `marks clue`. */
  type?: string
  where?: Cond
  asOf?: string | PositionWord
  order?: OrderKind
  by?: string
  show?: { measure: Measure; path?: string }
  sort?: { path: string; desc?: boolean }
  limit?: number
}

export class QueryError extends Error {
  constructor(
    message: string,
    /** Where in the text form, from 0. */
    readonly at = -1,
  ) {
    super(message)
    this.name = 'QueryError'
  }
}
