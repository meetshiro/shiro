// Script reports (docs/script, "On the Board"): what a production reads off a script before it
// reads the script. Who speaks, in how many scenes and how much; where the scenes are set, inside
// or out; and at what time of day. All of it comes from the scene headings and the cues.
import { bookOf, isScriptFormat, sceneFormat, type BookSource } from '../book'
import {
  readScript,
  scriptElements,
  scriptPage,
  scriptPages,
  scriptStyle,
  type ScriptStyle,
} from './fountain'

/** Inside, outside or both, as a heading says it (`INT.`, `EXT.`, `INT./EXT.`, `I/E`). */
export type ScriptSetting = 'int' | 'ext' | 'int-ext'

/** A scene heading read into its parts: `INT. RIVER LANDING - DAWN`. */
export interface ScriptHeading {
  setting: ScriptSetting | null
  /** Where, in the heading's own words: `RIVER LANDING`. */
  place: string
  /** When: `DAWN`, `NIGHT`, `JOUR`; '' when the heading doesn't say. */
  time: string
}

const SETTING = /^(INT\.?\/EXT|EXT\.?\/INT|I\/E|E\/I|INT|EXT|EST)[.\s]\s*/i

/** Reads a scene heading: its setting, its place, and the time after the last dash. */
export function readHeading(text: string): ScriptHeading {
  let rest = text.trim()
  let setting: ScriptSetting | null = null
  const m = SETTING.exec(rest)
  if (m) {
    const w = m[1]!.toUpperCase()
    setting = w.startsWith('INT') && !w.includes('/') ? 'int' : w.includes('/') ? 'int-ext' : 'ext'
    rest = rest.slice(m[0].length)
  }
  // The time is what follows the last dash: `RIVER LANDING - DAWN`, `CUISINE – JOUR`.
  const dash = /\s+[-–—]\s+(?!.*\s[-–—]\s)/.exec(rest)
  const place = (dash ? rest.slice(0, dash.index) : rest).replace(/[.\s]+$/, '').trim()
  const time = dash ? rest.slice(dash.index + dash[0].length).trim() : ''
  return { setting, place, time }
}

/** A scene of the script as the report reads it. */
export interface ScriptSceneText {
  id: string
  body: string
  style: ScriptStyle
}

export interface ScriptReport {
  /** The script's length in eighths of a page, and in pages. */
  eighths: number
  pages: number
  scenes: { id: string; eighths: number; headings: ScriptHeading[] }[]
  /** Who speaks, the most speeches first. */
  cast: { name: string; scenes: string[]; speeches: number; words: number }[]
  /** Where scenes are set, the most used first. */
  places: { place: string; settings: ScriptSetting[]; scenes: string[]; eighths: number }[]
  /** Times of day, the most used first. */
  times: { time: string; scenes: string[] }[]
}

const words = (s: string) => s.split(/\s+/).filter(Boolean).length

/** The report for script scenes, in book order. */
export function scriptReport(scenes: readonly ScriptSceneText[]): ScriptReport {
  const cast = new Map<string, ScriptReport['cast'][number]>()
  const places = new Map<string, ScriptReport['places'][number]>()
  const times = new Map<string, ScriptReport['times'][number]>()
  const out: ScriptReport['scenes'] = []
  let lines = 0
  let eighths = 0
  const addTo = <T extends { scenes: string[] }>(m: Map<string, T>, key: string, make: () => T) => {
    const x = m.get(key) ?? make()
    m.set(key, x)
    return x
  }
  for (const sc of scenes) {
    const page = scriptPage(sc.style)
    const size = scriptPages(sc.body, page)
    lines += size.lines / page.lines
    eighths += size.eighths
    const els = scriptElements(readScript(sc.body, { stage: sc.style !== 'screenplay' }))
    const headings = els.filter((e) => e.role === 'heading').map((e) => readHeading(e.lines[0]!))
    out.push({ id: sc.id, eighths: size.eighths, headings })
    for (const h of headings) {
      if (h.place) {
        const p = addTo(places, h.place.toUpperCase(), () => ({
          place: h.place,
          settings: [],
          scenes: [],
          eighths: 0,
        }))
        if (h.setting && !p.settings.includes(h.setting)) p.settings.push(h.setting)
        if (!p.scenes.includes(sc.id)) {
          p.scenes.push(sc.id)
          // A scene's length goes to the first place it is set in.
          if (h === headings.find((x) => x.place)) p.eighths += size.eighths
        }
      }
      if (h.time) {
        const t = addTo(times, h.time.toUpperCase(), () => ({ time: h.time, scenes: [] }))
        if (!t.scenes.includes(sc.id)) t.scenes.push(sc.id)
      }
    }
    let speaker: string | null = null
    for (const e of els) {
      if (e.role === 'character') {
        speaker = (e.speaker ?? e.lines[0]!).toUpperCase()
        const c = addTo(cast, speaker, () => ({
          name: speaker!,
          scenes: [],
          speeches: 0,
          words: 0,
        }))
        c.speeches++
        if (!c.scenes.includes(sc.id)) c.scenes.push(sc.id)
      } else if (e.role === 'dialogue' && speaker)
        cast.get(speaker)!.words += words(e.lines.join(' '))
      else if (e.role !== 'parenthetical' && e.role !== 'lyric') speaker = null
    }
  }
  const byUse = <T extends { scenes: string[] }>(a: T, b: T) => b.scenes.length - a.scenes.length
  return {
    eighths,
    pages: Math.round(lines * 10) / 10,
    scenes: out,
    cast: [...cast.values()].sort((a, b) => b.speeches - a.speeches || b.words - a.words),
    places: [...places.values()].sort((a, b) => byUse(a, b) || b.eighths - a.eighths),
    times: [...times.values()].sort(byUse),
  }
}

/** A scene's preset when it is a script, in its book: null for prose and poetry. */
export function sceneScriptStyle(
  meta: Record<string, unknown>,
  project: BookSource & { language?: unknown },
  series?: { genre?: unknown } | null,
): ScriptStyle | null {
  const f = sceneFormat(meta, bookOf(project, series))
  return isScriptFormat(f) ? scriptStyle(f, String(project.language ?? '')) : null
}
