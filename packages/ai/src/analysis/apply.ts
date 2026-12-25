import {
  KNOWLEDGE_TYPES,
  asLink,
  contextOf,
  linkTarget,
  quoteIn,
  readValue,
  type BinderNode,
  type Entry,
  type LedgerFile,
  type Reading,
  type SceneFieldDef,
} from '@shiro/core'
import type { WriteMode } from '../actions/format'
import { NARRATOR, READER, type ReadingPart } from './schema'

/**
 * From a model's answer to readings, and from readings to front matter (docs/analysis sections
 * 5.3, 11.5 and 11.6). Every value must carry a quote that is in the text: an item without one is
 * dropped. Names become World entries by id; a name that matches no entry is kept as `raw` and
 * offered as a new entry, never created. Front matter mirrors a field only where it is empty or
 * still carries the AI dot: a value the writer typed or confirmed is never replaced.
 */

export type NewReading = Omit<Reading, 'id' | 'state' | 'by'>

export interface Applied {
  readings: NewReading[]
  /** Items dropped for want of a quote in the text, or a value of the wrong type. */
  dropped: number
  /** Names a fact was about that match no entry: offered as new entries, never created. */
  unknown?: string[]
}

/** A quote with the paragraph markers the prompt added taken off. */
export const cleanQuote = (q: string) =>
  q
    .replace(/^\s*¶\d+\s*/, '')
    .replace(/^["“«]\s*|\s*["”»]$/g, '')
    .trim()

/** An entry by its name or one of its aliases, of the kinds a field takes. */
export function entryNamed(entries: Entry[], name: string, kinds?: string[]): Entry | undefined {
  const want = name.trim().toLowerCase()
  if (!want) return undefined
  const fit = (e: Entry) => !kinds?.length || kinds.includes(e.kind)
  return (
    entries.find((e) => fit(e) && e.name.toLowerCase() === want) ??
    entries.find((e) => fit(e) && e.aliases.some((a) => a.toLowerCase() === want))
  )
}

/** Readings from one analyzer's part of the answer. */
export function readingsFrom(
  parts: ReadingPart[],
  answer: unknown,
  ctx: {
    text: string
    entries: Entry[]
    when: string
    model?: string
    /** The scene's point of view character, by entry id: "I" in a first-person scene (8.3). */
    pov?: string
    /** The scene, for a fact that ends here (`until`). */
    scene?: string
  },
): Applied {
  const out: Applied = { readings: [], dropped: 0 }
  const obj = answer && typeof answer === 'object' ? (answer as Record<string, unknown>) : {}
  for (const p of parts) {
    const items = Array.isArray(obj[p.key]) ? (obj[p.key] as unknown[]) : []
    if (p.kind === 'fact' || p.kind === 'mark') {
      factReadings(p, items, ctx, out)
      continue
    }
    const max = p.kind === 'data' ? (p.max ?? 1) : p.def?.type === 'entries' ? Infinity : 1
    const seen = new Set<string>()
    for (const it of items) {
      if (out.readings.filter((r) => r.key === p.key).length >= max) break
      const o = it && typeof it === 'object' ? (it as Record<string, unknown>) : {}
      const quote = typeof o.quote === 'string' ? cleanQuote(o.quote) : ''
      if (!quote || !quoteIn(ctx.text, quote)) {
        out.dropped++
        continue
      }
      const base: NewReading = {
        subject: 'scene',
        key: p.key,
        quote,
        context: contextOf(ctx.text, quote),
        when: ctx.when,
        ...(ctx.model ? { model: ctx.model } : {}),
      }
      if (p.kind === 'data') {
        if (o.value === undefined) {
          out.dropped++
          continue
        }
        // A key that gives several items gives each value once.
        const id = JSON.stringify(o.value)
        if (seen.has(id)) continue
        seen.add(id)
        out.readings.push({ ...base, value: o.value })
        continue
      }
      const def = p.def!
      if (def.type === 'entry' || def.type === 'entries') {
        const name = typeof o.value === 'string' ? (linkTarget(o.value) ?? '') : ''
        if (!name) {
          out.dropped++
          continue
        }
        const e = entryNamed(ctx.entries, name, def.kinds)
        const id = e ? `entry:${e.id}` : `raw:${name.toLowerCase()}`
        if (seen.has(id)) continue
        seen.add(id)
        out.readings.push(e ? { ...base, value: `entry:${e.id}` } : { ...base, raw: name })
        continue
      }
      const v = readValue(def, typeof o.value === 'string' ? o.value.trim() : o.value)
      if (v === null || (typeof v === 'string' && !v.trim())) {
        out.dropped++
        continue
      }
      out.readings.push({ ...base, value: v })
    }
  }
  return out
}

/** Facts about entries or the reader, and marks on passages (7.3, 14.1), each with its quote. */
function factReadings(
  p: ReadingPart,
  items: unknown[],
  ctx: Parameters<typeof readingsFrom>[2],
  out: Applied,
) {
  const seen = new Set<string>()
  for (const it of items) {
    const o = it && typeof it === 'object' ? (it as Record<string, unknown>) : {}
    const quote = typeof o.quote === 'string' ? cleanQuote(o.quote) : ''
    if (!quote || !quoteIn(ctx.text, quote)) {
      out.dropped++
      continue
    }
    const base = {
      quote,
      context: contextOf(ctx.text, quote),
      when: ctx.when,
      ...(ctx.model ? { model: ctx.model } : {}),
    }
    if (p.kind === 'mark') {
      const kind = typeof o.kind === 'string' ? o.kind : ''
      if (!p.marks?.includes(kind)) {
        out.dropped++
        continue
      }
      out.readings.push({ ...base, subject: 'passage', key: kind })
      continue
    }
    const t = p.type!
    const name = typeof o.subject === 'string' ? (linkTarget(o.subject) ?? o.subject).trim() : ''
    let subject: string | null = null
    if (t.held && READER.test(name)) subject = 'reader'
    else if (NARRATOR.test(name)) subject = ctx.pov ? `entry:${ctx.pov}` : null
    else {
      const e = entryNamed(ctx.entries, name, t.kinds.length ? t.kinds : undefined)
      if (e) subject = `entry:${e.id}`
      else if (name && !NARRATOR.test(name)) (out.unknown ??= []).push(name)
    }
    if (!subject) {
      out.dropped++
      continue
    }
    let value: unknown = o.value
    if (typeof value === 'string') {
      value = value.trim()
      // Knowledge is of a secret or an entry when it names one, else a statement kept as written.
      if (KNOWLEDGE_TYPES.has(t.id) || t.value.type === 'entry' || t.value.type === 'entries') {
        const target = linkTarget(value as string) ?? (value as string)
        const e = entryNamed(ctx.entries, target, t.value.kinds)
        if (e) value = `entry:${e.id}`
      }
    }
    if (value === undefined || value === null || value === '') {
      out.dropped++
      continue
    }
    const stance =
      typeof o.stance === 'string' && ['suspects', 'believes', 'pretends'].includes(o.stance)
        ? o.stance
        : undefined
    const how = typeof o.how === 'string' && o.how.trim() ? o.how.trim().slice(0, 40) : undefined
    const id = `${subject}|${JSON.stringify(value)}|${o.until === true}`
    if (seen.has(id)) continue
    seen.add(id)
    out.readings.push({
      ...base,
      subject,
      key: t.id,
      value,
      ...(stance ? { stance } : {}),
      ...(how ? { how } : {}),
      ...(o.until === true && ctx.scene ? { until: ctx.scene } : {}),
    })
  }
}

/** A reading's value as front matter holds it: entries as wikilinks by their current name. */
function frontValue(r: Reading, entries: Entry[]): string | null {
  if (typeof r.value === 'string' && r.value.startsWith('entry:')) {
    const e = entries.find((x) => x.id === r.value!.toString().slice(6))
    return e ? asLink(e.name) : null
  }
  return r.value === undefined ? null : String(r.value)
}

export interface Mirror {
  /** The front matter change, `undefined` removing a key; empty when nothing changes. */
  meta: Record<string, unknown>
  /** Fields the writer set where Shiro reads something else: offered once, never written. */
  proposals: { key: string; value: unknown }[]
}

const isEmpty = (v: unknown) =>
  v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)

/**
 * What an analyzer's readings put into the scene's front matter. `fill` writes an empty field,
 * or one with the AI dot, and marks it with the dot; `propose` never writes. A rejected reading
 * is never mirrored, and a field with the dot whose readings are all gone is emptied: every value
 * with the dot has its quote.
 */
export function mirror(
  n: Pick<BinderNode, 'meta'>,
  ledger: LedgerFile,
  by: string,
  fields: { def: SceneFieldDef; write: WriteMode }[],
  entries: Entry[],
): Mirror {
  const filled = Array.isArray(n.meta.ai_filled) ? (n.meta.ai_filled as string[]).slice() : []
  const out: Mirror = { meta: {}, proposals: [] }
  let dots = filled.slice()
  for (const { def, write } of fields) {
    const mine = ledger.readings.filter(
      (r): r is Reading =>
        r.key === def.key && r.by === by && 'state' in r && r.state !== 'rejected' && !r.raw,
    )
    const values = mine.map((r) => frontValue(r, entries)).filter((v): v is string => v !== null)
    const want: unknown =
      def.type === 'entries'
        ? [...new Set(values)]
        : def.type === 'entry'
          ? (values[0] ?? null)
          : (mine[0]?.value ?? null)
    const current = n.meta[def.key]
    const dotted = filled.includes(def.key)
    const same = JSON.stringify(normal(def, current)) === JSON.stringify(normal(def, want))
    if (isEmpty(want)) {
      if (dotted && write === 'fill' && !isEmpty(current)) {
        out.meta[def.key] = undefined
        dots = dots.filter((k) => k !== def.key)
      }
      continue
    }
    if (write === 'fill' && (isEmpty(current) || dotted)) {
      if (!same) out.meta[def.key] = want
      if (!dots.includes(def.key)) dots.push(def.key)
    } else if (!same) out.proposals.push({ key: def.key, value: want })
  }
  if (JSON.stringify(dots) !== JSON.stringify(filled))
    out.meta.ai_filled = dots.length ? dots : undefined
  return out
}

/** A value compared as the field reads it, so `[[Mara]]` and `Mara` are the same. */
function normal(def: SceneFieldDef, v: unknown): unknown {
  if (isEmpty(v)) return null
  const r = readValue(def, v)
  return Array.isArray(r) ? [...r].sort() : r
}
