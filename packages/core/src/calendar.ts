import { parse as parseYaml, stringify as stringifyYaml } from 'yaml'

/**
 * Calendars (docs/analysis section 18): an invented calendar kept in a World entry's front matter.
 * Every date in a calendar is a count of minutes from the first minute of day 1 of year 1, so the
 * Timeline, story order, durations, ages and checks work in any calendar as they do in ISO dates.
 *
 * Years are counted on one axis: year 1 is the first year of the first era that counts forward,
 * year 0 the year before it, and so on. An era that counts backward (`backwards: true`) names the
 * years before that: its year 1 is axis year 0, its year 2 axis year -1. Later forward eras say on
 * which axis year they begin with `starts`.
 */

export interface CalendarMonth {
  name: string
  short?: string
  days: number
  /** Days the month gains in a leap year. */
  leapDays: number
}

export interface CalendarEra {
  name: string
  short: string
  backwards: boolean
  /** The era's number for its first year (1 unless the entry says otherwise). */
  firstYear: number
  /** The axis year the era begins on; for a backward era, the axis year its year 1 is. */
  starts: number
}

export interface CalendarMoon {
  name: string
  /** Days from one full moon to the next. */
  cycle: number
  /** The day of year 1, counted from 0, on which the moon is full. */
  full: number
}

export interface CalendarSeason {
  name: string
  /** Month index, from 0. */
  month: number
  /** Day of the month, from 1. */
  day: number
}

export interface LeapRule {
  every?: number
  except?: number
  unless?: number
  /** An expression over `year` (`year % 7 = 0`), for rules `every` cannot say. */
  rule?: string
}

export interface Calendar {
  /** The entry's id, when the calendar came from one. */
  id?: string
  name: string
  hours: number
  minutes: number
  week: string[]
  months: CalendarMonth[]
  leap: LeapRule | null
  /** The weekday (index into `week`) of day 1 of year 1. */
  startWeekday: number
  eras: CalendarEra[]
  moons: CalendarMoon[]
  seasons: CalendarSeason[]
  /** How Shiro writes dates. */
  format: string
  /** What Shiro reads, `format` first. */
  formats: string[]
  /** `plugin:<id>` for a calendar a plugin computes (20.2); rules here are then ignored. */
  engine?: string
}

/** A day in a calendar: its axis year, month (from 0) and day (from 1). */
export interface CalendarDate {
  year: number
  month: number
  day: number
  hour?: number
  minute?: number
}

// ---------------------------------------------------------------- reading the entry

const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN
  return Number.isFinite(n) ? n : null
}
const str = (v: unknown) =>
  typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : ''
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

/** The keys of a calendar entry's front matter that make the calendar. */
export const CALENDAR_KEYS = [
  'day',
  'week',
  'months',
  'leap_years',
  'start',
  'eras',
  'moons',
  'seasons',
  'format',
  'formats',
  'engine',
] as const

export interface ParsedCalendar {
  calendar: Calendar | null
  /** What could not be read, in English; the interface words them itself. */
  problems: string[]
}

/** Reads a calendar from an entry's front matter. A calendar needs at least one month. */
export function parseCalendar(
  data: Record<string, unknown>,
  name = 'Calendar',
  id?: string,
): ParsedCalendar {
  const problems: string[] = []
  const day = obj(data.day)
  const hours = num(day.hours) ?? 24
  const minutes = num(day.minutes) ?? 60
  if (hours < 1 || minutes < 1) problems.push('day: hours and minutes must be at least 1')
  const week = list(data.week).map(str).filter(Boolean)
  const months: CalendarMonth[] = []
  list(data.months).forEach((m, i) => {
    const o = obj(m)
    const n = str(o.name)
    const days = num(o.days)
    if (!n || !days || days < 1) {
      problems.push(`months: month ${i + 1} needs a name and days`)
      return
    }
    months.push({
      name: n,
      ...(str(o.short) ? { short: str(o.short) } : {}),
      days: Math.round(days),
      leapDays: Math.max(0, Math.round(num(o.leap_days) ?? 0)),
    })
  })
  if (!months.length && !str(data.engine)) problems.push('months: a calendar needs months')
  const l = obj(data.leap_years)
  const leap: LeapRule | null = Object.keys(l).length
    ? {
        ...(num(l.every) ? { every: num(l.every)! } : {}),
        ...(num(l.except) ? { except: num(l.except)! } : {}),
        ...(num(l.unless) ? { unless: num(l.unless)! } : {}),
        ...(str(l.rule) ? { rule: str(l.rule) } : {}),
      }
    : null
  if (leap?.rule && compileRule(leap.rule) === null)
    problems.push(`leap_years: Shiro cannot read the rule "${leap.rule}"`)
  const start = obj(data.start)
  const wd = str(start.weekday)
  let startWeekday = 0
  if (wd) {
    const i = week.findIndex((w) => w.toLowerCase() === wd.toLowerCase())
    if (i < 0) problems.push(`start: ${wd} is not a day of the week`)
    else startWeekday = i
  }
  const eras = readEras(list(data.eras))
  const moons: CalendarMoon[] = []
  for (const m of list(data.moons)) {
    const o = obj(m)
    const cycle = num(o.cycle)
    if (!str(o.name) || !cycle || cycle <= 0) {
      problems.push('moons: each moon needs a name and a cycle in days')
      continue
    }
    moons.push({ name: str(o.name), cycle, full: num(o.full) ?? 0 })
  }
  const seasons: CalendarSeason[] = []
  for (const s of list(data.seasons)) {
    const o = obj(s)
    const at = obj(o.starts)
    const mi = monthIndex(months, at.month)
    if (!str(o.name) || mi === null) {
      problems.push('seasons: each season needs a name and the month it starts in')
      continue
    }
    seasons.push({ name: str(o.name), month: mi, day: Math.max(1, num(at.day) ?? 1) })
  }
  const format = str(data.format) || '{day} {month} {year}'
  const formats = [format, ...list(data.formats).map(str).filter(Boolean)].filter(
    (f, i, all) => all.indexOf(f) === i,
  )
  const engine = str(data.engine)
  if (!months.length && !engine) return { calendar: null, problems }
  return {
    calendar: {
      ...(id ? { id } : {}),
      name,
      hours,
      minutes,
      week,
      months,
      leap,
      startWeekday,
      eras,
      moons,
      seasons,
      format,
      formats,
      ...(engine ? { engine } : {}),
    },
    problems,
  }
}

function readEras(raw: unknown[]): CalendarEra[] {
  const out: CalendarEra[] = []
  let forward = 0
  for (const e of raw) {
    const o = obj(e)
    const name = str(o.name)
    if (!name) continue
    const backwards = o.backwards === true
    const firstYear = num(o.first_year) ?? 1
    // The first forward era begins on axis year 1; later ones say where they begin.
    const starts = num(o.starts) ?? (backwards ? 0 : forward ? NaN : 1)
    if (!backwards) forward++
    if (Number.isNaN(starts)) continue
    out.push({ name, short: str(o.short) || name, backwards, firstYear, starts })
  }
  return out
}

function monthIndex(months: CalendarMonth[], v: unknown): number | null {
  const n = num(v)
  if (n !== null && n >= 1 && n <= months.length) return n - 1
  const s = str(v).toLowerCase()
  const i = months.findIndex((m) => m.name.toLowerCase() === s || m.short?.toLowerCase() === s)
  return i < 0 ? null : i
}

// ---------------------------------------------------------------- leap years

type Rule = (year: number) => boolean
const rules = new Map<string, Rule | null>()

/**
 * A leap-year expression over `year`: numbers, `%`, `+`, `-`, comparisons (`=`, `!=`, `<`, `<=`,
 * `>`, `>=`), `and`, `or`, `not` and parentheses. Nothing else is evaluated.
 */
function compileRule(src: string): Rule | null {
  if (rules.has(src)) return rules.get(src)!
  const tokens = src.match(/\s*(year|\d+|!=|<=|>=|==|[%+\-()=<>]|and|or|not)\s*/gy)
  if (!tokens || tokens.join('').length !== src.length) {
    rules.set(src, null)
    return null
  }
  const t = tokens.map((x) => x.trim())
  let i = 0
  type N = (y: number) => number
  const peek = () => t[i]
  const take = () => t[i++]
  const fail = () => {
    throw new Error('rule')
  }
  const atom = (): N => {
    const x = take()
    if (x === 'year') return (y) => y
    if (x === '(') {
      const e = orExpr()
      if (take() !== ')') fail()
      return e
    }
    if (x === 'not') {
      const e = atom()
      return (y) => (e(y) ? 0 : 1)
    }
    if (x === '-') {
      const e = atom()
      return (y) => -e(y)
    }
    if (x && /^\d+$/.test(x)) {
      const n = Number(x)
      return () => n
    }
    return fail()
  }
  const mod = (a: number, b: number) => (b ? ((a % b) + b) % b : NaN)
  const term = (): N => {
    let l = atom()
    while (peek() === '%') {
      take()
      const a = l
      const r = atom()
      l = (y) => mod(a(y), r(y))
    }
    return l
  }
  const sum = (): N => {
    let l = term()
    while (peek() === '+' || peek() === '-') {
      const op = take()
      const a = l
      const r = term()
      l = op === '+' ? (y) => a(y) + r(y) : (y) => a(y) - r(y)
    }
    return l
  }
  const cmp = (): N => {
    const l = sum()
    const op = peek()
    if (!op || !['=', '==', '!=', '<', '<=', '>', '>='].includes(op)) return l
    take()
    const r = sum()
    const f: Record<string, (a: number, b: number) => boolean> = {
      '=': (a, b) => a === b,
      '==': (a, b) => a === b,
      '!=': (a, b) => a !== b,
      '<': (a, b) => a < b,
      '<=': (a, b) => a <= b,
      '>': (a, b) => a > b,
      '>=': (a, b) => a >= b,
    }
    return (y) => (f[op]!(l(y), r(y)) ? 1 : 0)
  }
  const andExpr = (): N => {
    let l = cmp()
    while (peek() === 'and') {
      take()
      const a = l
      const r = cmp()
      l = (y) => (a(y) && r(y) ? 1 : 0)
    }
    return l
  }
  function orExpr(): N {
    let l = andExpr()
    while (peek() === 'or') {
      take()
      const a = l
      const r = andExpr()
      l = (y) => (a(y) || r(y) ? 1 : 0)
    }
    return l
  }
  try {
    const e = orExpr()
    if (i !== t.length) fail()
    const rule: Rule = (y) => !!e(y)
    rules.set(src, rule)
    return rule
  } catch {
    rules.set(src, null)
    return null
  }
}

const mod = (a: number, b: number) => ((a % b) + b) % b

/** Whether an axis year is a leap year. */
export function isLeapYear(c: Calendar, year: number): boolean {
  const l = c.leap
  if (!l) return false
  if (l.rule) return compileRule(l.rule)?.(year) ?? false
  if (!l.every) return false
  if (mod(year, l.every) !== 0) return false
  if (l.except && mod(year, l.except) === 0) return !!l.unless && mod(year, l.unless) === 0
  return true
}

const normalDays = (c: Calendar) => c.months.reduce((n, m) => n + m.days, 0)
const leapExtra = (c: Calendar) => c.months.reduce((n, m) => n + m.leapDays, 0)

export function daysInYear(c: Calendar, year: number): number {
  return normalDays(c) + (isLeapYear(c, year) ? leapExtra(c) : 0)
}

export function daysInMonth(c: Calendar, year: number, month: number): number {
  const m = c.months[month]
  if (!m) return 0
  return m.days + (isLeapYear(c, year) ? m.leapDays : 0)
}

/** Leap years in [1, n] for `every`/`except`/`unless` rules, in closed form. */
function leapsUpTo(c: Calendar, n: number): number {
  const l = c.leap!
  const f = (k?: number) => (k ? Math.floor(n / k) : 0)
  let count = f(l.every)
  if (l.except) count -= Math.floor(n / lcm(l.every!, l.except))
  if (l.except && l.unless) count += Math.floor(n / lcm(lcm(l.every!, l.except), l.unless))
  return count
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a))
const lcm = (a: number, b: number) => (a / gcd(a, b)) * b

/** Leap years among axis years [from, to). */
function leapsBetween(c: Calendar, from: number, to: number): number {
  if (!c.leap || !leapExtra(c) || to <= from) return 0
  const l = c.leap
  if (!l.rule && l.every && Number.isInteger(l.every) && from >= 1) {
    if (l.except && l.unless && (!Number.isInteger(l.except) || !Number.isInteger(l.unless)))
      return countLeaps(c, from, to)
    return leapsUpTo(c, to - 1) - leapsUpTo(c, from - 1)
  }
  return countLeaps(c, from, to)
}
function countLeaps(c: Calendar, from: number, to: number): number {
  let n = 0
  for (let y = from; y < to; y++) if (isLeapYear(c, y)) n++
  return n
}

/** Days from day 1 of year 1 to day 1 of `year` (negative before year 1). */
export function daysBeforeYear(c: Calendar, year: number): number {
  const nd = normalDays(c)
  const ex = leapExtra(c)
  if (year >= 1) return (year - 1) * nd + ex * leapsBetween(c, 1, year)
  return -((1 - year) * nd + ex * leapsBetween(c, year, 1))
}

/** The day index (0 for day 1 of year 1) of a date. Null when the date is not in the calendar. */
export function dayIndex(c: Calendar, d: CalendarDate): number | null {
  if (!Number.isInteger(d.year) || d.month < 0 || d.month >= c.months.length) return null
  if (d.day < 1 || d.day > daysInMonth(c, d.year, d.month)) return null
  let n = daysBeforeYear(c, d.year)
  for (let m = 0; m < d.month; m++) n += daysInMonth(c, d.year, m)
  return n + d.day - 1
}

/** The date of a day index. */
export function dateOfDay(c: Calendar, index: number): CalendarDate {
  const avg = normalDays(c) + (c.leap && leapExtra(c) ? leapExtra(c) / (c.leap.every ?? 4) : 0)
  let year = Math.floor(index / avg) + 1
  while (daysBeforeYear(c, year) > index) year--
  while (daysBeforeYear(c, year + 1) <= index) year++
  let rest = index - daysBeforeYear(c, year)
  let month = 0
  while (month < c.months.length - 1 && rest >= daysInMonth(c, year, month)) {
    rest -= daysInMonth(c, year, month)
    month++
  }
  return { year, month, day: rest + 1 }
}

export const minutesPerDay = (c: Calendar) => c.hours * c.minutes

/** Minutes from the first minute of day 1 of year 1. */
export function toMinutes(c: Calendar, d: CalendarDate): number | null {
  const day = dayIndex(c, d)
  if (day === null) return null
  return day * minutesPerDay(c) + (d.hour ?? 0) * c.minutes + (d.minute ?? 0)
}

export function fromMinutes(c: Calendar, minutes: number): CalendarDate {
  const per = minutesPerDay(c)
  const day = Math.floor(minutes / per)
  const rest = minutes - day * per
  return { ...dateOfDay(c, day), hour: Math.floor(rest / c.minutes), minute: rest % c.minutes }
}

/** The weekday's name of a day index, or '' for a calendar without weeks. */
export function weekdayOf(c: Calendar, index: number): string {
  return c.week.length ? c.week[mod(c.startWeekday + index, c.week.length)]! : ''
}
/** The weekday's place in the week (0 for the first day of the week). */
export const weekdayIndex = (c: Calendar, index: number) =>
  c.week.length ? mod(c.startWeekday + index, c.week.length) : 0

// ---------------------------------------------------------------- eras

/** The era of an axis year and the year's number in it. */
export function eraOf(c: Calendar, year: number): { era: CalendarEra | null; year: number } {
  const forward = c.eras.filter((e) => !e.backwards).sort((a, b) => a.starts - b.starts)
  const first = forward[0]
  for (let i = forward.length - 1; i >= 0; i--) {
    const e = forward[i]!
    if (year >= e.starts) return { era: e, year: year - e.starts + e.firstYear }
  }
  const back = c.eras.find((e) => e.backwards)
  if (back) return { era: back, year: (first?.starts ?? 1) - year - 1 + back.firstYear }
  return { era: first ?? null, year: first ? year - first.starts + first.firstYear : year }
}

/** The axis year of a year counted in an era. */
export function axisYear(c: Calendar, era: CalendarEra | null, year: number): number {
  if (!era) return year
  if (era.backwards) {
    const first = c.eras.filter((e) => !e.backwards).sort((a, b) => a.starts - b.starts)[0]
    return (first?.starts ?? 1) - 1 - (year - era.firstYear)
  }
  return era.starts + (year - era.firstYear)
}

const lastEra = (c: Calendar) =>
  [...c.eras].filter((e) => !e.backwards).sort((a, b) => b.starts - a.starts)[0] ??
  c.eras[0] ??
  null

// ---------------------------------------------------------------- moons and seasons

export type MoonPhase =
  | 'full'
  | 'waning-gibbous'
  | 'last-quarter'
  | 'waning-crescent'
  | 'new'
  | 'waxing-crescent'
  | 'first-quarter'
  | 'waxing-gibbous'

const PHASES: MoonPhase[] = [
  'full',
  'waning-gibbous',
  'last-quarter',
  'waning-crescent',
  'new',
  'waxing-crescent',
  'first-quarter',
  'waxing-gibbous',
]

/** A moon on a day: its phase, how far through its cycle (0 at full), and how much is lit. */
export function moonOn(
  m: CalendarMoon,
  index: number,
): { phase: MoonPhase; age: number; lit: number } {
  const age = mod(index - m.full, m.cycle) / m.cycle
  const phase = PHASES[Math.round(age * 8) % 8]!
  return { phase, age, lit: Math.round(((1 + Math.cos(2 * Math.PI * age)) / 2) * 100) / 100 }
}

/** The season a day falls in, or null for a calendar without seasons. */
export function seasonOf(c: Calendar, d: CalendarDate): CalendarSeason | null {
  if (!c.seasons.length) return null
  const sorted = [...c.seasons].sort((a, b) => a.month - b.month || a.day - b.day)
  let hit: CalendarSeason | null = null
  for (const s of sorted) if (s.month < d.month || (s.month === d.month && s.day <= d.day)) hit = s
  return hit ?? sorted[sorted.length - 1]!
}

// ---------------------------------------------------------------- writing and reading dates

const pad = (n: number) => String(n).padStart(2, '0')

/** Writes a date in the calendar's format; a time is added when given. */
export function formatDate(c: Calendar, d: CalendarDate, pattern = c.format): string {
  const { era, year } = eraOf(c, d.year)
  const index = dayIndex(c, d) ?? 0
  const m = c.months[d.month]
  const out = pattern
    .replace(/\{day\}/g, String(d.day))
    .replace(/\{month\}/g, m?.name ?? String(d.month + 1))
    .replace(/\{month_short\}/g, m?.short ?? m?.name ?? String(d.month + 1))
    .replace(/\{month_number\}/g, String(d.month + 1))
    .replace(/\{year\}/g, String(year))
    .replace(/\{era\}/g, era?.short ?? '')
    .replace(/\{era_name\}/g, era?.name ?? '')
    .replace(/\{weekday\}/g, weekdayOf(c, index))
    .replace(/\s{2,}/g, ' ')
    .trim()
  return d.hour !== undefined ? `${out} ${pad(d.hour)}:${pad(d.minute ?? 0)}` : out
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const alt = (names: string[]) =>
  names
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map(esc)
    .join('|')

/** A format without its era, or without its year and era, as dates may leave them out (18.1). */
function variants(f: string): { pattern: string; year: boolean; era: boolean }[] {
  const strip = (s: string, token: string) =>
    s
      .replace(new RegExp(`[\\s,]*\\{${token}\\}`, 'g'), '')
      .replace(new RegExp(`\\{${token}\\}[\\s,]*`, 'g'), '')
      .trim()
  const out = [{ pattern: f, year: f.includes('{year}'), era: /\{era(_name)?\}/.test(f) }]
  if (/\{era(_name)?\}/.test(f))
    out.push({
      pattern: strip(strip(f, 'era'), 'era_name'),
      year: f.includes('{year}'),
      era: false,
    })
  if (f.includes('{year}'))
    out.push({
      pattern: strip(strip(strip(f, 'era'), 'era_name'), 'year'),
      year: false,
      era: false,
    })
  return out.filter(
    (v) => /\{day\}/.test(v.pattern) && /\{month(_short|_number)?\}/.test(v.pattern),
  )
}

export interface ReadDate extends CalendarDate {
  /** Whether a time of day was given. */
  timed: boolean
  /** A part of the day (`dawn`) given in place of a time. */
  part?: string
}

/**
 * Reads a date in one of the calendar's formats, with an optional time (`08:00`) or part of the
 * day after it. A date without its era is in the last era; without its year, in `year` (the year
 * of the scene before), and null when there is none.
 */
export function parseDate(
  c: Calendar,
  text: string,
  opts: { year?: number; parts?: Record<string, number> } = {},
): ReadDate | null {
  const s = text.trim()
  if (!s || !c.months.length) return null
  const months = alt(c.months.flatMap((m) => [m.name, m.short ?? '']))
  const eras = alt(c.eras.flatMap((e) => [e.name, e.short]))
  const weekdays = alt(c.week)
  const parts = opts.parts ?? {}
  const partAlt = alt(Object.keys(parts))
  const tail = `(?:[\\s,、]+(?:(\\d{1,2}):(\\d{2})${partAlt ? `|(${partAlt})` : ''}))?`
  for (const f of c.formats)
    for (const v of variants(f)) {
      const order: string[] = []
      let src = ''
      for (const piece of v.pattern.split(/(\{[a-z_]+\})/)) {
        if (!piece) continue
        const tok = /^\{([a-z_]+)\}$/.exec(piece)?.[1]
        if (!tok) {
          src += piece.split(/\s+/).map(esc).join('\\s+')
          continue
        }
        order.push(tok)
        src +=
          tok === 'day' || tok === 'month_number'
            ? '(\\d{1,3})'
            : tok === 'month' || tok === 'month_short'
              ? `(${months}|\\d{1,2})`
              : tok === 'year'
                ? '(-?\\d{1,7})'
                : tok === 'era' || tok === 'era_name'
                  ? eras
                    ? `(${eras})`
                    : '()'
                  : tok === 'weekday'
                    ? weekdays
                      ? `(${weekdays})`
                      : '()'
                    : '()'
      }
      const re = new RegExp(`^${src}${tail}$`, 'i')
      const hit = re.exec(s)
      if (!hit) continue
      let day = 0
      let month: number | null = null
      let year: number | null = null
      let era: CalendarEra | null = null
      order.forEach((tok, i) => {
        const g = hit[i + 1] ?? ''
        if (tok === 'day') day = Number(g)
        else if (tok === 'month' || tok === 'month_short' || tok === 'month_number')
          month = monthIndex(c.months, g)
        else if (tok === 'year') year = Number(g)
        else if (tok === 'era' || tok === 'era_name')
          era =
            c.eras.find(
              (e) =>
                e.short.toLowerCase() === g.toLowerCase() ||
                e.name.toLowerCase() === g.toLowerCase(),
            ) ?? null
      })
      if (month === null) continue
      let axis: number
      if (year === null) {
        if (opts.year === undefined) continue
        axis = opts.year
      } else axis = axisYear(c, v.era ? era : lastEra(c), year)
      const [h, mi, partWord] = hit.slice(order.length + 1)
      const date: CalendarDate = { year: axis, month, day }
      if (dayIndex(c, date) === null) continue
      if (h !== undefined) {
        const hour = Number(h)
        const minute = Number(mi)
        if (hour >= c.hours || minute >= c.minutes) continue
        return { ...date, hour, minute, timed: true }
      }
      if (partWord) {
        const key = Object.keys(parts).find((k) => k.toLowerCase() === partWord.toLowerCase())!
        // Parts of the day are written for 24-hour days; other days scale them.
        const at = Math.round((parts[key]! / 1440) * minutesPerDay(c))
        return {
          ...date,
          hour: Math.floor(at / c.minutes),
          minute: at % c.minutes,
          timed: true,
          part: partWord,
        }
      }
      return { ...date, timed: false }
    }
  return null
}

// ---------------------------------------------------------------- Gregorian

const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
const FR_MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
]
const EN_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const FR_DAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche']
const DE_MONTHS = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
]
const DE_DAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']
const ES_MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]
const ES_DAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']
const HI_MONTHS = [
  'जनवरी',
  'फ़रवरी',
  'मार्च',
  'अप्रैल',
  'मई',
  'जून',
  'जुलाई',
  'अगस्त',
  'सितंबर',
  'अक्टूबर',
  'नवंबर',
  'दिसंबर',
]
const HI_DAYS = ['सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार', 'रविवार']
const JA_MONTHS = Array.from({ length: 12 }, (_, i) => `${i + 1}月`)
const JA_DAYS = ['月曜日', '火曜日', '水曜日', '木曜日', '金曜日', '土曜日', '日曜日']

/**
 * Month and day names and how a date reads, in each language: "3. März 2024", "3 de marzo de
 * 2024", "3 मार्च 2024", "2024年3月3日".
 */
const GREGORIAN_NAMES: Record<
  'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  { months: string[]; week: string[]; formats: string[] }
> = {
  en: { months: EN_MONTHS, week: EN_DAYS, formats: ['{month} {day}, {year}'] },
  fr: { months: FR_MONTHS, week: FR_DAYS, formats: ['{day} {month} {year}'] },
  de: { months: DE_MONTHS, week: DE_DAYS, formats: ['{day}. {month} {year}'] },
  // Without its year, "3 de marzo" keeps its "de".
  es: {
    months: ES_MONTHS,
    week: ES_DAYS,
    formats: ['{day} de {month} de {year}', '{day} de {month}'],
  },
  hi: { months: HI_MONTHS, week: HI_DAYS, formats: ['{day} {month} {year}'] },
  // Without its year, "3月3日" drops its "年" too: the year is not stripped with a space here.
  ja: { months: JA_MONTHS, week: JA_DAYS, formats: ['{year}年{month}{day}日', '{month}{day}日'] },
}

/**
 * The Gregorian calendar as rules, so the Calendar view shows books dated in ISO. Day 1 of year 1
 * is a Monday (proleptic Gregorian).
 */
export function gregorian(lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en'): Calendar {
  const { months: names, week, formats } = GREGORIAN_NAMES[lang]
  const lengths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return {
    name: 'Gregorian',
    hours: 24,
    minutes: 60,
    week,
    months: names.map((name, i) => ({ name, days: lengths[i]!, leapDays: i === 1 ? 1 : 0 })),
    leap: { every: 4, except: 100, unless: 400 },
    startWeekday: 0,
    eras: [],
    moons: [],
    seasons: [],
    format: formats[0]!,
    formats: [...formats],
  }
}

/** Days from 0001-01-01 to 1970-01-01 in the proleptic Gregorian calendar. */
export const UNIX_EPOCH_DAY = 719162

/** What a new calendar entry starts from: the spec's example, for the writer to rename (18.1). */
export const CALENDAR_STARTER: Record<string, unknown> = {
  day: { hours: 24, minutes: 60 },
  week: ['Moonday', 'Ashday', 'Tideday', 'Thornday', 'Starday', 'Restday'],
  months: [
    { name: 'Frostmoon', days: 30 },
    { name: 'Thaw', days: 31 },
    { name: 'Seedfall', days: 30, leap_days: 1 },
  ],
  leap_years: { every: 4, except: 100, unless: 400 },
  start: { weekday: 'Moonday' },
  eras: [
    { name: 'Before the Reckoning', short: 'BR', backwards: true },
    { name: 'After the Reckoning', short: 'AR', first_year: 1 },
  ],
  moons: [{ name: 'Sel', cycle: 29.53, full: 3 }],
  seasons: [{ name: 'Winter', starts: { month: 'Frostmoon', day: 1 } }],
  format: '{day} {month} {year} {era}',
}

/** The calendar keys of an entry as YAML, for the calendar's source editor. */
export function calendarSource(data: Record<string, unknown>): string {
  const out: Record<string, unknown> = {}
  for (const k of CALENDAR_KEYS) if (data[k] !== undefined) out[k] = data[k]
  return stringifyYaml(out, { flowCollectionPadding: true, lineWidth: 100 })
}

/**
 * Reads the source editor's YAML back: the calendar keys to write, each key the text leaves out
 * set to undefined so it is removed. Null when the text is not a YAML map.
 */
export function readCalendarSource(text: string): Record<string, unknown> | null {
  let v: unknown
  try {
    v = parseYaml(text)
  } catch {
    return null
  }
  if (v === null || v === undefined) v = {}
  if (typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const k of CALENDAR_KEYS) out[k] = o[k]
  return out
}

// ---------------------------------------------------------------- engines (18.1, 20.2)

/**
 * A calendar no rules can express, read by a plugin (`engine: plugin:<id>`). Its answers come
 * from the plugin's worker; the app keeps them, so reading a story time stays synchronous: a time
 * not answered yet reads as nothing until the answer arrives.
 */
export interface CalendarEngineImpl {
  parse(text: string): { minutes: number; timed?: boolean } | null
  format(minutes: number): string | null
}

const engines = new Map<string, CalendarEngineImpl>()

/** Registers (or, with null, removes) the engine for `plugin:<id>`. */
export function setCalendarEngine(id: string, impl: CalendarEngineImpl | null): void {
  if (impl) engines.set(id, impl)
  else engines.delete(id)
}

/** The engine a calendar names, when one is registered. */
export function engineOf(
  c: Pick<Calendar, 'engine'> | null | undefined,
): CalendarEngineImpl | null {
  const m = /^plugin:(.+)$/.exec(c?.engine ?? '')
  return m ? (engines.get(m[1]!.trim()) ?? null) : null
}
