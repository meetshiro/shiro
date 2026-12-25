import type { LabelColor } from './meta'
import type { BinderNode, ProjectFile, Vault } from './vault/vault'

/**
 * Plotlines (spec 6.8, Board Grid mode): main plot, subplots and arcs as rows, scenes as
 * columns. A scene's front matter lists the plotlines it advances and a short beat for each, so
 * Cards, List and Grid stay in sync:
 *
 * ```yaml
 * plotlines: [Main plot, Mara's arc]
 * plot_beats:
 *   Main plot: The storm cuts the island off.
 * ```
 *
 * `beats` is the scene's own list of beats (Plan beats, Next scenes, scene structures). Older
 * projects kept the plotline map in `beats`; it is still read, and moves to `plot_beats` the first
 * time a plotline beat of that scene changes.
 */
export interface PlotlineDef {
  name: string
  color: LabelColor
}

const DEFAULTS: Record<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', PlotlineDef[]> = {
  en: [{ name: 'Main plot', color: 'vermilion' }],
  fr: [{ name: 'Intrigue principale', color: 'vermilion' }],
  de: [{ name: 'Haupthandlung', color: 'vermilion' }],
  es: [{ name: 'Trama principal', color: 'vermilion' }],
  hi: [{ name: 'मुख्य कथानक', color: 'vermilion' }],
  ja: [{ name: 'メインプロット', color: 'vermilion' }],
}

export function plotlinesFor(p: Pick<ProjectFile, 'plotlines' | 'language'>): PlotlineDef[] {
  return p.plotlines?.length ? p.plotlines : DEFAULTS[p.language]
}

/** The beats of one scene by plotline; a plotline listed without a beat has an empty one. */
export function sceneBeats(n: Pick<BinderNode, 'meta'>): Record<string, string> {
  const out: Record<string, string> = {}
  const listed = n.meta.plotlines
  if (Array.isArray(listed)) for (const p of listed) if (typeof p === 'string' && p) out[p] = ''
  for (const map of [legacyMap(n), n.meta.plot_beats])
    if (map && typeof map === 'object' && !Array.isArray(map))
      for (const [k, v] of Object.entries(map)) out[k] = typeof v === 'string' ? v : ''
  return out
}

/** The plotline map an older project kept in `beats`, if this scene has one. */
function legacyMap(n: Pick<BinderNode, 'meta'>): Record<string, unknown> | undefined {
  const b = n.meta.beats
  return b && typeof b === 'object' && !Array.isArray(b)
    ? (b as Record<string, unknown>)
    : undefined
}

export interface GridScene {
  id: string
  title: string
  /** Its chapter's name (Vault.chapterOf); '' for a scene outside any chapter. */
  chapter: string
  /** The part of the book it is in (Vault.partOf), if any. */
  part?: string
  /** Position in manuscript order, from 1. */
  n: number
  beats: Record<string, string>
}

export interface PlotGrid {
  plotlines: PlotlineDef[]
  scenes: GridScene[]
  /** Scenes that advance no plotline, flagged in the grid. */
  idle: string[]
}

/** The grid for a vault: every plotline defined or used, and every scene in manuscript order. */
export function plotGrid(v: Vault): PlotGrid {
  const defined = plotlinesFor(v.project)
  const plotlines = [...defined]
  const scenes = v.scenes().map((s, i): GridScene => {
    const part = v.partOf(s.id)
    const beats = sceneBeats(s)
    for (const name of Object.keys(beats))
      if (!plotlines.some((p) => p.name === name)) plotlines.push({ name, color: 'slate' })
    return {
      id: s.id,
      title: s.title,
      chapter: v.chapterOf(s.id)?.title ?? '',
      ...(part ? { part: part.title } : {}),
      n: i + 1,
      beats,
    }
  })
  return {
    plotlines,
    scenes,
    idle: scenes.filter((s) => !Object.keys(s.beats).length).map((s) => s.id),
  }
}

/**
 * Front matter for a scene's plotline beats; the plotlines list follows, and empty fields are
 * removed. An older plotline map in `beats` is moved out; a list of the scene's own beats stays.
 */
function beatsPatch(n: Pick<BinderNode, 'meta'>, beats: Record<string, string>) {
  const names = Object.keys(beats)
  const notes = Object.fromEntries(Object.entries(beats).filter(([, v]) => v.trim()))
  return {
    plotlines: names.length ? names : undefined,
    plot_beats: Object.keys(notes).length ? notes : undefined,
    ...(legacyMap(n) ? { beats: undefined } : {}),
  }
}

/** Sets (or, with `null`, removes) the beat of `plotline` in a scene. */
export async function setBeat(v: Vault, sceneId: string, plotline: string, beat: string | null) {
  const n = v.node(sceneId)
  if (!n) throw new Error('No such scene')
  const beats = sceneBeats(n)
  if (beat === null) delete beats[plotline]
  else beats[plotline] = beat
  return v.updateMeta(sceneId, beatsPatch(n, beats))
}

/** Moves a beat from one scene to another on the same plotline. */
export async function moveBeat(v: Vault, plotline: string, from: string, to: string) {
  if (from === to) return
  const beat = sceneBeats(v.node(from)!)[plotline]
  if (beat === undefined) return
  const target = sceneBeats(v.node(to)!)
  if (target[plotline]) throw new Error('That scene already has a beat on this plotline')
  await setBeat(v, to, plotline, beat)
  await setBeat(v, from, plotline, null)
}

/** Adds, renames or recolours plotlines; renaming carries every scene's beats over. */
export async function savePlotlines(
  v: Vault,
  next: PlotlineDef[],
  renamed: Record<string, string> = {},
) {
  for (const s of v.scenes()) {
    const beats = sceneBeats(s)
    let changed = false
    for (const [from, to] of Object.entries(renamed)) {
      if (from in beats) {
        beats[to] = beats[from]!
        delete beats[from]
        changed = true
      }
    }
    if (changed) await v.updateMeta(s.id, beatsPatch(s, beats))
  }
  await v.saveProject({ plotlines: next })
}
