import type { CurveLine } from '@shiro/core'

type Translate = (key: string, values?: Record<string, unknown>) => string

/**
 * The setup curve's title: the template's own (Romance's "Where the heat lands"), else one made from
 * the second line's label while that line is drawn, else the tension's alone.
 */
export function curveTitle(line: CurveLine | null, drawn: boolean, t: Translate): string {
  if (line?.title) return line.title
  if (line && drawn) return t('home.create.setup.curve.titleLine', { label: line.label })
  return t('home.create.setup.curve.titleTension')
}

/**
 * The hint under the setup curve, naming the cards the writer can drag in this book, by the names
 * on their handles, each in the locale's quotation marks and joined with "or": Drag “First kiss” or
 * “First night” along the book. Null when there is nothing to drag.
 */
export function curveHint(names: string[], locale: string, t: Translate): string | null {
  if (!names.length) return null
  const cards = new Intl.ListFormat(locale, { type: 'disjunction' }).format(
    names.map((name) => t('home.create.setup.curve.card', { name })),
  )
  return t('home.create.setup.curve.hint', { cards })
}
