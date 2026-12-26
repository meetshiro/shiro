import type { Hardware, Profile } from './catalogue'
import type { Adapter, ChatMessage, ChatRequest, Usage } from './types'

const GIB = 1024 ** 3
const WINDOWS = [4096, 8192, 16384, 32768, 65536, 98304, 131072, 262144]

/**
 * An initial ceiling for a GGUF on this machine, not a claim about its architecture.
 * Allow room for the OS, Shiro and scratch buffers, then estimate 128 KiB per KV
 * token. llama.cpp still fits GPU layers itself. Agent tool definitions alone can
 * exceed 16K, so don't shrink an agent to a window that can't even hold its tools.
 */
export function localWindow(profile: Profile, bytes: number, hw?: Hardware | null): number {
  if (!hw?.memory || !bytes) return profile.context
  const reserve = Math.max(2, hw.memory * 0.2)
  const room = hw.memory - reserve - bytes / GIB
  const estimate = Math.floor(room * 8192)
  const floor = profile.harness === 'agent' ? 32768 : 8192
  const fit = WINDOWS.findLast((n) => n <= estimate) ?? floor
  return Math.min(profile.context, Math.max(floor, fit))
}

const encoder = new TextEncoder()
// Count UTF-8 bytes so non-Latin scripts also influence the window.
const cost = (s: string) => Math.ceil(encoder.encode(s).length / 3)

export function localMessageSize(m: ChatMessage): number {
  let n = 12
  for (const p of m.content) {
    if (p.type === 'text') n += cost(p.text)
    else if (p.type === 'tool_result') n += cost(p.content) + 12
    else if (p.type === 'tool_call') n += cost(JSON.stringify(p))
    else n += 1600
  }
  return n
}

/** Estimate the serialized prompt, including tools, tool results and the requested answer. */
export function localRequestSize(req: ChatRequest): number {
  let n = 256 + (req.maxTokens ?? 2048)
  for (const block of req.system) n += cost(block.text) + 4
  if (req.tools?.length) n += cost(JSON.stringify(req.tools))
  if (req.schema) n += cost(JSON.stringify(req.schema))
  for (const m of req.messages) n += localMessageSize(m)
  return n
}

/** Grow in steps. A warm server with enough room keeps its context and prompt cache. */
export function requestWindow(req: ChatRequest, ceiling: number, fast: boolean): number {
  const needed = localRequestSize(req)
  const target = Math.max(fast ? 4096 : 8192, Math.ceil(needed * 1.15))
  return Math.min(ceiling, WINDOWS.find((n) => n >= target) ?? ceiling)
}

export interface LocalSample {
  firstTextMs: number
  elapsedMs: number
  usage: Usage
}

/**
 * A short offline test. A repeated, invented passage exercises prefix reuse without
 * touching a book, saved history, tools, provider chains or a hosted model.
 */
export async function measureLocal(
  adapter: Adapter,
  model: string,
  signal?: AbortSignal,
): Promise<{ first: LocalSample; repeat: LocalSample }> {
  const passage = Array.from(
    { length: 24 },
    (_, i) =>
      `Day ${i + 1}. The ferry left before dawn. Mara waited on the quay, watching the empty channel.`,
  ).join('\n')
  async function sample(question: string): Promise<LocalSample> {
    signal?.throwIfAborted()
    const start = performance.now()
    let firstTextMs: number | undefined
    let usage: Usage = { inputTokens: 0, outputTokens: 0 }
    const req: ChatRequest = {
      model,
      system: [{ text: 'Reply with one short sentence about this fictional diary.' }],
      messages: [{ role: 'user', content: [{ type: 'text', text: passage + '\n\n' + question }] }],
      maxTokens: 48,
      temperature: 0,
    }
    for await (const part of adapter.stream(req, signal)) {
      if (part.type === 'text' && part.text.trim()) firstTextMs ??= performance.now() - start
      if (part.type === 'usage') usage = part.usage
    }
    signal?.throwIfAborted()
    if (firstTextMs === undefined) throw new Error('The model returned no text')
    return { firstTextMs, elapsedMs: performance.now() - start, usage }
  }
  const first = await sample('What happened to the ferry?')
  const repeat = await sample('Where did Mara wait?')
  return { first, repeat }
}
