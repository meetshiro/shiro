import { describe, expect, it } from 'vitest'
import { leadingStatus, statusSteps } from '../src/composables/statusSteps'

// A chapter's scenes by status (the line under a Board column's heading, a part's panel), and the
// status its cards leave to the heading (docs/board, "Column headings").

const LIST = ['To do', 'First draft', 'Revised', 'Final']
const scene = (status?: string) => ({ meta: status ? { status } : {} })
const keys = (statuses: (string | undefined)[]) =>
  statusSteps(statuses.map(scene), LIST).map((s) => `${s.key}:${s.count}`)

describe('statusSteps', () => {
  it('counts scenes by status in the book’s order, those with none last', () => {
    expect(keys(['Final', 'First draft', undefined, 'First draft', 'To do'])).toEqual([
      'To do:1',
      'First draft:2',
      'Final:1',
      ':1',
    ])
  })

  it('keeps a status the book no longer lists, after the listed ones', () => {
    expect(keys(['Polished', 'Revised'])).toEqual(['Revised:1', 'Polished:1'])
  })

  it('tones the steps from not begun to done', () => {
    const tones = statusSteps(['To do', 'Revised', 'Final', undefined].map(scene), LIST).map(
      (s) => s.tone,
    )
    expect(tones).toEqual([
      'var(--ink-faint)',
      'var(--label-ochre)',
      'var(--label-moss)',
      'var(--line)',
    ])
  })
})

describe('leadingStatus', () => {
  const lead = (statuses: (string | undefined)[]) =>
    leadingStatus(statusSteps(statuses.map(scene), LIST))

  it('is the status more than half of the scenes have', () => {
    expect(lead(['First draft', 'First draft', 'To do'])).toBe('First draft')
    expect(lead(['First draft'])).toBe('First draft')
  })

  it('is none when no status has more than half', () => {
    expect(lead(['First draft', 'To do'])).toBeNull()
    expect(lead(['First draft', 'To do', 'Final'])).toBeNull()
    expect(lead([])).toBeNull()
  })

  it('is the empty status when most scenes have none', () => {
    expect(lead([undefined, undefined, 'To do'])).toBe('')
  })
})
