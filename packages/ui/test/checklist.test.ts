import { describe, expect, it } from 'vitest'
import type { HomeProject } from '../src/composables/useHome'
import {
  checklistLines,
  daysLeft,
  derivedLines,
  inFirstDays,
  lineDone,
  ownWordsByBook,
  wordsAcross,
} from '../src/onboarding/checklist'
import { answersToAccount, checklistFromAccount } from '../src/stores/onboarding'

const book = (
  id: string,
  o: {
    days?: Record<string, { added: number; removed: number; ai?: number }>
    goals?: object
    sharedBy?: string
    sample?: boolean
  } = {},
) =>
  ({
    summary: {
      id,
      title: id,
      words: 0,
      ...(o.sharedBy ? { sharedBy: o.sharedBy } : {}),
      ...(o.sample ? { sample: true } : {}),
    },
    activity: { summary: null, days: o.days ?? {}, sprints: [], goals: o.goals ?? {} },
    at: '2026-11-13T00:00:00Z',
  }) as unknown as HomeProject

describe('welcome checklist', () => {
  it('has seven lines for each profile', () => {
    expect(checklistLines({ first: true, ai: true })).toEqual([
      'sample',
      'start',
      'words',
      'command',
      'goal',
      'nook',
      'ask',
    ])
    expect(checklistLines({ first: false, ai: false })).toEqual([
      'imported',
      'board',
      'words',
      'version',
      'goal',
      'nook',
      'inbox',
    ])
    // AI in the chat only: no AI command in a scene, but the question to Shiro.
    expect(checklistLines({ first: true, ai: true, chat: true })).toEqual([
      'sample',
      'start',
      'words',
      'version',
      'goal',
      'nook',
      'ask',
    ])
  })

  it('lets a new book tick the import line, and AI lines fill the lines in their place', () => {
    expect(lineDone('version', ['command'])).toBe(true)
    expect(lineDone('inbox', ['ask'])).toBe(true)
    expect(lineDone('command', ['version'])).toBe(false)
    expect(lineDone('imported', ['start'])).toBe(true)
    expect(lineDone('board', ['start'])).toBe(false)
  })

  it('reads a book, first words and a goal from the writer’s own books only', () => {
    const sample = book('s', {
      days: { '2026-11-12': { added: 900, removed: 0 } },
      goals: { daily: 500 },
    })
    const shared = book('x', { sharedBy: 'Ana', goals: { target: 80000 } })
    expect(derivedLines([sample, shared], ['s'])).toEqual([])
    const mine = book('m', {
      days: {
        '2026-11-12': { added: 200, removed: 50 },
        // Words Shiro wrote are not theirs.
        '2026-11-13': { added: 100, removed: 0, ai: 60 },
      },
    })
    expect(derivedLines([mine], [])).toEqual(['start'])
    const more = book('m', {
      days: { '2026-11-12': { added: 260, removed: 0 } },
      goals: { target: 80000 },
    })
    expect(derivedLines([more], [])).toEqual(['start', 'words', 'goal'])
  })

  it('never takes a sample Shiro Cloud keeps as one for the writer’s own book', () => {
    // A sample made in another browser or on another device: this device's list never had it.
    const elsewhere = book('p', { sample: true, goals: { daily: 250 } })
    expect(derivedLines([elsewhere], [])).toEqual([])
  })

  it('counts the first words book by book: cuts kept, Shiro’s words and samples left out', () => {
    const mine = book('m', {
      days: {
        '2026-11-12': { added: 120, removed: 400 },
        '2026-11-13': { added: 100, removed: 0, ai: 60 },
      },
    })
    const other = book('o', { days: { '2026-11-13': { added: 24, removed: 0 } } })
    const sample = book('s', { days: { '2026-11-13': { added: 900, removed: 0 } } })
    const byBook = ownWordsByBook([mine, other, sample], ['s'])
    expect(byBook).toEqual({ m: 160, o: 24 })
    expect(wordsAcross(byBook)).toBe(184)
  })

  it('counts the days left of the fourteen, today included', () => {
    const now = Date.parse('2026-11-13T12:00:00Z')
    expect(daysLeft('2026-11-13T12:00:00Z', now)).toBe(14)
    expect(daysLeft('2026-10-30T18:00:00Z', now)).toBe(1)
    expect(daysLeft('2026-11-01T18:00:00Z', now)).toBe(3)
    expect(daysLeft('2026-10-01T12:00:00Z', now)).toBe(0)
    expect(daysLeft(undefined, now)).toBeNull()
  })

  it('shows for fourteen days after the account is made', () => {
    const now = Date.parse('2026-11-13T12:00:00Z')
    expect(inFirstDays('2026-11-01T12:00:01Z', now)).toBe(true)
    expect(inFirstDays('2026-10-30T12:00:00Z', now)).toBe(false)
    expect(inFirstDays(undefined, now)).toBe(false)
  })

  it('is kept on the account beside the first-run answers', () => {
    const flat = answersToAccount(
      { locale: 'en', ai: true, level: 'first', at: 'x' },
      { checked: ['start', 'goal'], hidden: true },
    )
    expect(flat).toMatchObject({ checked: 'start,goal', checklistHidden: true, level: 'first' })
    expect(checklistFromAccount(flat)).toEqual({ checked: ['start', 'goal'], hidden: true })
    expect(checklistFromAccount({ checked: 'start,<b>' })).toEqual({
      checked: ['start'],
      hidden: false,
    })
  })
})
