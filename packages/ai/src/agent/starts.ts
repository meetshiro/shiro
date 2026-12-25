import type { StartRecord } from './conversation'

/**
 * Guided starts (docs/ai, "Guided starts"): a job begun from a button opens a new conversation
 * whose first message is a card with the inputs the job needs, filled from the book where it can
 * be. The writer checks it and sends it; the card's values become the message Shiro reads. The
 * same shape serves Shiro's own starts (the outline) and the writer's skills that declare inputs.
 */

export type StartInputType = 'text' | 'choice' | 'tags'

/** The book fields an input can be filled from. */
export const START_PREFILLS = ['book.description', 'book.title'] as const
export type StartPrefill = (typeof START_PREFILLS)[number]

export interface StartOption {
  value: string
  label: string
}

export interface StartInput {
  id: string
  type: StartInputType
  label: string
  /** For a choice (one) or tags (any number): what the writer picks from. */
  options?: StartOption[]
  /** The value before the writer changes it: an option's value, or several for tags. */
  default?: string | string[]
  /** It can be left empty. */
  optional?: boolean
  /** Filled from the book when the card opens. */
  prefill?: StartPrefill
  /** The empty text box's hint. */
  placeholder?: string
}

/** What a card can be filled from: the book's own fields. */
export interface StartBook {
  title?: string
  description?: string
}

/** The card's values when it opens: each input's default, or the book's field it reads. */
export function startValues(inputs: StartInput[], book: StartBook): StartRecord['values'] {
  const out: StartRecord['values'] = {}
  for (const i of inputs) {
    const from =
      i.prefill === 'book.description'
        ? book.description
        : i.prefill === 'book.title'
          ? book.title
          : undefined
    if (from?.trim()) out[i.id] = from.trim()
    else if (i.default !== undefined)
      out[i.id] = i.type === 'tags' ? [i.default].flat() : [i.default].flat()[0]!
    else out[i.id] = i.type === 'tags' ? [] : ''
  }
  return out
}

const filled = (v: string | string[] | undefined) =>
  Array.isArray(v) ? v.some((x) => x.trim()) : !!v?.trim()

/** The inputs a card still needs before it can be sent: required and empty. */
export function startMissing(inputs: StartInput[], values: StartRecord['values']): string[] {
  return inputs.filter((i) => !i.optional && !filled(values[i.id])).map((i) => i.id)
}

/** An input's value as words: an option's label rather than its value. */
export function startValueText(i: StartInput, v: string | string[] | undefined): string {
  const label = (x: string) => i.options?.find((o) => o.value === x)?.label ?? x
  if (Array.isArray(v))
    return v
      .map((x) => x.trim())
      .filter(Boolean)
      .map(label)
      .join(', ')
  return v?.trim() ? label(v.trim()) : ''
}

/**
 * The message a card sends: what the job is, then one line per input the writer filled. It is
 * what the conversation shows and what Shiro reads, so it reads as the writer's own request.
 */
export function startMessage(
  ask: string,
  inputs: StartInput[],
  values: StartRecord['values'],
): string {
  const lines = inputs
    .map((i) => [i.label, startValueText(i, values[i.id])] as const)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}: ${v}`)
  return [ask.trim(), ...lines].filter(Boolean).join('\n')
}
