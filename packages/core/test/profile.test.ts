import { describe, expect, it } from 'vitest'
import { PROFILES, PROFILE_NAMES, WRITER_PROFILES, aiChoice, trackOf, writerProfile } from '../src'

const at = '2026-11-13T08:00:00.000Z'

describe('writerProfile', () => {
  it('reads each row of the profile table', () => {
    expect(writerProfile({ at, level: 'first', ai: true })).toEqual({
      profile: 'first_ai_on',
      experience: 'first',
      ai: true,
      track: null,
      level: 'first',
    })
    expect(writerProfile({ at, level: 'first', ai: false }).profile).toBe('first_ai_off')
    expect(writerProfile({ at, level: 'some', ai: true }).profile).toBe('book_ai_on')
    expect(writerProfile({ at, level: 'pro', ai: true })).toEqual({
      profile: 'pro_ai_on',
      experience: 'pro',
      ai: true,
      track: null,
      level: 'pro',
    })
    expect(writerProfile({ at, level: 'some', ai: false }).profile).toBe('book_ai_off')
    expect(writerProfile({ at, level: 'pro', ai: false }).profile).toBe('pro_ai_off')
  })

  it('is none without answers, or without `at`', () => {
    const none = { profile: 'none', experience: null, ai: null, track: null, level: null }
    expect(writerProfile(undefined)).toEqual(none)
    expect(writerProfile(null)).toEqual(none)
    expect(writerProfile({})).toEqual(none)
    expect(writerProfile({ level: 'first', ai: false, writes: 'fiction' })).toEqual(none)
    expect(writerProfile({ at: 12, level: 'first' })).toEqual(none)
  })

  it('reads a missing or unknown level as some, and anything but false as AI on', () => {
    expect(writerProfile({ at })).toMatchObject({ profile: 'book_ai_on', level: 'some' })
    expect(writerProfile({ at, level: 'expert', ai: false })).toMatchObject({
      profile: 'book_ai_off',
      level: 'some',
    })
    expect(writerProfile({ at, level: 'first', ai: 'false' }).ai).toBe(true)
    expect(writerProfile({ at, level: 'first', ai: 0 }).profile).toBe('first_ai_on')
  })

  it('names the six profiles in order, and none', () => {
    expect(PROFILES).toEqual([
      'first_ai_on',
      'first_ai_off',
      'book_ai_on',
      'book_ai_off',
      'pro_ai_on',
      'pro_ai_off',
    ])
    expect(WRITER_PROFILES).toEqual([...PROFILES, 'none'])
    expect(Object.keys(PROFILE_NAMES)).toEqual([...WRITER_PROFILES])
  })
})

describe('trackOf', () => {
  it('is null when what they write is absent', () => {
    expect(trackOf(undefined)).toBeNull()
    expect(trackOf('')).toBeNull()
    expect(writerProfile({ at, level: 'first' }).track).toBeNull()
  })
  it('is non-fiction only with non-fiction and no fiction kind', () => {
    expect(trackOf('nonfiction')).toBe('nonfiction')
    expect(trackOf('nonfiction,other')).toBe('nonfiction')
    expect(trackOf('nonfiction,fiction')).toBe('fiction')
    expect(trackOf('fiction,nonfiction')).toBe('fiction')
    expect(trackOf('nonfiction,script')).toBe('fiction')
  })
  it('is fiction for anything else', () => {
    for (const w of ['fiction', 'script', 'other', 'fiction,script,other', 'poetry'])
      expect(trackOf(w)).toBe('fiction')
    expect(writerProfile({ at, writes: 'other' }).track).toBe('fiction')
  })
})

describe('aiChoice', () => {
  it('tells an answer from the defaults', () => {
    expect(aiChoice({ at, ai: true, aiChosen: true })).toBe('yes')
    expect(aiChoice({ at, ai: false, aiChosen: true })).toBe('no')
    expect(aiChoice({ at, ai: true, aiChat: true, aiChosen: true })).toBe('chat')
    // The chat only, turned off later: off wins.
    expect(aiChoice({ at, ai: false, aiChat: true, aiChosen: true })).toBe('no')
    expect(aiChoice({ at, ai: true })).toBe('default')
    // Taken the defaults, then turned off in Privacy: still the default on the first run.
    expect(aiChoice({ at, ai: false })).toBe('default')
    expect(aiChoice({ ai: true, aiChosen: true })).toBeNull()
  })
})
