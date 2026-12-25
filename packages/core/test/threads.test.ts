import { describe, expect, it } from 'vitest'
import { newThread, openAtEnd, readThreads, retitle, threadState } from '../src'

const at = (book: number, scene = 's', title = 'Scene') => ({ book, scene, title })

describe('series threads', () => {
  it('reads threads from the series file and drops broken ones', () => {
    const list = readThreads({
      threads: [
        { id: 'a', name: 'Who sank the ferry', kind: 'mystery', opened: at(1) },
        { name: 'No ref', kind: 'mystery' },
        { id: 'b', name: 'Odd kind', kind: 'feud', opened: at(2), paid: at(3) },
        {
          id: 'c',
          name: 'Found',
          kind: 'promise',
          opened: at(1),
          payoff: { ...at(2), quote: 'q' },
        },
      ],
    })
    expect(list.map((t) => t.id)).toEqual(['a', 'b', 'c'])
    expect(list[1]!.kind).toBe('mystery')
    expect(list[2]!.payoff).toEqual({ ...at(2), quote: 'q' })
    expect(readThreads(null)).toEqual([])
  })

  it('places a thread in each book and lists those open at the end', () => {
    const ferry = newThread('Who sank the ferry', 'mystery', at(1), { paid: at(3) })
    const vow = newThread('Mara’s vow', 'promise', at(2))
    const maybe = newThread('A proposal', 'relationship', at(1), { proposed: true })
    expect([1, 2, 3, 4].map((b) => threadState(ferry, b))).toEqual([
      'opened',
      'running',
      'paid',
      'after',
    ])
    expect(threadState(vow, 1)).toBe('before')
    expect(threadState(newThread('x', 'mystery', at(2), { paid: at(2) }), 2)).toBe('opened-paid')
    expect(openAtEnd([ferry, vow, maybe], 2).map((t) => t.name)).toEqual([
      'Who sank the ferry',
      'Mara’s vow',
    ])
    expect(openAtEnd([ferry, vow], 3).map((t) => t.name)).toEqual(['Mara’s vow'])
  })

  it('keeps scene titles in step for the open book', () => {
    const t = newThread('x', 'mystery', at(2, 'a', 'Old'), { paid: at(3, 'a', 'Other book') })
    const [r] = retitle([t], 2, new Map([['a', 'New']]))
    expect(r!.opened.title).toBe('New')
    expect(r!.paid!.title).toBe('Other book')
  })
})
