import { describe, expect, it } from 'vitest'
import {
  draftContext,
  emptyLedger,
  HOSTED_MODELS,
  readLedger,
  ScriptedAdapter,
  steerRules,
  type ModelHandle,
} from '../src'
import { makeBook, sceneId } from './helpers'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({
  adapter,
  id: 'test-model',
  name: 'Test model',
  profile,
})

describe('comments on the first draft while it is written', () => {
  it('keeps held comments and the rules they became in the ledger file', () => {
    const l = readLedger(
      JSON.stringify({
        held: ['c1', 3, ''],
        notes: [{ comment: 'c1', rule: 'Mara sounds tired.' }, { comment: 'c2', rule: ' ' }, null],
      }),
    )
    expect(l.held).toEqual(['c1'])
    expect(l.notes).toEqual([{ comment: 'c1', rule: 'Mara sounds tired.' }])
    expect(readLedger('{}').held).toBeUndefined()
  })

  it('gives every later scene the rules from the writer’s comments', async () => {
    const b = await makeBook()
    const l = { ...emptyLedger(), notes: [{ comment: 'c1', rule: 'Let Mara sound tired.' }] }
    const c = draftContext(b, l, sceneId(b, 'The Wheelhouse'), { brief: '', drafts: {} })
    expect(c).toContain('What the writer asked of the rest of the book')
    expect(c).toContain('- Let Mara sound tired.')
    expect(
      draftContext(b, emptyLedger(), sceneId(b, 'The Wheelhouse'), { brief: '', drafts: {} }),
    ).not.toContain('What the writer asked')
  })

  it('turns only the comments about the rest of the book into rules', async () => {
    const b = await makeBook()
    const ad = new ScriptedAdapter([
      {
        text: JSON.stringify({
          notes: [
            { comment: 1, rule: 'Let Mara sound tired from here on.' },
            { comment: 7, rule: 'No such comment.' },
          ],
        }),
      },
    ])
    const r = await steerRules(handle(ad), b, [
      {
        id: 'c1',
        quote: 'counting them',
        text: '@Shiro She should sound more tired from here on.',
      },
      { id: 'c2', quote: 'the lamp', text: 'typo' },
    ])
    expect(r.notes).toEqual([{ comment: 'c1', rule: 'Let Mara sound tired from here on.' }])
    const asked = JSON.stringify(ad.requests[0])
    expect(asked).toContain('She should sound more tired from here on.')
    expect(asked).not.toContain('@Shiro')
    expect((await steerRules(null, b, [{ id: 'x', quote: '', text: 'y' }])).notes).toEqual([])
  })
})
