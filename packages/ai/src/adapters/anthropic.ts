import type Anthropic from '@anthropic-ai/sdk'
import type {
  ContentBlockParam,
  MessageParam,
  TextBlockParam,
  Tool,
  ToolUnion,
} from '@anthropic-ai/sdk/resources/messages/messages'
import { AiError, servedOf, type Adapter, type ChatRequest, type StreamEvent } from '../types'
import { answerHeader, mapError } from './openai'

export interface AnthropicOptions {
  /** The writer's own Anthropic key. */
  apiKey?: string
  /** A Bearer token instead of a key: Shiro Cloud's session, whose proxy holds Shiro's key. */
  authToken?: string
  baseURL?: string
  /** Extra headers on every call (Shiro Cloud's task and credits consent). */
  headers?: Record<string, string>
  fetch?: typeof fetch
  /** Adds Claude's own web search to the tools (decision: provider search on Claude keys). */
  webSearch?: boolean
  /** Shiro Cloud: the caller's budget goes in `x-shiro-answer` (`answerHeader`), never the body. */
  answerHeader?: boolean
}

/**
 * A schema as Claude's structured output takes it: the API answers 400 to what it cannot hold
 * (`maxItems`, `minItems` above 1, string lengths, number bounds, objects without
 * `additionalProperties: false`). The SDK's own transform drops them, writing each into the
 * description so the model still reads it; the caller's check still holds the reply to them.
 */
async function claudeSchema(schema: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { transformJSONSchema } = await import('@anthropic-ai/sdk/lib/transform-json-schema')
  try {
    return transformJSONSchema(schema) as Record<string, unknown>
  } catch {
    // A schema the transform cannot read (no type at its root): as written, as before.
    return schema
  }
}

/**
 * The most a Claude model writes in one reply (Anthropic's models overview, 2026-12-05): 128K from
 * Claude 4.6 on, 64K for Opus 4.5, Sonnet 4 and 4.5 and Haiku 4.5, 32K for Opus 4 and 4.1, which
 * is also the guess for a name not read here: every Claude model still served takes it.
 */
export function claudeMaxOutput(model: string): number {
  const m = /claude-(fable|mythos|opus|sonnet|haiku)-(\d+)(?:-(\d)(?!\d))?/.exec(model)
  if (!m) return 32_000
  const major = Number(m[2])
  const minor = m[3] ? Number(m[3]) : 0
  if (major >= 5 || (major === 4 && minor >= 6)) return 128_000
  if (major === 4 && (minor === 5 || m[1] === 'sonnet')) return 64_000
  return 32_000
}

/** The Anthropic Messages API, for prompt caching, effort and structured output on Claude. */
export class AnthropicAdapter implements Adapter {
  private client: Promise<Anthropic> | null = null
  constructor(private opts: AnthropicOptions) {}

  /** The SDK loads with the first request: an app that only shows a book never fetches it. */
  private sdk(): Promise<Anthropic> {
    const { opts } = this
    return (this.client ??= import('@anthropic-ai/sdk').then(
      ({ default: Anthropic }) =>
        new Anthropic({
          ...(opts.authToken !== undefined
            ? { apiKey: null, authToken: opts.authToken }
            : { apiKey: opts.apiKey ?? '' }),
          ...(opts.headers ? { defaultHeaders: opts.headers } : {}),
          dangerouslyAllowBrowser: true,
          maxRetries: 1,
          ...(opts.baseURL ? { baseURL: opts.baseURL } : {}),
          ...(opts.fetch ? { fetch: opts.fetch } : {}),
        }),
    ))
  }

  async *stream(req: ChatRequest, signal?: AbortSignal): AsyncIterable<StreamEvent> {
    // Every breakpoint has the same lifetime: the API wants a longer one before a shorter one.
    const mark: CacheMark =
      req.cacheTtl === '1h' ? { type: 'ephemeral', ttl: '1h' } : { type: 'ephemeral' }
    const own = req.tools ?? []
    // Stable layers first; a cache breakpoint goes on the last stable one, and on each stable one
    // marked as ending a prefix of its own (a draft's book before its scene), as many as the API's
    // four allow beside the tools', the files' and the loop's. The latest are kept.
    const lastStable = req.system.map((b) => !!b.stable).lastIndexOf(true)
    // A call with tools takes two (its last tool, and the loop's tail): room is counted as if so.
    const files = req.messages.some((m) =>
      m.content.some(
        (p) => p.type === 'image' || p.type === 'file' || (p.type === 'text' && p.breakpoint),
      ),
    )
    const room = Math.max(1, 4 - (own.length ? 2 : 0) - (files ? 1 : 0))
    const marked = req.system
      .map((b, i) => (b.stable && (b.breakpoint || i === lastStable) ? i : -1))
      .filter((i) => i >= 0)
      .slice(-room)
    const system: TextBlockParam[] = req.system.map((b, i) => ({
      type: 'text',
      text: b.text,
      ...(marked.includes(i) ? { cache_control: mark } : {}),
    }))
    const tools: ToolUnion[] = own.map((t, i): Tool => ({
      name: t.name,
      description: t.description,
      input_schema: t.parameters as Tool['input_schema'],
      // The input comes as the model writes it. Held until each parameter is whole (the default),
      // an edit's text arrives in one piece and the editor cannot show it being written. The
      // input is then not checked by the API: a cut or broken one fails JSON.parse below and
      // the tool's own schema refuses it.
      eager_input_streaming: true,
      // The tools are the largest part of an agent call (some 18,000 tokens) and the same for
      // every book: a breakpoint of their own keeps them cached when the project card below them
      // changes, as it does whenever the writer types (its word count).
      ...(i === own.length - 1 ? { cache_control: mark } : {}),
    }))
    if (this.opts.webSearch) tools.push(webSearchTool(req.model))
    const answer = this.opts.answerHeader ? answerHeader(req) : undefined
    let stream
    let served: ReturnType<typeof servedOf>
    try {
      const sent = await (
        await this.sdk()
      ).messages
        .create(
          {
            model: req.model,
            system,
            messages: withTailCache(
              withFileCache(req.messages.map(toAnthropic), req.messages, mark),
              own.length > 0,
              mark,
            ),
            // Always the model's whole output, whatever the call asked: Claude thinks inside
            // `max_tokens` (on by default from Claude 5), so a budget sized for the reply was
            // spent thinking and the reply came back cut or empty (With AI's covers,
            // 2026-12-05). The length a call wants is asked for in its prompt; only what is
            // written is paid for, and Shiro Cloud still caps a call to what the writer has left.
            max_tokens: claudeMaxOutput(req.model),
            stream: true,
            ...(tools.length ? { tools } : {}),
            // No temperature: current Claude models answer 400 to sampling parameters, and the
            // 2026-10-21 API version refuses them on every model. Effort is the control instead.
            ...(req.effort || req.schema
              ? {
                  output_config: {
                    ...(req.effort ? { effort: req.effort } : {}),
                    ...(req.schema
                      ? {
                          format: {
                            type: 'json_schema' as const,
                            schema: await claudeSchema(req.schema.schema),
                          },
                        }
                      : {}),
                  },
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
    const blocks = new Map<number, { id: string; name: string; json: string }>()
    let input = 0
    let cached = 0
    let written = 0
    let long = 0
    let searches = 0
    let stop: 'end' | 'tool_use' | 'length' = 'end'
    // Whether anything of the reply reached the caller, and whether Claude declined to go on.
    let said = false
    let declined = false
    try {
      for await (const ev of stream) {
        if (ev.type === 'message_start') {
          input = ev.message.usage.input_tokens
          cached = ev.message.usage.cache_read_input_tokens ?? 0
          // A request that fills the cache counts those tokens apart: without them, the first turn
          // of a conversation reads as a few hundred tokens while it sent the whole context.
          written = ev.message.usage.cache_creation_input_tokens ?? 0
          long = ev.message.usage.cache_creation?.ephemeral_1h_input_tokens ?? 0
          // The prompt's count is known now, the reply's only at the end: said at once, so a
          // stream that is cut or stopped still has what it sent (the reply is counted from its
          // text then, `recordRequests`).
          yield {
            type: 'usage',
            usage: {
              inputTokens: input + cached + written,
              outputTokens: ev.message.usage.output_tokens ?? 0,
              cachedTokens: cached,
              ...(written ? { cacheWriteTokens: written } : {}),
              ...(long ? { cacheWriteLongTokens: long } : {}),
            },
          }
        } else if (ev.type === 'content_block_start' && ev.content_block.type === 'tool_use') {
          blocks.set(ev.index, { id: ev.content_block.id, name: ev.content_block.name, json: '' })
        } else if (ev.type === 'content_block_delta') {
          if (ev.delta.type === 'text_delta') {
            said = true
            yield { type: 'text', text: ev.delta.text }
          } else if (ev.delta.type === 'input_json_delta') {
            const b = blocks.get(ev.index)
            if (b) {
              said = true
              b.json += ev.delta.partial_json
              yield { type: 'tool_input', index: ev.index, name: b.name, json: b.json }
            }
          }
        } else if (ev.type === 'content_block_stop') {
          const b = blocks.get(ev.index)
          if (b) {
            let parsed: unknown = {}
            try {
              parsed = b.json ? JSON.parse(b.json) : {}
            } catch {
              parsed = { _raw: b.json }
            }
            yield {
              type: 'tool_call',
              call: { type: 'tool_call', id: b.id, name: b.name, input: parsed },
            }
          }
        } else if (ev.type === 'message_delta') {
          if (ev.delta.stop_reason === 'max_tokens') stop = 'length'
          else if (ev.delta.stop_reason === 'tool_use') stop = 'tool_use'
          // Claude's own web search is billed per search, beside the tokens.
          const searched = ev.usage.server_tool_use?.web_search_requests
          if (typeof searched === 'number' && searched > 0) searches = searched
          // Claude's safety checks decline with a 200 and this stop reason, often before a word:
          // said as an error, never taken for an empty reply. Before anything was written, a
          // chain's next model can still answer, so nothing of the reply is yielded first.
          if ((ev.delta.stop_reason as string | null) === 'refusal') {
            declined = true
            if (!said) throw new AiError(DECLINED, 'other')
          }
          yield {
            type: 'usage',
            usage: {
              inputTokens: input + cached + written,
              outputTokens: ev.usage.output_tokens,
              cachedTokens: cached,
              ...(written ? { cacheWriteTokens: written } : {}),
              ...(long ? { cacheWriteLongTokens: long } : {}),
              ...(searches ? { webSearches: searches } : {}),
            },
          }
        }
      }
    } catch (e) {
      throw mapError(e)
    }
    if (declined) throw new AiError(DECLINED, 'other')
    yield { type: 'stop', reason: stop }
  }
}

/**
 * Claude's own web search, in the version the model takes. The current one filters results in
 * code before Claude reads them, which Claude 4.6 and later can do; an older model the writer
 * added by id (Haiku 4.5, say) answers 400 to it, and gets the basic tool. Anthropic bills each
 * search apart from the tokens (`WEB_SEARCH_USD`), so a turn makes five at most.
 */
export function webSearchTool(model: string): ToolUnion {
  const m = /^claude-[a-z]+-(\d+)(?:-(\d{1,2}))?(?:-|$)/i.exec(model)
  const major = Number(m?.[1] ?? 0)
  const filters = major > 4 || (major === 4 && Number(m?.[2] ?? 0) >= 6)
  return {
    type: filters ? 'web_search_20260318' : 'web_search_20250305',
    name: 'web_search',
    max_uses: 5,
  }
}

/** What the writer reads when Claude's safety checks stop a reply (`stop_reason: refusal`). */
const DECLINED =
  'Claude declined to answer this request (a safety refusal). Rephrase it, or try another model.'

type CacheMark = { type: 'ephemeral'; ttl?: '1h' }

function toAnthropic(m: ChatRequest['messages'][number]): MessageParam {
  return {
    role: m.role,
    content: m.content.map((p): ContentBlockParam => {
      switch (p.type) {
        case 'text':
          return { type: 'text', text: p.text }
        case 'tool_call':
          return { type: 'tool_use', id: p.id, name: p.name, input: p.input ?? {} }
        case 'tool_result':
          return {
            type: 'tool_result',
            tool_use_id: p.id,
            content: p.content,
            is_error: !!p.isError,
          }
        case 'image':
          return {
            type: 'image',
            source: {
              type: 'base64',
              media_type: p.mime as 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp',
              data: p.data,
            },
          }
        case 'file':
          return {
            type: 'document',
            source: { type: 'base64', media_type: 'application/pdf', data: p.data },
            title: p.name,
          }
      }
    }),
  }
}

/**
 * Files are the heaviest part of a conversation and do not change: a cache breakpoint on the last
 * one lets the next steps and turns read them from the cache. A part marked as ending a prefix
 * calls share (With AI's material, its notes and files read as text) takes it instead, so the
 * text after the files is read from the cache too.
 */
function withFileCache(
  messages: MessageParam[],
  from: ChatRequest['messages'],
  mark: CacheMark,
): MessageParam[] {
  for (let i = from.length - 1; i >= 0; i--) {
    const j = from[i]!.content.map((p) => 'breakpoint' in p && !!p.breakpoint).lastIndexOf(true)
    const b = j >= 0 ? messages[i]!.content[j] : undefined
    if (b && typeof b !== 'string' && b.type !== 'tool_use' && b.type !== 'tool_result') {
      ;(b as { cache_control?: CacheMark }).cache_control = mark
      return messages
    }
  }
  for (let i = messages.length - 1; i >= 0; i--) {
    const content = messages[i]!.content
    if (typeof content === 'string') continue
    for (let j = content.length - 1; j >= 0; j--) {
      const b = content[j]!
      if (b.type === 'image' || b.type === 'document') {
        b.cache_control = mark
        return messages
      }
    }
  }
  return messages
}

/**
 * A call with tools is a step of a loop: the next step sends the same messages with the answer and
 * the tool results after them. A breakpoint on the last block lets that step read all of it from
 * the cache instead of paying for the whole conversation again at each step. A call without tools
 * is answered once, so a breakpoint there would only pay the cache write.
 *
 * Breakpoints in all: the last tool, the last stable system layer, the last file and this one,
 * within the API's four.
 */
function withTailCache(messages: MessageParam[], loop: boolean, mark: CacheMark): MessageParam[] {
  if (!loop) return messages
  const content = messages[messages.length - 1]?.content
  if (!content || typeof content === 'string') return messages
  for (let j = content.length - 1; j >= 0; j--) {
    const b = content[j]!
    // An empty text block cannot hold a breakpoint.
    if (b.type === 'text' && !b.text) continue
    if (
      b.type === 'text' ||
      b.type === 'tool_result' ||
      b.type === 'image' ||
      b.type === 'document'
    ) {
      b.cache_control = mark
      return messages
    }
  }
  return messages
}
