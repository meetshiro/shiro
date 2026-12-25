// Claude on Shiro Cloud goes through Anthropic's Messages format (/v1/ai/anthropic/v1/messages);
// the other hosted models through OpenAI's (/v1/ai/chat/completions). Specs script their model in
// OpenAI's format: these turn a Claude call into that shape, and the scripted answer back into
// Anthropic's event stream.

export const CHAT_PATH = '/v1/ai/chat/completions'
export const CLAUDE_PATH = '/v1/ai/anthropic/v1/messages'

/** A hosted chat call, in either format. */
export const isChat = (path: string) => path === CHAT_PATH || path === CLAUDE_PATH

type Block = {
  type: string
  text?: string
  content?: unknown
  tool_use_id?: string
  id?: string
  name?: string
  input?: unknown
}
type ClaudeBody = {
  model?: string
  system?: unknown
  tools?: { name: string }[]
  messages: { role: string; content: string | Block[] }[]
}

/**
 * A Messages API call as an OpenAI chat call: the system prompt first, tools by function name, a
 * tool's result as a `tool` message.
 */
export function openAiBody(b: ClaudeBody) {
  const messages: { role: string; content: unknown; tool_calls?: unknown[] }[] = []
  if (b.system !== undefined) messages.push({ role: 'system', content: b.system })
  for (const m of b.messages) {
    if (typeof m.content === 'string') {
      messages.push({ role: m.role, content: m.content })
      continue
    }
    const results = m.content.filter((c) => c.type === 'tool_result')
    for (const r of results) messages.push({ role: 'tool', content: r.content })
    const rest = m.content.filter((c) => c.type !== 'tool_result')
    const calls = rest.filter((c) => c.type === 'tool_use')
    const text = rest.filter((c) => c.type === 'text')
    if (text.length || calls.length)
      messages.push({
        role: m.role,
        content: text.length === 1 ? text[0]!.text : text,
        ...(calls.length
          ? {
              tool_calls: calls.map((c) => ({
                id: c.id,
                type: 'function',
                function: { name: c.name, arguments: JSON.stringify(c.input) },
              })),
            }
          : {}),
      })
  }
  return {
    model: b.model,
    ...(b.tools
      ? { tools: b.tools.map((t) => ({ type: 'function', function: { name: t.name } })) }
      : {}),
    messages,
  }
}

/** An OpenAI chat stream (as the specs script it) as Anthropic's Messages event stream. */
export function claudeSse(openAi: string): string {
  let text = ''
  const calls: { id: string; name: string; args: string }[] = []
  let usage = { prompt_tokens: 10, completion_tokens: 1 }
  for (const line of openAi.split('\n')) {
    const data = /^data:\s*(.+)$/.exec(line.trim())?.[1]
    if (!data || data === '[DONE]') continue
    const chunk = JSON.parse(data) as {
      usage?: typeof usage
      choices?: {
        delta?: {
          content?: string
          tool_calls?: {
            index: number
            id?: string
            function?: { name?: string; arguments?: string }
          }[]
        }
      }[]
    }
    if (chunk.usage) usage = chunk.usage
    for (const c of chunk.choices ?? []) {
      if (typeof c.delta?.content === 'string') text += c.delta.content
      for (const t of c.delta?.tool_calls ?? []) {
        const call = (calls[t.index] ??= { id: t.id ?? `toolu_${t.index}`, name: '', args: '' })
        if (t.function?.name) call.name = t.function.name
        if (t.function?.arguments) call.args += t.function.arguments
      }
    }
  }
  const events: object[] = [
    {
      type: 'message_start',
      message: {
        id: 'msg_test',
        type: 'message',
        role: 'assistant',
        model: 'claude',
        content: [],
        stop_reason: null,
        usage: { input_tokens: usage.prompt_tokens, output_tokens: 1 },
      },
    },
  ]
  let index = 0
  if (text) {
    events.push(
      { type: 'content_block_start', index, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index, delta: { type: 'text_delta', text } },
      { type: 'content_block_stop', index },
    )
    index++
  }
  for (const c of calls) {
    events.push(
      {
        type: 'content_block_start',
        index,
        content_block: { type: 'tool_use', id: c.id, name: c.name, input: {} },
      },
      {
        type: 'content_block_delta',
        index,
        delta: { type: 'input_json_delta', partial_json: c.args },
      },
      { type: 'content_block_stop', index },
    )
    index++
  }
  events.push(
    {
      type: 'message_delta',
      delta: { stop_reason: calls.length ? 'tool_use' : 'end_turn', stop_sequence: null },
      usage: { output_tokens: usage.completion_tokens },
    },
    { type: 'message_stop' },
  )
  return events
    .map((e) => `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`)
    .join('')
}
