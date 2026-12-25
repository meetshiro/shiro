import { bookFromType, type ProjectType } from '@shiro/core'

/**
 * What With AI's Start makes the book as before Reading (docs/start-with-ai, "Read it: the book is
 * made"): prose, fiction, a book, no genre, as Start blank resets them. Never the format or the
 * shape a template looked at on the shelf left on the page: Reading sets the kind, and nothing it
 * reads changes a screenplay or a collection back into a novel.
 */
export const SPARK_TYPE: ProjectType = 'novel'
export const sparkShape = () => bookFromType(SPARK_TYPE)

/**
 * Where a book Start made goes, as the page says it: the place, the language and its spelling,
 * and the series. A failed Start's book is gone on in only while this is the same; changed, it is
 * removed and a new one is made where the page now says.
 */
export function sparkWhere(o: { place: string; spelling: string; series: string | null }): string {
  return JSON.stringify([o.place, o.spelling, o.series])
}
