import { afterEach, describe, expect, it } from 'vitest'
import {
  formatStoryTime,
  parseCalendar,
  parseCheck,
  parseStoryTime,
  setCalendarEngine,
  storyTimes,
} from '../src'

// What plugins bring to story data (docs/analysis 20.2): calendar engines and templates.
describe('a calendar engine', () => {
  afterEach(() => setCalendarEngine('stardate', null))
  const cal = parseCalendar({ type: 'calendar', engine: 'plugin:stardate' }, 'Stardates').calendar!

  it('reads and writes story times through the plugin’s engine', () => {
    expect(cal.engine).toBe('plugin:stardate')
    // Not registered yet: nothing is read.
    expect(parseStoryTime('SD 41.5', { calendar: cal })).toBeNull()
    setCalendarEngine('stardate', {
      parse: (t) => {
        const m = /^SD (\d+)(?:\.(\d))?$/.exec(t)
        return m ? { minutes: Number(m[1]) * 1440 + Number(m[2] ?? 0) * 144, timed: !!m[2] } : null
      },
      format: (n) => `SD ${Math.floor(n / 1440)}.${Math.floor((n % 1440) / 144)}`,
    })
    const t = parseStoryTime('SD 41.5', { calendar: cal })!
    expect(t).toEqual({ kind: 'calendar', start: 41 * 1440 + 720, timed: true })
    expect(formatStoryTime(t, 'en', cal)).toBe('SD 41.5')
    // Story days still read when the engine does not.
    expect(storyTimes(['SD 40', 'Day 3'], cal).map((x) => x?.kind)).toEqual(['calendar', 'day'])
  })
})

describe('a plugin’s template in a check file', () => {
  it('is kept for the plugin’s script to run, with its parameters', () => {
    const c = parseCheck({ template: 'com.example.kit/clue-count', min: 3, title: 'Clues' })!
    expect(c.script).toEqual({ plugin: 'com.example.kit', id: 'clue-count', template: true })
    expect(c.params).toEqual({ min: 3 })
    expect(parseCheck({ template: 'no-such-template' })).toBeNull()
  })
})
