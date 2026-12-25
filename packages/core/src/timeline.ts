import {
  daysInYear,
  engineOf,
  formatDate,
  fromMinutes,
  minutesPerDay,
  parseDate,
  toMinutes,
  type Calendar,
} from './calendar'
import { sceneInfo } from './meta'
import { sceneBeats } from './plot'
import { frameOf, outOfTime, type Frame } from './story/marks'
import type { Vault } from './vault/vault'

/**
 * Story time (spec 6.11, Board Timeline mode). A scene's `story_time` is a calendar date
 * (`1912-04-14`), a date and time (`1912-04-14 23:40`), or a story day (`Day 3`, `Jour 3 08:00`,
 * `Tag 3`, `Día 3`, `दिन 3`, `3日目`)
 * for books without a calendar. `duration` (`45m`, `2h`, `1d`) sets its length. A book with a
 * calendar of its own (docs/analysis 18) reads dates in that calendar first.
 */
export interface StoryTime {
  kind: 'date' | 'day' | 'calendar'
  /**
   * Minutes from the axis origin: 1970-01-01 for dates, the start of day 1 for story days, the
   * first minute of day 1 of year 1 for a calendar's dates.
   */
  start: number
  /** Whether a time of day was given. */
  timed: boolean
  /** A part of the day (`dawn`, `night`) standing for an approximate time. */
  part?: string
}

/** Approximate times for parts of the day, in minutes after midnight. */
const PARTS: Record<string, number> = {
  'before dawn': 240,
  dawn: 360,
  morning: 540,
  noon: 720,
  afternoon: 900,
  dusk: 1140,
  evening: 1200,
  night: 1320,
  midnight: 0,
  'avant l’aube': 240,
  "avant l'aube": 240,
  aube: 360,
  matin: 540,
  midi: 720,
  'après-midi': 900,
  crépuscule: 1140,
  soir: 1200,
  nuit: 1320,
  minuit: 0,
  'vor tagesanbruch': 240,
  'vor sonnenaufgang': 240,
  sonnenaufgang: 360,
  morgengrauen: 360,
  tagesanbruch: 360,
  morgen: 540,
  vormittag: 600,
  mittag: 720,
  nachmittag: 900,
  dämmerung: 1140,
  abenddämmerung: 1140,
  abend: 1200,
  nacht: 1320,
  mitternacht: 0,
  'antes del amanecer': 240,
  'antes del alba': 240,
  amanecer: 360,
  alba: 360,
  mañana: 540,
  mediodía: 720,
  tarde: 900,
  anochecer: 1140,
  crepúsculo: 1140,
  noche: 1320,
  medianoche: 0,
  'भोर से पहले': 240,
  भोर: 360,
  सुबह: 540,
  दोपहर: 720,
  'दोपहर बाद': 900,
  गोधूलि: 1140,
  शाम: 1200,
  रात: 1320,
  'आधी रात': 0,
  夜明け前: 240,
  夜明け: 360,
  朝: 540,
  正午: 720,
  昼: 720,
  午後: 900,
  夕暮れ: 1140,
  夕方: 1140,
  晩: 1200,
  夜: 1320,
  真夜中: 0,
}

const DATE = /^(-?\d{1,6})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2}))?/
const DAY = /^(?:day|jour|tag|día|dia|दिन)\s+(\d+)(?:,?\s+(?:(\d{1,2}):(\d{2})|(.+)))?$/i
/** A Japanese story day: `3日目`, `3日目 08:00`, `3日目の朝` (or `3日目、朝`). */
const DAY_JA = /^(\d+)日目(?:(?:\s+|[、,]\s*)(\d{1,2}):(\d{2})|(?:\s+|[の、,]\s*)(.+))?$/

export interface StoryTimeContext {
  /** The book's calendar, when it has one. */
  calendar?: Calendar | null
  /** The axis year of the scene before, for a calendar date written without its year. */
  year?: number
}

export function parseStoryTime(
  s: string | null | undefined,
  ctx: StoryTimeContext = {},
): StoryTime | null {
  const t = s?.trim()
  if (!t) return null
  const c = ctx.calendar
  const engine = engineOf(c)
  if (engine) {
    const r = engine.parse(t)
    if (r && Number.isFinite(r.minutes))
      return { kind: 'calendar', start: Math.round(r.minutes), timed: !!r.timed }
  }
  if (c && !c.engine) {
    const r = parseDate(c, t, {
      ...(ctx.year !== undefined ? { year: ctx.year } : {}),
      parts: PARTS,
    })
    if (r) {
      const start = toMinutes(c, r)
      if (start !== null)
        return { kind: 'calendar', start, timed: r.timed, ...(r.part ? { part: r.part } : {}) }
    }
  }
  const d = DATE.exec(t)
  if (d) {
    const [, y, mo, da, h, mi] = d
    // Not `Date.UTC(y, …)`: it takes the years 0 to 99 for 1900 to 1999, so a scene dated
    // 0064-07-18 was shown, sorted and saved back as 1964.
    const date = new Date(0)
    date.setUTCFullYear(Number(y), Number(mo) - 1, Number(da))
    date.setUTCHours(Number(h ?? 0), Number(mi ?? 0), 0, 0)
    const ms = date.getTime()
    if (Number.isNaN(ms)) return null
    if (date.getUTCMonth() !== Number(mo) - 1) return null
    return { kind: 'date', start: Math.round(ms / 60000), timed: h !== undefined }
  }
  const day = DAY.exec(t) ?? DAY_JA.exec(t)
  if (day) {
    const [, n, h, mi, word] = day
    if (Number(n) < 1) return null
    const part = word?.trim().toLowerCase()
    if (part !== undefined && PARTS[part] === undefined) return null
    return {
      kind: 'day',
      start: (Number(n) - 1) * 1440 + (part ? PARTS[part]! : Number(h ?? 0) * 60 + Number(mi ?? 0)),
      timed: h !== undefined || part !== undefined,
      ...(part ? { part: word!.trim() } : {}),
    }
  }
  return null
}

const pad = (n: number) => String(n).padStart(2, '0')

/** The axis year of a calendar story time, so the next scene can leave its year out. */
export function storyYear(t: StoryTime | null, calendar?: Calendar | null): number | undefined {
  return t?.kind === 'calendar' && calendar && !calendar.engine
    ? fromMinutes(calendar, t.start).year
    : undefined
}

/** Reads the story times of scenes in reading order, each date knowing the year before it. */
export function storyTimes(
  times: (string | null | undefined)[],
  calendar?: Calendar | null,
): (StoryTime | null)[] {
  let year: number | undefined
  return times.map((s) => {
    const t = parseStoryTime(s, { calendar, ...(year !== undefined ? { year } : {}) })
    year = storyYear(t, calendar) ?? year
    return t
  })
}

/** Minutes in a story day: 1440, or the calendar's own day. */
export const dayLength = (calendar?: Calendar | null) => (calendar ? minutesPerDay(calendar) : 1440)

/** Writes a story time back in the same form it was read. */
export function formatStoryTime(
  t: StoryTime,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
  calendar?: Calendar | null,
): string {
  if (t.kind === 'calendar') {
    if (!calendar) return String(t.start)
    if (calendar.engine) return engineOf(calendar)?.format(t.start) ?? String(t.start)
    const d = fromMinutes(calendar, t.start)
    const rest = (d.hour ?? 0) * calendar.minutes + (d.minute ?? 0)
    const day = formatDate(calendar, { year: d.year, month: d.month, day: d.day })
    if (t.part) {
      const at = Math.round(((PARTS[t.part.toLowerCase()] ?? -1) / 1440) * minutesPerDay(calendar))
      if (at === rest) return language === 'ja' ? `${day}、${t.part}` : `${day}, ${t.part}`
    }
    return t.timed ? `${day} ${pad(d.hour ?? 0)}:${pad(d.minute ?? 0)}` : day
  }
  if (t.kind === 'day') {
    const day = Math.floor(t.start / 1440) + 1
    const rest = t.start - (day - 1) * 1440
    // Japanese counts the day after its number: 3日目, 3日目 08:00, 3日目の朝.
    if (language === 'ja') {
      if (t.part && PARTS[t.part.toLowerCase()] === rest) return `${day}日目の${t.part}`
      return t.timed ? `${day}日目 ${pad(Math.floor(rest / 60))}:${pad(rest % 60)}` : `${day}日目`
    }
    const word = { en: 'Day', fr: 'Jour', de: 'Tag', es: 'Día', hi: 'दिन' }[language]
    // Moved by whole days, a part of the day stays as the writer wrote it.
    if (t.part && PARTS[t.part.toLowerCase()] === rest) return `${word} ${day}, ${t.part}`
    return t.timed
      ? `${word} ${day} ${pad(Math.floor(rest / 60))}:${pad(rest % 60)}`
      : `${word} ${day}`
  }
  const d = new Date(t.start * 60000)
  const y = d.getUTCFullYear()
  const date = `${y < 0 ? '-' : ''}${String(Math.abs(y)).padStart(4, '0')}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  return t.timed ? `${date} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : date
}

/** `45m`, `2h`, `1.5h`, `3d` (or `3j`) in minutes; a day is the calendar's day when given. */
export function parseDuration(v: unknown, calendar?: Calendar | null): number | null {
  if (typeof v === 'number' && v > 0) return v
  if (typeof v !== 'string') return null
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(m|min|h|d|j)\w*\s*$/i.exec(v)
  if (!m) return null
  const n = Number(m[1]!.replace(',', '.'))
  const unit = m[2]!.toLowerCase()
  const hour = calendar ? calendar.minutes : 60
  return Math.round(n * (unit.startsWith('m') ? 1 : unit === 'h' ? hour : dayLength(calendar)))
}

export interface TimelineBlock {
  id: string
  title: string
  /** Manuscript position, from 1. */
  n: number
  start: number
  end: number
  timed: boolean
  /** An exact time or an explicit duration: only these can overlap. */
  precise: boolean
  part?: string
  location: string | null
  cast: string[]
}

export interface TimelineLane {
  name: string
  blocks: TimelineBlock[]
}

export interface Overlap {
  character: string
  a: string
  b: string
}

export interface Timeline {
  kind: StoryTime['kind'] | null
  lanes: TimelineLane[]
  /** Scenes without a story time, or with one of the other kind, in manuscript order. */
  unplaced: { id: string; title: string; n: number }[]
  overlaps: Overlap[]
  min: number
  max: number
}

const timesOf = (v: Vault) => {
  const scenes = v.scenes()
  const times = storyTimes(
    scenes.map((s) => sceneInfo(s).storyTime),
    v.calendar,
  )
  return scenes.map((s, i) => ({ s, n: i + 1, t: times[i]! }))
}

/** The axis that most scenes use: the book's calendar, ISO dates or story days. */
export function axisOf(times: { t: StoryTime | null }[]): Timeline['kind'] {
  const count = (k: StoryTime['kind']) => times.filter((x) => x.t?.kind === k).length
  const ranked = (['calendar', 'date', 'day'] as const)
    .map((k) => ({ k, n: count(k) }))
    .sort((a, b) => b.n - a.n)
  return ranked[0]!.n ? ranked[0]!.k : null
}

/**
 * The book's scenes on its story axis, one lane per POV character or per plotline. `axis` forces
 * dates or story days, for books shown together.
 */
export function timeline(
  v: Vault,
  lanesBy: 'pov' | 'plotline',
  noLane: string,
  axis?: Timeline['kind'],
): Timeline {
  const all = timesOf(v)
  const kind = axis === undefined ? axisOf(all) : axis
  const blocks: (TimelineBlock & { lanes: string[] })[] = []
  const unplaced: Timeline['unplaced'] = []
  for (const { s, n, t } of all) {
    if (!t || t.kind !== kind) {
      unplaced.push({ id: s.id, title: s.title, n })
      continue
    }
    const info = sceneInfo(s)
    const duration = parseDuration(s.meta.duration, v.calendar)
    const day = t.kind === 'calendar' ? dayLength(v.calendar) : 1440
    const hour = t.kind === 'calendar' && v.calendar ? v.calendar.minutes : 60
    const length = duration ?? (t.timed ? hour : day)
    const lanes =
      lanesBy === 'pov'
        ? [info.pov ?? noLane]
        : Object.keys(sceneBeats(s)).length
          ? Object.keys(sceneBeats(s))
          : [noLane]
    blocks.push({
      id: s.id,
      title: s.title,
      n,
      start: t.start,
      end: t.start + length,
      timed: t.timed,
      precise: duration !== null || (t.timed && !t.part),
      ...(t.part ? { part: t.part } : {}),
      location: info.location,
      cast: info.cast,
      lanes,
    })
  }
  const names: string[] = []
  for (const b of blocks) for (const l of b.lanes) if (!names.includes(l)) names.push(l)
  names.sort((a, b) => (a === noLane ? 1 : b === noLane ? -1 : 0))
  const lanes = names.map((name) => ({
    name,
    blocks: blocks
      .filter((b) => b.lanes.includes(name))
      .map(({ lanes: _l, ...b }) => b)
      .sort((a, b) => a.start - b.start || a.n - b.n),
  }))

  return {
    kind,
    lanes,
    unplaced,
    overlaps: overlapsOf(blocks),
    min: blocks.length ? Math.min(...blocks.map((b) => b.start)) : 0,
    max: blocks.length ? Math.max(...blocks.map((b) => b.end)) : 0,
  }
}

/** One character in two places at once. */
function overlapsOf(blocks: TimelineBlock[]): Overlap[] {
  const overlaps: Overlap[] = []
  const sorted = [...blocks].sort((a, b) => a.start - b.start)
  for (let i = 0; i < sorted.length; i++)
    for (let j = i + 1; j < sorted.length && sorted[j]!.start < sorted[i]!.end; j++) {
      const a = sorted[i]!
      const b = sorted[j]!
      if (!a.precise || !b.precise) continue
      if (!a.location || !b.location || a.location === b.location) continue
      for (const c of a.cast)
        if (b.cast.includes(c)) overlaps.push({ character: c, a: a.id, b: b.id })
    }
  return overlaps
}

export interface SeriesBook {
  /** Number in the series, from 1. */
  book: number
  title: string
  vault: Vault
}

/** Moves a scene on the axis by `minutes`, keeping its form (date or story day). */
export async function shiftStoryTime(v: Vault, sceneId: string, minutes: number) {
  const n = v.node(sceneId)
  const i = v.scenes().findIndex((s) => s.id === sceneId)
  const t = n && i >= 0 ? timesOf(v)[i]!.t : null
  if (!n || !t) return null
  const day = t.kind === 'calendar' ? dayLength(v.calendar) : 1440
  const keepPart = !!t.part && minutes % day === 0
  const step = t.timed ? 15 : day
  const start = keepPart ? t.start + minutes : Math.round((t.start + minutes) / step) * step
  const next = formatStoryTime({ ...t, start }, v.project.language, v.calendar)
  await v.updateMeta(sceneId, { story_time: next, story_date: undefined })
  return next
}

// ---------------------------------------------------------------- chronology

/**
 * The Board's Timeline (docs/board, Timeline): the book's scenes in story order, one column per
 * moment, so a book of four days and a book of forty years both fit, and a flashback is one
 * column away rather than off the edge. Everything comes from the scenes' properties: their
 * story time, duration, point of view, label, plotlines, cast, place and frame, and their place
 * in the book. A scene without a story time keeps its reading place after the scene before it
 * that has one (docs/analysis 4.2, story order) and is marked as placed, never written.
 */
export type ChronologyLanes = 'pov' | 'label' | 'plotline'

export interface ChronologyColumn {
  /** The story time the column stands for; null for a scene placed by its neighbours. */
  time: StoryTime | null
  /** The day as written ("Day 3", "1912-04-14"), on the first column of each day. */
  day: string | null
  /** The time of day as written ("dusk", "22:00"), when the scenes give one. */
  at: string | null
  /** Minutes since the column before it that has a time; null on the first. */
  gap: number | null
}

export interface ChronologyBlock {
  id: string
  title: string
  /** Place in the book, from 1. */
  n: number
  /** Number in the series, from 1, when books are shown together. */
  book: number
  /** Index in `columns`. */
  column: number
  /** No story time on the axis: placed after the scene before it that has one. */
  placed: boolean
  /** The scene's story time as Shiro writes it; null when placed. */
  when: string | null
  /** The scene's story time; null when placed. */
  time: StoryTime | null
  /** A story time of another kind than the axis (story days in a dated book), as written. */
  other: string | null
  /** Its frame, when the frame takes it out of the story's order: a flashback, a flash-forward. */
  frame: Frame | null
}

export interface ChronologyLane {
  name: string
  /** The book of a Whole series lane. */
  book?: number
  blocks: ChronologyBlock[]
}

export interface Chronology {
  kind: Timeline['kind']
  columns: ChronologyColumn[]
  lanes: ChronologyLane[]
  /** The scenes shown, in reading order: the reading path. */
  path: string[]
  /**
   * Where story time goes back from one scene to the next in reading order. `framed` when a frame
   * explains it, as the `time-forward` check reads it: the reading goes back into a flashback, or
   * comes back from a flash-forward. When it comes back further than where the story was before
   * the framed scenes, `from` is that scene.
   */
  jumps: { from: string; to: string; framed: boolean }[]
  overlaps: Overlap[]
  /** How many scenes have a story time on the axis. */
  dated: number
}

interface Entry {
  id: string
  title: string
  n: number
  book: number
  /** Position in reading order across every book shown. */
  at: number
  t: StoryTime | null
  /** A story time of another kind than the axis, as written. */
  other: string | null
  lanes: string[]
  frame: Frame | null
  overlap: TimelineBlock | null
}

function entriesOf(
  v: Vault,
  book: number,
  first: number,
  lanesBy: ChronologyLanes | 'book',
  noLane: string,
  kind: Timeline['kind'],
): Entry[] {
  return timesOf(v).map(({ s, n, t }, i) => {
    const info = sceneInfo(s)
    const beats = Object.keys(sceneBeats(s))
    const lanes =
      lanesBy === 'pov'
        ? [info.pov ?? noLane]
        : lanesBy === 'label'
          ? [info.label ?? noLane]
          : lanesBy === 'plotline'
            ? beats.length
              ? beats
              : [noLane]
            : [noLane]
    const on = t && t.kind === kind ? t : null
    let overlap: TimelineBlock | null = null
    if (on) {
      const duration = parseDuration(s.meta.duration, v.calendar)
      const day = on.kind === 'calendar' ? dayLength(v.calendar) : 1440
      const hour = on.kind === 'calendar' && v.calendar ? v.calendar.minutes : 60
      overlap = {
        id: s.id,
        title: s.title,
        n,
        start: on.start,
        end: on.start + (duration ?? (on.timed ? hour : day)),
        timed: on.timed,
        precise: duration !== null || (on.timed && !on.part),
        location: info.location,
        cast: info.cast,
      }
    }
    return {
      id: s.id,
      title: s.title,
      n,
      book,
      at: first + i,
      t: on,
      other: t && !on ? formatStoryTime(t, v.project.language, v.calendar) : null,
      lanes,
      frame: outOfTime(s.meta) ? frameOf(s.meta) : null,
      overlap,
    }
  })
}

function build(
  all: Entry[],
  kind: Timeline['kind'],
  noLane: string,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  calendar: Calendar | null | undefined,
  laneBook?: (name: string) => number | undefined,
  keep?: (id: string) => boolean,
): Chronology {
  // Story order (docs/analysis 4.2): each scene with a time leads a group, and the scenes without
  // one that follow it in reading order join it; scenes before the first time lead the book.
  const groups: { time: number; head: number; lead: Entry | null; after: Entry[] }[] = []
  let book = -1
  let entries = all
  for (const e of all) {
    if (e.t) groups.push({ time: e.t.start, head: e.at, lead: e, after: [] })
    else if (groups.length && book === e.book) groups[groups.length - 1]!.after.push(e)
    else groups.push({ time: -Infinity, head: e.at, lead: null, after: [e] })
    book = e.book
  }
  groups.sort((a, b) => a.time - b.time || a.head - b.head)
  // Story order is worked out over every scene, then the ones the Board's filter hides are left
  // out, so a scene keeps its place whatever is shown.
  const shown = (e: Entry) => !keep || keep(e.id)
  for (const g of groups) {
    if (g.lead && !shown(g.lead)) g.lead = null
    g.after = g.after.filter(shown)
  }
  entries = entries.filter(shown)

  const columns: ChronologyColumn[] = []
  const columnOf = new Map<string, number>()
  let lastTimed: StoryTime | null = null
  let lastDay: string | null = null
  for (let i = 0; i < groups.length;) {
    // Every group at one time shares a column; the scenes placed after them follow, one each.
    let j = i
    while (j < groups.length && groups[j]!.time === groups[i]!.time) j++
    const same = groups.slice(i, j)
    const lead = same.find((g) => g.lead)?.lead
    if (lead?.t) {
      const t = lead.t
      const full = formatStoryTime(t, language, calendar)
      const engine = t.kind === 'calendar' && !!calendar?.engine
      const date: StoryTime = { kind: t.kind, start: t.start, timed: false }
      const day = engine ? full : formatStoryTime(date, language, calendar)
      const at =
        t.timed && !engine ? full.slice(day.length).replace(/^[,、の\s]+/, '') || null : null
      columns.push({
        time: t,
        day: day === lastDay ? null : day,
        at,
        gap: lastTimed ? t.start - lastTimed.start : null,
      })
      lastTimed = t
      lastDay = day
      for (const g of same) if (g.lead) columnOf.set(g.lead.id, columns.length - 1)
    }
    for (const g of same)
      for (const e of g.after) {
        columns.push({ time: null, day: null, at: null, gap: null })
        columnOf.set(e.id, columns.length - 1)
      }
    i = j
  }

  const blocks = new Map<string, ChronologyBlock>()
  for (const e of entries)
    blocks.set(e.id, {
      id: e.id,
      title: e.title,
      n: e.n,
      book: e.book,
      column: columnOf.get(e.id)!,
      placed: !e.t,
      when: e.t ? formatStoryTime(e.t, language, calendar) : null,
      time: e.t,
      other: e.other,
      frame: e.frame,
    })

  const names: string[] = []
  for (const e of entries) for (const l of e.lanes) if (!names.includes(l)) names.push(l)
  names.sort((a, b) => (a === noLane ? 1 : b === noLane ? -1 : 0))
  const lanes = names.map((name) => {
    const b = laneBook?.(name)
    return {
      name,
      ...(b !== undefined ? { book: b } : {}),
      blocks: entries
        .filter((e) => e.lanes.includes(name))
        .map((e) => blocks.get(e.id)!)
        .sort((x, y) => x.column - y.column || x.n - y.n),
    }
  })

  /** Whether `b`, read after `a`, is before it in story time. */
  const back = (a: Entry, b: Entry) => {
    if (columnOf.get(b.id)! >= columnOf.get(a.id)!) return false
    // A scene dated by its day alone happens some time that day: on the day of the scene before
    // it, it does not go back.
    if (a.t && b.t && (!a.t.timed || !b.t.timed)) {
      const day = (x: StoryTime) =>
        Math.floor(x.start / (x.kind === 'calendar' ? dayLength(calendar) : 1440))
      if (day(a.t) === day(b.t)) return false
    }
    return true
  }
  const jumps: Chronology['jumps'] = []
  for (let i = 1; i < entries.length; i++) {
    const a = entries[i - 1]!
    const b = entries[i]!
    if (a.book !== b.book || !back(a, b)) continue
    // Going back into a framed scene is the frame's doing. Coming back from one (the scene after
    // a flash-forward) is too, unless the story also goes back from where it was before the
    // frame: the framed scenes are aside from the story's order, as the check reads them, and
    // the jump is then from that scene.
    let from = a
    let framed = !!b.frame
    if (!framed && a.frame) {
      let j = i - 2
      while (j >= 0 && entries[j]!.book === b.book && entries[j]!.frame) j--
      const before = j >= 0 && entries[j]!.book === b.book ? entries[j]! : null
      framed = !before || !back(before, b)
      if (before && !framed) from = before
    }
    jumps.push({ from: from.id, to: b.id, framed })
  }

  return {
    kind,
    columns,
    lanes,
    path: entries.map((e) => e.id),
    jumps,
    overlaps: overlapsOf(entries.flatMap((e) => (e.overlap ? [e.overlap] : []))),
    dated: entries.filter((e) => e.t).length,
  }
}

/** The book's scenes in story order, one lane per point of view, label or plotline. */
export function chronology(
  v: Vault,
  lanesBy: ChronologyLanes,
  noLane: string,
  keep?: (id: string) => boolean,
): Chronology {
  const kind = axisOf(timesOf(v))
  return build(
    entriesOf(v, 1, 0, lanesBy, noLane, kind),
    kind,
    noLane,
    v.project.language,
    v.calendar,
    undefined,
    keep,
  )
}

/**
 * Every book of a series in one story order, a lane per book. Only books dated on a calendar
 * (ISO dates or the series' own) line up: one book's Day 1 is not another's, so story days give
 * no shared axis and `kind` is null. Only scenes with a story time are shown.
 */
export function seriesChronology(
  books: SeriesBook[],
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
  keep?: (id: string) => boolean,
): Chronology {
  const kind = axisOf(books.flatMap((b) => timesOf(b.vault)))
  const calendar = books[0]?.vault.calendar
  if (kind !== 'date' && kind !== 'calendar')
    return { kind: null, columns: [], lanes: [], path: [], jumps: [], overlaps: [], dated: 0 }
  let first = 0
  const entries: Entry[] = []
  for (const b of books) {
    const all = entriesOf(b.vault, b.book, first, 'book', b.title, kind)
    first += all.length
    entries.push(...all.filter((e) => e.t))
  }
  const bookOf = new Map(books.map((b) => [b.title, b.book]))
  const c = build(entries, kind, '\u0000', language, calendar, (name) => bookOf.get(name), keep)
  return { ...c, lanes: [...c.lanes].sort((a, b) => (a.book ?? 0) - (b.book ?? 0)) }
}

/** Gives a scene a story time, written in its form: the time of a column it was put in. */
export async function setStoryTime(v: Vault, sceneId: string, t: StoryTime) {
  const next = formatStoryTime(t, v.project.language, v.calendar)
  await v.updateMeta(sceneId, { story_time: next, story_date: undefined })
  return next
}

/** A gap between two moments in the largest unit that keeps it a whole number or so. */
export function gapOf(
  minutes: number,
  calendar?: Calendar | null,
  from?: number,
): { unit: 'minute' | 'hour' | 'day' | 'month' | 'year'; n: number } {
  const hour = calendar ? calendar.minutes : 60
  const day = dayLength(calendar)
  const year =
    calendar && !calendar.engine && calendar.months.length
      ? daysInYear(calendar, from !== undefined ? fromMinutes(calendar, from).year : 1)
      : 365.25
  const n = (x: number) => Math.max(1, Math.round(x))
  if (minutes < hour) return { unit: 'minute', n: n(minutes) }
  if (minutes < day) return { unit: 'hour', n: n(minutes / hour) }
  const days = minutes / day
  if (days < 60) return { unit: 'day', n: n(days) }
  if (days < year * 2) return { unit: 'month', n: n(days / (year / 12)) }
  return { unit: 'year', n: n(days / year) }
}

/**
 * The moment halfway between two story times, to offer a scene put between their columns: a day
 * when they are two days apart or more, else a time of day to the quarter hour.
 */
export function storyTimeBetween(
  a: StoryTime,
  b: StoryTime,
  calendar?: Calendar | null,
): StoryTime {
  const day = a.kind === 'calendar' ? dayLength(calendar) : 1440
  const mid = (a.start + b.start) / 2
  if (Math.abs(b.start - a.start) >= 2 * day)
    return { kind: a.kind, start: Math.floor(mid / day) * day, timed: false }
  return { kind: a.kind, start: Math.round(mid / 15) * 15, timed: true }
}
