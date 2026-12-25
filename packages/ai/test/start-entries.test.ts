import { describe, expect, it } from 'vitest'
import { HOSTED_MODELS, proposeEntries, ScriptedAdapter, type ModelHandle } from '../src'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (o: unknown): ModelHandle => ({
  adapter: new ScriptedAdapter([{ text: JSON.stringify(o) }]),
  id: 'm',
  name: 'M',
  profile,
})

describe('Make the book’s Notebook entries', () => {
  it('keeps the kinds asked for, once each, and none the Notebook has', async () => {
    const m = handle({
      entries: [
        { kind: 'place', name: 'The lighthouse', line: 'Where Yann worked.' },
        { kind: 'place', name: 'the lighthouse', line: 'Again.' },
        { kind: 'group', name: 'The harbour board', line: 'They own the quay.' },
        { kind: 'secret', name: 'The island', line: 'Not asked for.' },
        { kind: 'place', name: 'Port Laurent', line: 'Known.' },
      ],
    })
    const got = await proposeEntries(m, {
      material: { text: 'A mapmaker in Brittany.', parts: [] },
      context: 'Where: a lighthouse',
      kinds: ['place', 'group', 'item'],
      known: ['Port Laurent'],
      fiction: true,
      language: 'English',
    })
    expect(got).toEqual([
      { kind: 'place', name: 'The lighthouse', line: 'Where Yann worked.' },
      { kind: 'group', name: 'The harbour board', line: 'They own the quay.' },
    ])
    const sent = JSON.stringify((m.adapter as ScriptedAdapter).requests[0])
    expect(sent).toContain('Already in the Notebook, not to list again: Port Laurent')
  })

  it('outside fiction, asks for tools in place of objects', async () => {
    const m = handle({ entries: [{ kind: 'item', name: 'A smoker', line: 'Calms the bees.' }] })
    const got = await proposeEntries(m, {
      material: { text: 'Bees on city roofs.', parts: [] },
      context: '',
      kinds: ['idea', 'item'],
      known: [],
      fiction: false,
      language: 'English',
    })
    expect(got).toHaveLength(1)
    expect(JSON.stringify((m.adapter as ScriptedAdapter).requests[0])).toContain(
      'a tool, method or product the book teaches',
    )
  })
})
