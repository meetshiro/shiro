import type OpenAI from 'openai'
import type {
  ChatCompletionContentPart,
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from 'openai/resources/chat/completions'
import {
  AiError,
  paymentError,
  servedOf,
  type Adapter,
  type ChatRequest,
  type StreamEvent,
} from '../types'

export interface OpenAiOptions {
  /** The app owns retries and knows which template options its server accepts. */
  bundled?: 'fast' | 'standard'
  baseURL: string
  apiKey?: string
  /** Extra headers, e.g. OpenRouter's app name. */
  headers?: Record<string, string>
  fetch?: typeof fetch
  /** Sends `reasoning_effort`, where the route takes it (the caller sends none to a model that does not). */
  effort?: boolean
  /**
   * Sends no budget at all: the model writes up to its own limit. Hosted models think inside
   * `max_tokens`, so a budget sized for the reply was spent thinking and cut the reply short or
   * empty, and the retry that followed failed the same way (With AI's covers, 2026-12-05). The
   * length a call wants is asked for in its prompt. A server on the writer's computer keeps the
   * budget it is given: a small model there that loops would otherwise write for minutes.
   */
  fullOutput?: boolean
  /**
   * The budget is sent as `max_completion_tokens`: OpenAI's own API answers 400 to `max_tokens`
   * on every GPT-6 model ("Use 'max_completion_tokens' instead", checked live on 2026-11-30).
   * Other compatible servers know `max_tokens` only.
   */
  completionBudget?: boolean
  /** Shiro Cloud: the caller's budget goes in `x-shiro-answer` (`answerHeader`), never the body. */
  answerHeader?: boolean
}

/**
 * The length of answer a call asks Shiro Cloud for, in tokens (1 to 6 digits, as the server reads
 * it): it refuses a call with `short` when what is left cannot pay for that answer, rather than
 * letting it through and cutting it. Sent only with the caller's own budget; without one the server
 * keeps its own guess. The body stays as it is (`fullOutput`, `claudeMaxOutput`): a hosted model
 * thinks inside its budget, which a reply-sized one would cut.
 */
export function answerHeader(req: ChatRequest): Record<string, string> | undefined {
  if (!req.maxTokens || !(req.maxTokens > 0)) return undefined
  return { 'x-shiro-answer': String(Math.min(999_999, Math.max(1, Math.round(req.maxTokens)))) }
}

/**
 * Whether a model is sent a temperature. Claude answers 400 to one on Anthropic's own API, and
 * GPT from 5 on (and the o-series) on OpenAI's: "Only the default (1) value is supported"
 * (checked live on 2026-11-30, GPT-6 Luna and GPT-6.2 Sol). Routers drop it for both, so leaving
 * it out there changes nothing.
 */
export function takesTemperature(model: string): boolean {
  const bare = model.replace(/^.*\//, '')
  return !/^claude-/i.test(bare) && !/^(gpt-[5-9]|o\d)/i.test(bare)
}

/**
 * OpenAI-compatible Chat Completions, through the official SDK: OpenAI, OpenRouter, Mistral,
 * Gemini's compatible endpoint, llama.cpp, Ollama, LM Studio and vLLM.
 */
export class OpenAiAdapter implements Adapter {
  private client: Promise<OpenAI> | null = null
  constructor(private opts: OpenAiOptions) {}

  /** The SDK loads with the first request: an app that only shows a book never fetches it. */
  private sdk(): Promise<OpenAI> {
    const { opts } = this
    return (this.client ??= import('openai').then(
      ({ default: OpenAI }) =>
        new OpenAI({
          baseURL: opts.baseURL,
          // Local servers take any key; the SDK refuses an empty one.
          apiKey: opts.apiKey || 'none',
          defaultHeaders: opts.headers,
          dangerouslyAllowBrowser: true,
          maxRetries: opts.bundled ? 0 : 1,
          ...(opts.fetch ? { fetch: opts.fetch } : {}),
        }),
    ))
  }

  async *stream(req: ChatRequest, signal?: AbortSignal): AsyncIterable<StreamEvent> {
    const messages: ChatCompletionMessageParam[] = []
    const system = req.system.map((b) => b.text).join('\n\n')
    if (system) messages.push({ role: 'system', content: system })
    for (const m of req.messages) messages.push(...toOpenAi(m))
    const tools: ChatCompletionTool[] | undefined = req.tools?.map((t) => ({
      type: 'function',
      function: { name: t.name, description: t.description, parameters: t.parameters },
    }))
    const answer = this.opts.answerHeader ? answerHeader(req) : undefined
    let stream
    let served: ReturnType<typeof servedOf>
    try {
      const sent = await (
        await this.sdk()
      ).chat.completions
        .create(
          {
            model: req.model,
            messages,
            stream: true,
            stream_options: { include_usage: true },
            ...(this.opts.bundled ? { cache_prompt: true } : {}),
            ...(this.opts.bundled === 'fast'
              ? { chat_template_kwargs: { enable_thinking: false }, reasoning_budget_tokens: 0 }
              : {}),
            ...(tools?.length ? { tools } : {}),
            ...(req.schema
              ? {
                  response_format: {
                    type: 'json_schema',
                    json_schema: { name: req.schema.name, schema: req.schema.schema, strict: true },
                  },
                }
              : {}),
            ...(req.temperature !== undefined && takesTemperature(req.model)
              ? { temperature: req.temperature }
              : {}),
            ...(req.maxTokens && !this.opts.fullOutput
              ? {
                  [this.opts.completionBudget ? 'max_completion_tokens' : 'max_tokens']:
                    req.maxTokens,
                }
              : {}),
            ...(this.opts.effort && req.effort
              ? {
                  reasoning_effort:
                    req.effort === 'max' || req.effort === 'xhigh' ? 'high' : req.effort,
                }
              : {}),
          },
          {
            signal,
            ...(answer ? { headers: answer } : {}),
          },
        )
        .withResponse()
      stream = sent.data
      served = servedOf(sent.response?.headers)
    } catch (e) {
      throw mapError(e)
    }
    if (served) yield served
    const calls = new Map<number, { id: string; name: string; args: string }>()
    let stop: 'end' | 'tool_use' | 'length' = 'end'
    // Every finished reply ends with a reason. A stream that closes without one was cut: the
    // local server unloaded the model, or a proxy restarted.
    let finished = false
    let started = false
    try {
      for await (const chunk of stream) {
        if (chunk.usage)
          yield {
            type: 'usage',
            usage: {
              inputTokens: chunk.usage.prompt_tokens,
              outputTokens: writtenTokens(chunk.usage),
              cachedTokens: chunk.usage.prompt_tokens_details?.cached_tokens ?? undefined,
            },
          }
        const choice = chunk.choices[0]
        if (!choice) continue
        started = true
        const d = choice.delta
        if (d?.content) yield { type: 'text', text: d.content }
        for (const tc of d?.tool_calls ?? []) {
          const c = calls.get(tc.index) ?? { id: '', name: '', args: '' }
          if (tc.id) c.id = tc.id
          if (tc.function?.name) c.name += tc.function.name
          if (tc.function?.arguments) c.args += tc.function.arguments
          calls.set(tc.index, c)
          if (tc.function?.arguments && c.name)
            yield { type: 'tool_input', index: tc.index, name: c.name, json: c.args }
        }
        if (choice.finish_reason) finished = true
        if (choice.finish_reason === 'length') stop = 'length'
        else if (choice.finish_reason === 'tool_calls') stop = 'tool_use'
      }
    } catch (e) {
      throw mapError(e)
    }
    // A stream the writer stopped also ends early, and that is not a failure.
    if ((started || this.opts.bundled) && !finished && !signal?.aborted)
      throw new AiError('The answer stopped before its end', 'network')
    for (const [i, c] of [...calls].sort((a, b) => a[0] - b[0])) {
      yield {
        type: 'tool_call',
        call: {
          type: 'tool_call',
          id: c.id || `call_${i}`,
          name: c.name,
          input: parseArgs(c.args),
        },
      }
    }
    if (calls.size && stop === 'end') stop = 'tool_use'
    yield { type: 'stop', reason: stop }
  }
}

/**
 * What a reply cost in output tokens, thinking included. OpenAI and OpenRouter count a model's
 * thinking inside `completion_tokens`. Gemini's compatible endpoint does not: it reports the
 * visible reply there and the thinking only in `total_tokens` (checked live on 2026-11-30: 36 in,
 * 12 out, 415 in all), and bills the thinking as output. The difference is the thinking.
 */
export function writtenTokens(u: {
  prompt_tokens?: number
  completion_tokens?: number
  total_tokens?: number
}): number {
  const said = u.completion_tokens ?? 0
  const all = (u.total_tokens ?? 0) - (u.prompt_tokens ?? 0)
  return Math.max(said, all)
}

function parseArgs(s: string): unknown {
  try {
    return s ? JSON.parse(s) : {}
  } catch {
    return { _raw: s }
  }
}

function toOpenAi(m: ChatRequest['messages'][number]): ChatCompletionMessageParam[] {
  if (m.role === 'assistant') {
    const text = m.content.flatMap((p) => (p.type === 'text' ? [p.text] : [])).join('')
    const calls = m.content.flatMap((p) => (p.type === 'tool_call' ? [p] : []))
    return [
      {
        role: 'assistant',
        content: text || null,
        ...(calls.length
          ? {
              tool_calls: calls.map((c) => ({
                id: c.id,
                type: 'function' as const,
                function: { name: c.name, arguments: JSON.stringify(c.input ?? {}) },
              })),
            }
          : {}),
      },
    ]
  }
  const out: ChatCompletionMessageParam[] = []
  for (const p of m.content)
    if (p.type === 'tool_result') out.push({ role: 'tool', tool_call_id: p.id, content: p.content })
  // Images and PDFs make the message a list of parts, in the standard shapes OpenAI defined and
  // OpenRouter, Gemini, Mistral and local servers follow: an image URL and a file, as data URLs.
  if (m.content.some((p) => p.type === 'image' || p.type === 'file')) {
    const parts: ChatCompletionContentPart[] = m.content.flatMap(
      (p): ChatCompletionContentPart[] =>
        p.type === 'text'
          ? [{ type: 'text', text: p.text }]
          : p.type === 'image'
            ? [{ type: 'image_url', image_url: { url: `data:${p.mime};base64,${p.data}` } }]
            : p.type === 'file'
              ? [
                  {
                    type: 'file',
                    file: { filename: p.name, file_data: `data:${p.mime};base64,${p.data}` },
                  },
                ]
              : [],
    )
    out.push({ role: 'user', content: parts })
    return out
  }
  const text = m.content.flatMap((p) => (p.type === 'text' ? [p.text] : [])).join('\n\n')
  if (text) out.push({ role: 'user', content: text })
  return out
}

export function mapError(e: unknown): AiError {
  if (e instanceof AiError) return e
  // A request the writer stopped: the browser's AbortError, or the provider SDK's own.
  if (e instanceof Error && (e.name === 'AbortError' || e.name === 'APIUserAbortError'))
    return new AiError('Stopped', 'other')
  const status = (e as { status?: number }).status
  const msg = e instanceof Error ? e.message : String(e)
  if (status === 401 || status === 403) return new AiError(msg, 'auth')
  if (status === 429) return new AiError(msg, 'rate')
  if (status === 402) {
    // The OpenAI SDK lifts the body's code and type; the Anthropic SDK keeps the body as `error`.
    // Shiro Cloud's `reason` is no field either SDK knows: it stays in the body they keep, the
    // error object itself for OpenAI's, the whole answer for Anthropic's.
    const lifted = e as { code?: unknown; type?: unknown; error?: { reason?: unknown } }
    const kept = (e as { error?: { error?: { code?: unknown; type?: unknown; reason?: unknown } } })
      .error?.error
    return paymentError(msg, {
      code: lifted.code ?? kept?.code,
      type: lifted.type ?? kept?.type,
      reason: kept?.reason ?? lifted.error?.reason,
    })
  }
  if (status === 404) return new AiError(msg, 'model')
  if (status === undefined) return new AiError(msg, 'network')
  return new AiError(msg, 'other')
}
