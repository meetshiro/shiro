import type { Alternative, HistoryEntry, HistoryOp } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import { agentNews, agentOf, changesOf } from '../src/composables/agentNews'

const BASE = '2026-11-14T10:00:00.000Z'
const at = (min: number) => new Date(Date.parse(BASE) + min * 60_000).toISOString()

function entry(id: string, min: number, ops: HistoryOp[], more: Partial<HistoryEntry> = {}) {
  return {
    id,
    at: at(min),
    end: at(min),
    source: 'agent',
    what: 'agent',
    label: 'Claude: edit',
    ops,
    ...more,
  } as HistoryEntry
}
const text = (node: string, words: number, alt?: string) =>
  ({
    kind: 'text',
    node,
    title: node,
    blob: 'b',
    p: 0,
    s: 0,
    mid: '',
    words,
    ...(alt ? { alt } : {}),
  }) as HistoryOp
const meta = (node: string, ...keys: string[]) =>
  ({ kind: 'meta', node, title: node, changes: keys.map((key) => ({ key, to: 'x' })) }) as HistoryOp
const alt = (scene: string, id: string, min: number, more: Partial<Alternative> = {}) =>
  ({
    id,
    scene,
    name: id,
    origin: 'agent',
    by: 'Claude',
    at: at(min),
    inBook: false,
    words: 10,
    ...more,
  }) as Alternative

const input = (over: Partial<Parameters<typeof agentNews>[0]> = {}) => ({
  entries: [],
  alternatives: {},
  seen: {},
  base: BASE,
  isScene: (id: string) => id !== 'gone',
  isField: (k: string) => k !== 'ai_filled',
  ...over,
})

describe('agent news', () => {
  it('names the agent from the history label', () => {
    expect(agentOf({ label: 'Claude: alternatives' })).toBe('Claude')
    expect(agentOf({ label: '', by: 'Codex' })).toBe('Codex')
  })

  it('lists takes an agent made since the scene was seen, not the writer’s or old ones', () => {
    const news = agentNews(
      input({
        alternatives: {
          a: [
            alt('a', 'Original', 0, { origin: 'typed', inBook: true }),
            alt('a', 'Old', -5),
            alt('a', 'Raw', 3),
            alt('a', 'Mine', 4, { origin: 'typed' }),
          ],
          b: [alt('b', 'Seen', 3)],
        },
        seen: { b: at(4) },
      }),
    )
    expect(Object.keys(news)).toEqual(['a'])
    expect(news.a!.alts.map((x) => x.name)).toEqual(['Raw'])
    expect(news.a!.by).toBe('Claude')
  })

  it('counts text and detail changes, skipping undone, watched and bookkeeping ones', () => {
    const news = agentNews(
      input({
        entries: [
          entry('1', 2, [text('a', 40), meta('a', 'synopsis', 'ai_filled')]),
          entry('2', 3, [text('a', -5)]),
          entry('3', 4, [text('b', 9)], { undoneBy: 'x' }),
          entry('4', 5, [text('c', 9)]),
          entry('5', 6, [text('d', 9, 'alt1'), meta('d', 'ai_filled')]),
          entry('6', 7, [text('gone', 9)]),
          entry('7', 8, [text('e', 3)], { source: 'writer' }),
        ],
        watched: new Set(['4:c']),
      }),
    )
    expect(Object.keys(news)).toEqual(['a'])
    expect(news.a).toMatchObject({ text: true, words: 35, details: ['synopsis'], at: at(3) })
  })
})

describe('details an agent changed', () => {
  const change = (node: string, key: string, from: unknown, to: unknown) =>
    ({ kind: 'meta', node, title: node, changes: [{ key, from, to }] }) as HistoryOp
  it('remembers who changed each detail and what it held before the first unseen change', () => {
    const news = agentNews(
      input({
        entries: [
          entry('1', 2, [change('a', 'beats', ['Old beat'], ['Old beat', 'New'])]),
          entry('2', 4, [change('a', 'beats', ['Old beat', 'New'], ['Third'])], {
            label: 'Codex: structure',
          }),
          entry('3', 5, [change('a', 'pov', undefined, 'Mara')]),
        ],
      }),
    )
    expect(news.a!.fields.beats).toMatchObject({ by: 'Codex', at: at(4), from: ['Old beat'] })
    expect(news.a!.fields.pov).toMatchObject({ by: 'Claude', from: undefined })
    expect(news.a!.details.sort()).toEqual(['beats', 'pov'])
  })
  it('still tells of details changed in the scene the writer watched', () => {
    const news = agentNews(
      input({
        entries: [entry('1', 2, [text('a', 4), change('a', 'synopsis', 'Was', 'Is')])],
        watched: new Set(['1:a']),
      }),
    )
    expect(news.a).toMatchObject({ text: false, details: ['synopsis'] })
    expect(news.a!.fields.synopsis!.from).toBe('Was')
  })
  it('lists detail and page changes under the face, a row per node per change', () => {
    const page = (node: string, before: string | null, after: string | null) =>
      ({ kind: 'entry', node, title: node, before, after }) as unknown as HistoryOp
    const list = [
      entry('a', 1, [meta('s1', 'beats', 'ai_filled')]),
      entry('b', 2, [text('s1', 5), meta('s1', 'pov')]),
      entry('c', 3, [page('e1', null, 'x'), page('e2', 'x', null), page('e3', 'x', 'y')]),
    ]
    const rows = changesOf(list, { agent: 'Claude' }, at(0), (k) => k !== 'ai_filled')
    expect(rows.map((r) => [r.entry, r.scene, r.kind, r.fields ?? r.page ?? null])).toEqual([
      ['c', 'e1', 'entry', 'added'],
      ['c', 'e2', 'entry', 'trashed'],
      ['c', 'e3', 'entry', null],
      ['b', 's1', 'text', ['pov']],
      ['a', 's1', 'details', ['beats']],
    ])
  })
  it('lets go of a detail once it was seen in the drawer, and keeps the rest as news', () => {
    const news = agentNews(
      input({
        entries: [entry('a', 5, [text('s1', 30), meta('s1', 'status', 'pov', 'synopsis')])],
        // Status and POV showed in the drawer after the change; the description did not.
        seenFields: { s1: { status: at(6), pov: at(6) } },
      }),
    )
    expect(news.s1!.details).toEqual(['synopsis'])
    expect(Object.keys(news.s1!.fields)).toEqual(['synopsis'])
    // The words it changed are still news: only the scene being looked at lets those go.
    expect(news.s1!.text).toBe(true)
  })

  it('says a detail again when an agent changes it after it was seen', () => {
    const news = agentNews(
      input({
        entries: [
          entry('a', 5, [meta('s1', 'status', 'pov')]),
          entry('b', 9, [meta('s1', 'status')]),
        ],
        seenFields: { s1: { status: at(6), pov: at(6) } },
      }),
    )
    expect(news.s1!.details).toEqual(['status'])
    // What it held before is what the newer change replaced, not the one already seen.
    expect(news.s1!.fields.status!.first).toBe(at(9))
  })

  it('has no news of a scene whose only changes were details all seen', () => {
    const news = agentNews(
      input({
        entries: [entry('a', 5, [meta('s1', 'status')])],
        seenFields: { s1: { status: at(6) } },
      }),
    )
    expect(news.s1).toBeUndefined()
  })
})

describe('changes under a collaborator’s face', () => {
  it('lists an agent’s and a co-author’s changes alike, a row per scene, newest first', () => {
    const list = [
      entry('a', 1, [text('s1', 30), text('s2', -12)]),
      entry('b', 5, [text('s1', 4)], { undoneBy: 'u' }),
      entry('c', 6, [text('s3', 9, 'take')]),
      entry('d', 7, [text('s2', 20)], { source: 'writer', by: 'Mara', label: undefined }),
      entry('u', 8, [text('s1', -4)], { undoes: 'b' }),
    ]
    const claude = changesOf(list, { agent: 'Claude' }, at(0))
    expect(claude.map((r) => [r.entry, r.scene, r.words, r.undone])).toEqual([
      ['b', 's1', 4, true],
      ['a', 's1', 30, false],
      ['a', 's2', -12, false],
    ])
    expect(changesOf(list, { person: 'Mara' }, at(0)).map((r) => r.scene)).toEqual(['s2'])
    expect(changesOf(list, { agent: 'Claude' }, at(2)).map((r) => r.entry)).toEqual(['b'])
  })
})
