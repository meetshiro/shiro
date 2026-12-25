import { AI_STOP_REASONS, type AiStopReason } from '@shiro/core'

/**
 * Shiro's one internal format for messages, tool calls, streaming events and usage. Each adapter
 * maps it to one wire protocol (Anthropic Messages, or OpenAI-compatible Chat Completions).
 */

export interface TextPart {
  type: 'text'
  text: string
  /**
   * The last part of a prefix that calls share (the material With AI sends to every step): a
   * provider that caches marks it, so the next call reads all before it from the cache. Others
   * ignore it.
   */
  breakpoint?: boolean
}

export interface ToolCallPart {
  type: 'tool_call'
  id: string
  name: string
  input: unknown
}

export interface ToolResultPart {
  type: 'tool_result'
  id: string
  /** What the tool returned, as text the model reads. */
  content: string
  isError?: boolean
}

/** An image the writer attached, for models that read images (`Profile.files`). */
export interface ImagePart {
  type: 'image'
  /** image/png, image/jpeg, image/gif or image/webp. */
  mime: string
  /** Base64, without a `data:` prefix. */
  data: string
  /**
   * The last part of a prefix that calls share (the material With AI sends to every step): a
   * provider that caches marks it, so the next call reads all before it from the cache. Others
   * ignore it.
   */
  breakpoint?: boolean
}

/** A PDF the writer attached, for models that read PDFs themselves (`Profile.files`). */
export interface FilePart {
  type: 'file'
  mime: 'application/pdf'
  name: string
  /** Base64, without a `data:` prefix. */
  data: string
  /**
   * The last part of a prefix that calls share (the material With AI sends to every step): a
   * provider that caches marks it, so the next call reads all before it from the cache. Others
   * ignore it.
   */
  breakpoint?: boolean
}

export type Part = TextPart | ToolCallPart | ToolResultPart | ImagePart | FilePart

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: Part[]
}

export interface ToolSpec {
  name: string
  description: string
  /** JSON Schema of the input. */
  parameters: Record<string, unknown>
}

export interface ChatRequest {
  model: string
  /** Layers in order; adapters that support prompt caching mark the stable ones. */
  system: SystemBlock[]
  messages: ChatMessage[]
  tools?: ToolSpec[]
  /** Forces the reply's shape (Guided harness). */
  schema?: { name: string; schema: Record<string, unknown> }
  temperature?: number
  /**
   * The budget for a model on the writer's computer. A hosted model is never held to it: it writes
   * up to its own limit, its thinking included (`claudeMaxOutput`, `OpenAiOptions.fullOutput`).
   */
  maxTokens?: number
  /** Reasoning effort, on models that support it. */
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max'
  /**
   * How long the provider keeps the cached prompt. `1h` for a conversation, where the writer may
   * answer after more than five minutes; the default `5m` for calls that follow one another.
   */
  cacheTtl?: '5m' | '1h'
}

export interface SystemBlock {
  text: string
  /** Changes rarely, so a provider can cache it. */
  stable?: boolean
  /**
   * A stable layer that ends a prefix worth caching on its own: the layers after it change more
   * often (a draft's book, then its scene). A provider that caches marks it as well as the last
   * stable layer; others ignore it.
   */
  breakpoint?: boolean
  /** What the layer is, for the context inspector; never sent. */
  label?: SystemLabel
}

export type SystemLabel = 'instructions' | 'project' | 'skills' | 'memory' | 'untrusted' | 'schema'

export interface Usage {
  inputTokens: number
  outputTokens: number
  /** Read from the provider's prompt cache (part of inputTokens). */
  cachedTokens?: number
  /** Written to the provider's prompt cache by this request (part of inputTokens). */
  cacheWriteTokens?: number
  /** The part of cacheWriteTokens kept for an hour, billed higher than a 5-minute write. */
  cacheWriteLongTokens?: number
  /** Searches Claude's own web search made on the writer's key, billed apart from the tokens. */
  webSearches?: number
}

export type StopReason = 'end' | 'tool_use' | 'length' | 'error'

export type StreamEvent =
  | { type: 'text'; text: string }
  | { type: 'tool_call'; call: ToolCallPart }
  /** A tool call's input as it streams: its name and the JSON so far, not yet whole. */
  | { type: 'tool_input'; index: number; name: string; json: string }
  | { type: 'usage'; usage: Usage }
  /**
   * What Shiro Cloud says it ran (`x-shiro-model`, `x-shiro-route`), before the reply: the model
   * is not always the one asked for (a server that does not run the app's pick), and the call is
   * labelled and priced as what ran.
   */
  | { type: 'served'; model?: string; route?: ServedRoute }
  | { type: 'stop'; reason: StopReason }

/**
 * How Shiro Cloud paid for a call: the allowance or prepaid credits. `fallback`, the lighter model
 * past the allowance, is retired and only an older server says it.
 */
export type ServedRoute = 'allowance' | 'fallback' | 'credits'

/** Reads what Shiro Cloud ran from a response's headers; null from any other provider. */
export function servedOf(
  headers: { get(name: string): string | null } | null | undefined,
): { type: 'served'; model?: string; route?: ServedRoute } | null {
  const model = headers?.get('x-shiro-model') || undefined
  const said = headers?.get('x-shiro-route')
  const route = said === 'allowance' || said === 'fallback' || said === 'credits' ? said : undefined
  if (!model && !route) return null
  return { type: 'served', ...(model ? { model } : {}), ...(route ? { route } : {}) }
}

export interface Adapter {
  stream(req: ChatRequest, signal?: AbortSignal): AsyncIterable<StreamEvent>
}

/** The whole reply, for callers that do not stream. */
export interface Completion {
  text: string
  calls: ToolCallPart[]
  usage: Usage
  stop: StopReason
}

export async function complete(
  adapter: Adapter,
  req: ChatRequest,
  signal?: AbortSignal,
  onText?: (delta: string) => void,
  onToolInput?: (name: string, json: string) => void,
): Promise<Completion> {
  let text = ''
  const calls: ToolCallPart[] = []
  let usage: Usage = { inputTokens: 0, outputTokens: 0 }
  let stop: StopReason = 'end'
  for await (const e of adapter.stream(req, signal)) {
    if (e.type === 'text') {
      text += e.text
      onText?.(e.text)
    } else if (e.type === 'tool_call') calls.push(e.call)
    else if (e.type === 'tool_input') onToolInput?.(e.name, e.json)
    else if (e.type === 'usage') usage = e.usage
    else if (e.type === 'stop') stop = e.reason
  }
  return { text, calls, usage, stop }
}

export class AiError extends Error {
  constructor(
    message: string,
    /** `plan`, `credits` and `paused` come from Shiro Cloud past the allowance (see AiStop). */
    readonly kind:
      'auth' | 'network' | 'model' | 'rate' | 'plan' | 'credits' | 'paused' | 'other' = 'other',
    /** Which "no" a Shiro Cloud stop is, when the server says (`AiStopReason` in @shiro/core). */
    readonly reason?: AiStopReason,
  ) {
    super(message)
  }
}

/** Shiro Cloud stopped the call past the allowance (a 402): the writer is asked, nothing failed. */
export type CloudStopKind = 'plan' | 'credits' | 'paused'
const CLOUD_STOPS: readonly CloudStopKind[] = ['plan', 'credits', 'paused']

/**
 * What a 402 means. Shiro Cloud's says so in its body (`type: 'billing'` and one of its codes),
 * and is a stop the writer is asked about. Any other 402 is a provider saying the writer's own
 * key is out of funds (OpenRouter, Replicate): an error on that key, never Shiro's credit card.
 */
export function paymentError(
  message: string,
  body: { code?: unknown; type?: unknown; reason?: unknown } | null | undefined,
): AiError {
  const code = CLOUD_STOPS.find((k) => k === body?.code)
  if (code)
    return new AiError(
      message,
      code,
      AI_STOP_REASONS.find((r) => r === body?.reason),
    )
  if (body?.type === 'billing') return new AiError(message, 'credits')
  return new AiError(/^402\b/.test(message) ? message : `402 ${message}`, 'other')
}

export const isCloudStop = (e: unknown): e is AiError & { kind: CloudStopKind } =>
  e instanceof AiError && (e.kind === 'plan' || e.kind === 'credits' || e.kind === 'paused')
