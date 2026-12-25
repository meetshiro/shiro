import type { Adapter, ChatRequest, StreamEvent, ToolCallPart } from '../types'

export interface ScriptStep {
  text?: string
  calls?: { name: string; input: unknown }[]
  stop?: 'end' | 'length'
}

/**
 * Replays scripted replies, one per request, and records every request. For tests and the
 * evaluation suite's dry runs; never used with a writer's text.
 */
export class ScriptedAdapter implements Adapter {
  readonly requests: ChatRequest[] = []
  constructor(private steps: (ScriptStep | ((req: ChatRequest) => ScriptStep))[]) {}

  async *stream(req: ChatRequest): AsyncIterable<StreamEvent> {
    this.requests.push(req)
    const next = this.steps.shift()
    const step = typeof next === 'function' ? next(req) : (next ?? { text: '' })
    if (step.text)
      for (const piece of step.text.match(/[\s\S]{1,24}/g) ?? [])
        yield { type: 'text', text: piece }
    const calls: ToolCallPart[] = (step.calls ?? []).map((c, i) => ({
      type: 'tool_call',
      id: `call_${this.requests.length}_${i}`,
      name: c.name,
      input: c.input,
    }))
    for (const [i, call] of calls.entries()) {
      // Its input streams first, as a provider sends it.
      const json = JSON.stringify(call.input ?? {})
      for (let n = 24; n < json.length + 24; n += 24)
        yield { type: 'tool_input', index: i, name: call.name, json: json.slice(0, n) }
      yield { type: 'tool_call', call }
    }
    yield { type: 'usage', usage: { inputTokens: 100, outputTokens: 20 } }
    yield { type: 'stop', reason: step.stop ?? (calls.length ? 'tool_use' : 'end') }
  }
}
