import { tokens } from './agent/text'
import type { ProviderId } from './providers'
import { isCloudStop } from './types'
import type { Adapter, ChatRequest, ServedRoute, SystemLabel, Usage } from './types'

/**
 * The context inspector: a copy of every request as it left Shiro, where it went, what it used
 * and what it cost, so the writer can see exactly what a chat turn, a ghost text or an action
 * sent. Copies stay in memory for the session; nothing here is saved or sent.
 */

export interface Destination {
  provider: ProviderId
  /** The provider's name, or a custom endpoint's label. */
  name: string
  route: 'local' | 'key' | 'cloud'
  /** The host (and port) the request went to. */
  host: string
  /** On Shiro Cloud, the provider the proxy passes the request on to. */
  upstream?: ProviderId
}

export type Cost = { unit: 'usd' | 'credits'; value: number } | null

export interface SentRequest {
  id: string
  /** Requests of one chat turn or one action run share it. */
  run: string
  at: string
  model: { id: string; name: string }
  to: Destination
  /** The request as the adapter received it. */
  request: ChatRequest
  state: 'sending' | 'done' | 'failed' | 'stopped'
  usage?: Usage
  /** The text the model wrote back, as it came. */
  reply?: string
  /** Dollars on a key, credits on Shiro Cloud; null on this computer or with no known price. */
  cost: Cost
  /** The model first asked for, when Shiro Cloud ran another one (`model` is the one that ran). */
  asked?: { id: string; name: string }
  /** How Shiro Cloud paid for the call, as it said. */
  paid?: ServedRoute
  /** The reply's tokens were counted from its text: the stream ended before the provider's count. */
  estimated?: boolean
  ms?: number
  error?: string
}

export interface RecordInfo {
  run: string
  model: { id: string; name: string }
  to: Destination
  /** The cost of a call from its usage, on the model that ran when it is not the one asked for. */
  price?: (u: Usage, model: string) => Cost
  /** The name of a model Shiro Cloud ran in place of the one asked for. */
  nameOf?: (model: string) => string
  /** Where Shiro Cloud passes a model on to, when it ran another than the one asked for. */
  upstreamOf?: (model: string) => ProviderId | undefined
}

let seq = 0

/**
 * Wraps an adapter so each request is copied before it is sent and updated as it ends.
 * `onChange` gets the same record each time, first while sending, then done or failed.
 */
export function recordRequests(
  adapter: Adapter,
  info: RecordInfo,
  onChange: (r: SentRequest) => void,
): Adapter {
  return {
    async *stream(req, signal) {
      const started = Date.now()
      const r: SentRequest = {
        id: `req-${started.toString(36)}-${(seq++).toString(36)}`,
        run: info.run,
        at: new Date(started).toISOString(),
        model: info.model,
        to: info.to,
        request: copy(req),
        state: 'sending',
        cost: null,
      }
      onChange(r)
      try {
        for await (const e of adapter.stream(req, signal)) {
          if (e.type === 'text') r.reply = (r.reply ?? '') + e.text
          if (e.type === 'usage') {
            r.usage = { ...e.usage }
            r.cost = info.price?.(e.usage, r.model.id) ?? null
          }
          if (e.type === 'served') {
            if (e.route) r.paid = e.route
            if (e.model && e.model !== r.model.id) {
              r.asked ??= r.model
              r.model = { id: e.model, name: info.nameOf?.(e.model) ?? e.model }
              const upstream = info.upstreamOf?.(e.model)
              r.to = { ...r.to, ...(upstream ? { upstream } : {}) }
            }
          }
          yield e
        }
        // A stream the writer stopped ends quietly: the SDKs do not throw on an abort.
        r.state = signal?.aborted ? 'stopped' : 'done'
      } catch (e) {
        // Shiro Cloud's "no" past the allowance is not a failure: nothing ran, and the call is
        // handed to the next model of its chain or waits for the writer's answer.
        r.state = signal?.aborted || isCloudStop(e) ? 'stopped' : 'failed'
        r.error = e instanceof Error ? e.message : String(e)
        throw e
      } finally {
        // A caller that stops reading early (Stop) ends the stream here.
        if (r.state === 'sending') r.state = 'stopped'
        r.ms = Date.now() - started
        countCut(r, info)
        onChange(r)
      }
    },
  }
}

/**
 * A reply that did not reach its end (stopped, cut, failed halfway) has no final count from the
 * provider, which bills what it wrote all the same: the reply is counted from its text, and the
 * prompt from the request when the provider never said. Nothing is counted for a call that wrote
 * nothing: it was refused before it ran.
 */
function countCut(r: SentRequest, info: RecordInfo) {
  if (r.state === 'done' || !r.reply) return
  const wrote = tokens(r.reply)
  if (r.usage && r.usage.outputTokens >= wrote) return
  const sent = r.usage?.inputTokens || sectionsOf(r.request).reduce((n, s) => n + s.tokens, 0)
  r.usage = { ...r.usage, inputTokens: sent, outputTokens: wrote }
  r.estimated = true
  r.cost = info.price?.(r.usage, r.model.id) ?? null
}

function copy(req: ChatRequest): ChatRequest {
  return JSON.parse(JSON.stringify(req)) as ChatRequest
}

/** One part of a request as the inspector lists it, with an estimate of its tokens. */
export interface RequestSection {
  part: 'system' | 'user' | 'assistant' | 'tool_call' | 'tool_result' | 'tools'
  /** The layer for system parts; the tool's name for tool calls. */
  label?: SystemLabel | string
  text: string
  tokens: number
}

/** Splits a request into its system layers, its messages in order, and the tools offered. */
export function sectionsOf(req: ChatRequest): RequestSection[] {
  const out: RequestSection[] = []
  const add = (s: Omit<RequestSection, 'tokens'>) => out.push({ ...s, tokens: tokens(s.text) })
  for (const b of req.system)
    add({ part: 'system', ...(b.label ? { label: b.label } : {}), text: b.text })
  const names = new Map<string, string>()
  for (const m of req.messages)
    for (const p of m.content) {
      if (p.type === 'text') {
        if (p.text) add({ part: m.role, text: p.text })
      } else if (p.type === 'tool_call') {
        names.set(p.id, p.name)
        add({ part: 'tool_call', label: p.name, text: JSON.stringify(p.input, null, 2) })
      } else if (p.type === 'image' || p.type === 'file') {
        // Bytes are not shown; the estimate follows the providers' rough rates (an image about
        // 1,600 tokens, a PDF page about 2,000 for some 25 KB of file).
        const bytes = Math.round((p.data.length * 3) / 4)
        const kb = Math.max(1, Math.round(bytes / 1024))
        out.push({
          part: 'user',
          text: p.type === 'image' ? `[Image, ${p.mime}, ${kb} KB]` : `[PDF "${p.name}", ${kb} KB]`,
          tokens: p.type === 'image' ? 1600 : Math.max(2000, Math.round(bytes / 12.5)),
        })
      } else
        add({
          part: 'tool_result',
          ...(names.has(p.id) ? { label: names.get(p.id)! } : {}),
          text: p.content,
        })
    }
  if (req.tools?.length)
    out.push({
      part: 'tools',
      text: req.tools.map((t) => `${t.name}: ${t.description}`).join('\n'),
      tokens: tokens(JSON.stringify(req.tools)),
    })
  return out
}

/** The request as plain text, for copying. */
export function requestText(r: SentRequest): string {
  const head = [
    `Model: ${r.model.id} (${r.to.name}, ${r.to.host})`,
    ...(r.request.temperature !== undefined ? [`Temperature: ${r.request.temperature}`] : []),
    ...(r.request.maxTokens ? [`Max tokens: ${r.request.maxTokens}`] : []),
    ...(r.request.effort ? [`Effort: ${r.request.effort}`] : []),
    ...(r.request.schema ? [`Schema: ${r.request.schema.name}`] : []),
  ]
  const body = sectionsOf(r.request).map(
    (s) => `## ${s.part}${s.label ? ` (${s.label})` : ''}\n\n${s.text}`,
  )
  return [head.join('\n'), ...body].join('\n\n')
}
