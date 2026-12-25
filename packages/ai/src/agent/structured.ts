import { complete, type ChatRequest, type Usage } from '../types'
import type { ModelHandle } from './harness'

const STRUCTURED_TEMPERATURE = 0.3

/**
 * One schema-forced call, checked, retried once with the error, else null. Models without native
 * structured output get the schema in the prompt instead, after the last message's own words: in
 * the system prompt, ahead of the material, a shape that differs per call kept a local server from
 * reusing what it had already read of the same material.
 */
export async function structuredCall<T>(
  m: ModelHandle,
  req: Omit<ChatRequest, 'model'>,
  schema: { name: string; schema: Record<string, unknown> },
  check: (v: unknown) => string | null,
  signal?: AbortSignal,
  /** The raw JSON so far, as it streams; a retry starts again from ''. */
  onRaw?: (raw: string) => void,
  /**
   * A value to keep from a reply that failed the check, instead of asking again: a retry streams
   * a second reply over the first, which the writer sees start over.
   */
  salvage?: (raw: string) => T | null,
): Promise<{ value: T | null; raw: string; usage: Usage }> {
  const native = m.profile.structuredOutput !== 'prompt'
  let messages = native
    ? req.messages
    : addToLast(
        req.messages,
        `Reply with one JSON object only, filled in with your answer. Do not repeat the schema itself (no "type" or "properties" around it). The JSON Schema it must follow:\n${JSON.stringify(schema.schema)}`,
      )
  let maxTokens = req.maxTokens
  const usage: Usage = { inputTokens: 0, outputTokens: 0 }
  let raw = ''
  for (let attempt = 0; attempt < 2; attempt++) {
    let sofar = ''
    const res = await complete(
      m.adapter,
      {
        ...req,
        messages,
        ...(maxTokens != null ? { maxTokens } : {}),
        model: m.id,
        temperature: req.temperature ?? STRUCTURED_TEMPERATURE,
        ...(native ? { schema } : {}),
      },
      signal,
      onRaw
        ? (d) => {
            sofar += d
            onRaw(sofar)
          }
        : undefined,
    )
    usage.inputTokens += res.usage.inputTokens
    usage.outputTokens += res.usage.outputTokens
    raw = res.text
    let error: string | null
    let value: unknown = null
    if (res.stop === 'length') error = 'The answer was cut off. Answer more briefly.'
    else {
      try {
        value = unwrapSchemaEcho(JSON.parse(stripFence(res.text)), schema.schema)
        error = check(value)
      } catch {
        error = 'That was not valid JSON.'
      }
    }
    if (!error) return { value: value as T, raw, usage }
    const kept = salvage?.(res.text)
    if (kept != null) return { value: kept, raw, usage }
    // A reply cut off before a word of it (the model's thinking spent the budget) gets the room
    // it lacked: asked again in the same budget, it is cut off again.
    const blank = !res.text.trim()
    if (res.stop === 'length' && blank && maxTokens != null) maxTokens *= 2
    // An empty reply is not said back: providers refuse an empty text block (Anthropic answers
    // 400, "text content blocks must be non-empty"), so the retry asks again from the prompt. Nor
    // is a cut one: sent back with its answer to come, it overflowed a small window (the room kept
    // is for one answer), so the prompt is asked again with a word on its length.
    messages = blank
      ? messages
      : res.stop === 'length'
        ? addToLast(
            messages,
            'Your first answer to this was too long and was cut off. Answer more briefly.',
          )
        : [
            ...messages,
            { role: 'assistant', content: [{ type: 'text', text: res.text }] },
            { role: 'user', content: [{ type: 'text', text: `${error} Try once more.` }] },
          ]
  }
  return { value: null, raw, usage }
}

/**
 * The messages with a text added at the end of the last one the writer's side sent (the user's),
 * after everything it holds; the earlier parts stay as they were, so a cached prefix still holds.
 */
function addToLast(messages: ChatRequest['messages'], text: string): ChatRequest['messages'] {
  const i = messages.map((x) => x.role).lastIndexOf('user')
  if (i < 0) return [...messages, { role: 'user', content: [{ type: 'text', text }] }]
  return messages.map((x, j) =>
    j === i ? { ...x, content: [...x.content, { type: 'text' as const, text }] } : x,
  )
}

/**
 * The fields of a JSON object that came before `key`, parsed, from a reply cut off at or after
 * that key: `{"found": ["Maëlle"], "plan": [{"ti` gives `{found: ["Maëlle"]}`. Null when the
 * reply does not reach the key whole, or what comes before it does not parse.
 */
export function jsonBefore(raw: string, key: string): Record<string, unknown> | null {
  const m = new RegExp(`[,{]\\s*"${key}"\\s*:`).exec(raw)
  const start = raw.indexOf('{')
  if (!m || start < 0 || m.index < start) return null
  const head = raw.slice(start, m.index + 1).replace(/,$/, '')
  try {
    const v = JSON.parse(head.endsWith('{') ? '{}' : `${head}}`) as unknown
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/**
 * Smaller models given a schema in the prompt often answer with the schema's shape around their
 * data: `{"type": "object", "properties": {"answer": "…"}}`. The data inside is what they meant.
 */
export function unwrapSchemaEcho(v: unknown, schema: Record<string, unknown>): unknown {
  if (!isObject(v) || !isObject(v.properties)) return v
  const wanted = isObject(schema.properties) ? Object.keys(schema.properties) : []
  // A real field named "properties" stays as it is.
  if (wanted.includes('properties') || wanted.some((k) => k in v)) return v
  const inner = v.properties
  // Values that are themselves schemas ({"type": "string"}) are no answer at all.
  const data = Object.values(inner).some((x) => !isObject(x) || !('type' in x))
  return data && Object.keys(inner).some((k) => wanted.includes(k)) ? inner : v
}

const isObject = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === 'object' && !Array.isArray(x)

export function stripFence(s: string) {
  const t = s.trim()
  const m = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(t)
  const body = m ? m[1]! : t
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  return start >= 0 && end > start ? body.slice(start, end + 1) : body
}

/**
 * A string field of a JSON object that is still streaming, decoded as far as it has come:
 * `{"answer": "The ferr` gives "The ferr". Null until the field's opening quote arrives.
 */
export function partialJsonString(raw: string, key: string): string | null {
  return partialJsonField(raw, key)?.value ?? null
}

/**
 * The strings of an array field of a JSON object that is still streaming, those whole so far:
 * `{"found": ["Maëlle", "The isl` gives ["Maëlle"]. Empty until the first one closes.
 */
export function partialJsonStrings(raw: string, key: string): string[] {
  const m = new RegExp(`"${key}"\\s*:\\s*\\[`).exec(raw)
  if (!m) return []
  const out: string[] = []
  let i = m.index + m[0].length
  while (i < raw.length) {
    const c = raw[i]!
    if (c === ']') break
    if (c !== '"') {
      i++
      continue
    }
    // Its closing quote; a string still coming is not one yet.
    let end = i + 1
    while (end < raw.length && raw[end] !== '"') end += raw[end] === '\\' ? 2 : 1
    if (end >= raw.length) break
    try {
      out.push(JSON.parse(raw.slice(i, end + 1)) as string)
    } catch {
      break
    }
    i = end + 1
  }
  return out
}

/** The same, saying whether the string is whole: its closing quote has arrived. */
export function partialJsonField(
  raw: string,
  key: string,
): { value: string; closed: boolean } | null {
  const m = new RegExp(`"${key}"\\s*:\\s*"`).exec(raw)
  if (!m) return null
  let out = ''
  for (let i = m.index + m[0].length; i < raw.length; i++) {
    const c = raw[i]!
    if (c === '"') return { value: out, closed: true }
    if (c !== '\\') {
      out += c
      continue
    }
    const n = raw[i + 1]
    // An escape cut in half waits for the next piece.
    if (n === undefined) break
    if (n === 'u') {
      const hex = raw.slice(i + 2, i + 6)
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) break
      out += String.fromCharCode(parseInt(hex, 16))
      i += 5
      continue
    }
    out += ({ n: '\n', t: '\t', r: '\r', b: '\b', f: '\f' } as Record<string, string>)[n] ?? n
    i++
  }
  return { value: out, closed: false }
}

/**
 * The objects of an array field of a JSON object cut off before its end, those whole so far,
 * parsed: `{"chapters": [{"title": "A"}, {"title": "B"}, {"ti` gives the first two. Empty when
 * none closed.
 */
export function partialJsonObjects(raw: string, key: string): unknown[] {
  const m = new RegExp(`"${key}"\\s*:\\s*\\[`).exec(raw)
  if (!m) return []
  const out: unknown[] = []
  let i = m.index + m[0].length
  while (i < raw.length) {
    const c = raw[i]!
    if (c === ']') break
    if (c !== '{') {
      i++
      continue
    }
    // Its closing brace, strings and the objects inside it stepped over.
    let depth = 0
    let end = i
    for (; end < raw.length; end++) {
      const x = raw[end]!
      if (x === '"') {
        end++
        while (end < raw.length && raw[end] !== '"') end += raw[end] === '\\' ? 2 : 1
      } else if (x === '{' || x === '[') depth++
      else if (x === '}' || x === ']') {
        depth--
        if (!depth) break
      }
    }
    if (end >= raw.length) break
    try {
      out.push(JSON.parse(raw.slice(i, end + 1)))
    } catch {
      break
    }
    i = end + 1
  }
  return out
}
