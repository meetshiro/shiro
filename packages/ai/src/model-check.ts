import type { Harness } from './catalogue'
import { mapError } from './adapters/openai'
import { complete, type Adapter } from './types'

/**
 * What Shiro found out about a model its catalogue does not know (docs/ai, "Models Shiro does not
 * know"), or what the writer chose for it. Kept on this device per `provider:model`, it decides how
 * Shiro drives the model: with its tools (Agent) or answering only (Guided).
 */
export interface ModelCheck {
  /** When it was tested or chosen, ISO. */
  at: string
  /** `test`: Shiro asked the model; `writer`: the writer chose, over any test. */
  by: 'test' | 'writer'
  harness: Harness
  /** The model called the test tool with the input asked for. */
  tools?: boolean
  /** The model answered in the JSON schema asked for. */
  schema?: boolean
  /** Why the test could not finish (no key, the provider refused): it is tried again later. */
  error?: string
}

const TOOL = {
  name: 'name_chapter',
  description: 'Gives a chapter its title.',
  parameters: {
    type: 'object',
    properties: { title: { type: 'string', description: 'The chapter’s title.' } },
    required: ['title'],
    additionalProperties: false,
  },
}

const SCHEMA = {
  name: 'chapter',
  schema: {
    type: 'object',
    properties: { title: { type: 'string' } },
    required: ['title'],
    additionalProperties: false,
  },
}

/** Whether a reply's text holds the JSON asked for, inside a fence or not. */
function answered(text: string): boolean {
  const raw = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/, '')
  try {
    return typeof (JSON.parse(raw) as { title?: unknown }).title === 'string'
  } catch {
    return false
  }
}

/** One question's answer: yes, no, or no answer to go on (an error, a reply cut short). */
type Answer = boolean | { error: string }

/**
 * What a failed call says. A provider that turns the request down for what it asks (a 400 that
 * names tools, or the reply's format) has answered no; anything else (no network, a rate limit,
 * a key refused, a server error) is no answer.
 */
function refusal(e: unknown, about: RegExp): Answer {
  const err = mapError(e)
  return err.kind === 'other' && about.test(err.message)
    ? false
    : { error: err.message.slice(0, 300) }
}

/**
 * Asks a model two short questions that carry nothing of the writer's books: to call a tool, and
 * to answer in a JSON schema. A model that calls the tool gets the Agent harness; one that answers
 * in words instead, or whose provider turns tools down, stays Guided. A question with no answer to
 * go on leaves the test unfinished (`error`): it changes nothing and runs again later.
 */
export async function checkModel(
  adapter: Adapter,
  model: string,
  signal?: AbortSignal,
): Promise<ModelCheck> {
  const system = [{ text: 'You are a model being tested by a writing app. Do what is asked.' }]
  const ask = (text: string) => [
    { role: 'user' as const, content: [{ type: 'text' as const, text }] },
  ]
  let tools: Answer
  try {
    const r = await complete(
      adapter,
      {
        model,
        system,
        messages: ask('Name the chapter "The harbour" with the tool.'),
        tools: [TOOL],
        // Room for a model that thinks before it calls.
        maxTokens: 2048,
      },
      signal,
    )
    const called = r.calls.some(
      (c) =>
        c.name === TOOL.name && typeof (c.input as { title?: unknown } | null)?.title === 'string',
    )
    tools = called ? true : r.stop === 'length' ? { error: 'The reply was cut short.' } : false
  } catch (e) {
    tools = refusal(e, /tool|function/i)
  }
  let schema: Answer
  try {
    const r = await complete(
      adapter,
      {
        model,
        system,
        messages: ask('Give a title for a chapter set in a harbour.'),
        schema: SCHEMA,
        maxTokens: 2048,
      },
      signal,
    )
    schema = answered(r.text)
      ? true
      : r.stop === 'length'
        ? { error: 'The reply was cut short.' }
        : false
  } catch (e) {
    schema = refusal(e, /response_format|json|schema/i)
  }
  const at = new Date().toISOString()
  if (typeof tools !== 'boolean') return { at, by: 'test', harness: 'guided', error: tools.error }
  return {
    at,
    by: 'test',
    harness: tools ? 'agent' : 'guided',
    tools,
    ...(typeof schema === 'boolean' ? { schema } : {}),
  }
}
