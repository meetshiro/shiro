import type { Comment } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import { forYou, tags, type ForYouInput } from '../src/composables/forYou'

const at = (min: number) =>
  new Date(Date.parse('2026-11-14T10:00:00.000Z') + min * 60_000).toISOString()
const comment = (
  id: string,
  author: string,
  text: string,
  min: number,
  more: Partial<Comment> = {},
) => ({ id, doc: 's1', quote: '', text, author, source: 'writer', at: at(min), ...more }) as Comment
const input = (over: Partial<ForYouInput> = {}): ForYouInput => ({
  me: ['Quentin Cot'],
  comments: [],
  proposals: [],
  takes: [],
  notes: [],
  isAgent: (n) => n === 'Claude',
  since: at(-1000),
  ...over,
})

describe('for you', () => {
  it('knows a tag by full or first name, not inside a word or an address', () => {
    expect(tags('@Quentin does this work?', ['Quentin Cot'])).toBe(true)
    expect(tags('ask @quentin cot', ['Quentin Cot'])).toBe(true)
    expect(tags('@Quentinx', ['Quentin Cot'])).toBe(false)
    expect(tags('mail me at bob@Quentin.com', ['Quentin Cot'])).toBe(false)
    expect(tags('no tag', ['Quentin Cot'])).toBe(false)
  })

  it('lists tags and answers until the writer replies, and leaves resolved threads out', () => {
    const items = forYou(
      input({
        comments: [
          comment('a', 'Mara', '@Quentin does the horn come too early?', 1),
          comment('b', 'Mara', '@Quentin answered already', 2, {
            replies: [{ author: 'Quentin Cot', text: 'yes', at: at(3) }],
          }),
          comment('c', 'Quentin Cot', 'Is this clear?', 4, {
            replies: [
              { author: 'Joss', text: 'Not really', at: at(5) },
              { author: 'Joss', text: 'Maybe cut it', at: at(6) },
            ],
          }),
          comment('d', 'Mara', '@Quentin old news', 7, { resolved: true }),
          comment('e', 'Claude', '@Quentin this contradicts chapter 2', 8, {
            source: 'shiro',
            shiro: { action: 'agent', model: 'Claude', askedBy: 'me' },
          }),
        ],
      }),
    )
    expect(items.map((x) => [x.id, x.kind, x.agent])).toEqual([
      ['m:e', 'mention', true],
      ['r:c:1', 'reply', false],
      ['m:a', 'mention', false],
    ])
  })

  it('groups readers’ notes, lists proposals and agents’ takes, and tags in notes', () => {
    const items = forYou(
      input({
        comments: [
          comment('r1', 'Lea', 'Lovely', 1, { source: 'review' }),
          comment('r2', 'Lea', 'Too slow', 2, { source: 'review' }),
        ],
        proposals: [
          { id: 'p', client: 'Claude', at: at(3), title: 'Claude: Salt', doc: 's1', agent: true },
          { id: 'mine', client: 'Quentin Cot', at: at(3), title: 'x', doc: 's1', agent: false },
        ],
        takes: [{ id: 't', scene: 's1', name: 'Raw', by: 'Claude', at: at(4) }],
        notes: [{ id: 'n', text: 'Plan\n@Quentin take chapter 3\nlater', at: at(5) }],
      }),
    )
    expect(items.map((x) => [x.kind, x.part, x.n ?? null])).toEqual([
      ['note', 'you', null],
      ['take', 'book', null],
      ['proposal', 'you', null],
      ['readers', 'book', 2],
    ])
  })
})
