import { describe, expect, it } from 'vitest'
import {
  HOSTED_MODELS,
  newConversation,
  runTurn,
  ScriptedAdapter,
  DEFAULT_GUARDS,
  type ModelHandle,
} from '../src'
import { partialJsonString, partialJsonStrings } from '../src/agent/structured'
import { makeBook, sceneId } from './helpers'

describe('partialJsonString', () => {
  it('reads a string field as far as it has streamed', () => {
    expect(partialJsonString('{"act', 'answer')).toBeNull()
    expect(partialJsonString('{"answer": "', 'answer')).toBe('')
    expect(partialJsonString('{"answer": "The fer', 'answer')).toBe('The fer')
    expect(
      partialJsonString('{"answer":"Line one\\nLine \\"two\\"", "action":"none"}', 'answer'),
    ).toBe('Line one\nLine "two"')
  })
  it('waits on an escape cut in half', () => {
    expect(partialJsonString('{"answer": "a\\', 'answer')).toBe('a')
    expect(partialJsonString('{"answer": "caf\\u00', 'answer')).toBe('caf')
    expect(partialJsonString('{"answer": "caf\\u00e9!', 'answer')).toBe('café!')
  })
})

describe('partialJsonStrings', () => {
  it('reads the whole strings of an array field as far as it has streamed', () => {
    expect(partialJsonStrings('{"fiction": true, "fou', 'found')).toEqual([])
    expect(partialJsonStrings('{"found": ["Maëlle and', 'found')).toEqual([])
    expect(partialJsonStrings('{"found": ["Maëlle and Yann", "Qui', 'found')).toEqual([
      'Maëlle and Yann',
    ])
    expect(
      partialJsonStrings('{"found":["A \\"b\\"","caf\\u00e9"],"missing":["x"]}', 'found'),
    ).toEqual(['A "b"', 'café'])
    expect(partialJsonStrings('{"found": ["a\\', 'found')).toEqual([])
  })
})

describe('chat streaming', () => {
  const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
  const run = async (
    harness: 'guided' | 'agent',
    text: string,
    opts: { stop?: 'end' | 'length'; structuredOutput?: 'native' | 'prompt'; then?: string } = {},
  ) => {
    const b = await makeBook()
    const adapter = new ScriptedAdapter([
      { text, ...(opts.stop ? { stop: opts.stop } : {}) },
      ...(opts.then !== undefined ? [{ text: opts.then }] : []),
    ])
    const model: ModelHandle = {
      adapter,
      id: 'm',
      name: 'Test',
      profile: {
        ...profile,
        harness,
        ...(opts.structuredOutput ? { structuredOutput: opts.structuredOutput } : {}),
      },
    }
    const conv = newConversation('manual')
    const seen: { turns: number; text: string }[] = []
    await runTurn({
      model,
      book: b,
      conversation: conv,
      text: 'How does the harbour scene open?',
      focus: { view: 'write', scene: sceneId(b, 'The Harbour') },
      locale: 'en',
      skills: [],
      active: [],
      guards: DEFAULT_GUARDS,
      onUpdate: (t) => seen.push({ turns: conv.turns.length, text: t.text }),
    })
    return { conv, seen, adapter }
  }
  /** Every text the reply showed only grows: it never starts over. */
  const grows = (seen: { text: string }[]) =>
    seen.every((s, i) => i === 0 || s.text.startsWith(seen[i - 1]!.text))
  it('shows the writer’s message before the first word of the reply', async () => {
    const { conv, seen } = await run('agent', 'It opens on the empty quay.')
    expect(seen[0]).toEqual({ turns: conv.turns.length, text: '' })
    expect(conv.turns.some((t) => t.type === 'user')).toBe(true)
  })
  it('streams a Guided answer out of its JSON, piece by piece', async () => {
    const answer =
      'It opens on the empty quay, with Mara looking for a ferry that has already gone.'
    const { seen } = await run(
      'guided',
      JSON.stringify({ answer, action: 'none', instruction: '' }),
    )
    const texts = seen.map((s) => s.text).filter((x) => x && x !== answer)
    expect(texts.length).toBeGreaterThan(1)
    for (const x of texts) expect(answer.startsWith(x)).toBe(true)
    expect(seen.at(-1)!.text).toBe(answer)
  })
  it('reads a Guided answer from a model that wrapped it in the schema', async () => {
    const answer = 'I am Shiro, your writing assistant.'
    const { seen, adapter, conv } = await run(
      'guided',
      JSON.stringify({
        type: 'object',
        properties: { answer, action: 'none', instruction: 'Ask me what to do next.' },
      }),
      { structuredOutput: 'prompt', then: 'never sent' },
    )
    expect(adapter.requests).toHaveLength(1)
    expect(seen.at(-1)!.text).toBe(answer)
    expect(grows(seen)).toBe(true)
    const reply = conv.turns.at(-1)!
    expect(reply.type === 'assistant' && reply.cards).toEqual([])
  })
  it('keeps a Guided answer without an action instead of asking again', async () => {
    const answer = 'It opens on the empty quay.'
    const { seen, adapter } = await run('guided', JSON.stringify({ answer }), {
      then: 'never sent',
    })
    expect(adapter.requests).toHaveLength(1)
    expect(seen.at(-1)!.text).toBe(answer)
  })
  it('keeps a Guided answer that was cut off instead of starting over', async () => {
    const { seen, adapter } = await run(
      'guided',
      '{"answer": "It opens on the empty quay, with Mara looking for a ferry',
      { stop: 'length', then: JSON.stringify({ answer: 'Short.', action: 'none' }) },
    )
    expect(adapter.requests).toHaveLength(1)
    expect(grows(seen)).toBe(true)
    expect(seen.at(-1)!.text).toBe('It opens on the empty quay, with Mara looking for a ferry')
  })
  it('never shows a Guided reply’s raw JSON', async () => {
    const { seen } = await run('guided', '{"thoughts": "none"}', {
      then: '{"thoughts": "still none"}',
    })
    expect(seen.at(-1)!.text).not.toContain('{')
  })
})
