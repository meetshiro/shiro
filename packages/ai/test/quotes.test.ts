import { describe, expect, it } from 'vitest'
import {
  DEFAULT_GUARDS,
  newConversation,
  profileOf,
  quotedText,
  runTurn,
  ScriptedAdapter,
} from '../src'
import { makeBook } from './helpers'

const claude = profileOf('anthropic', 'claude-sonnet-5-5')

function textOf(m: { content: { type: string; text?: string }[] } | undefined): string {
  return (m?.content ?? []).map((p) => (p.type === 'text' ? p.text : '')).join('')
}

describe('quotes from Ask Shiro', () => {
  it('names the scene and fences the passage', () => {
    expect(quotedText([{ text: ' The tide came in. ', scene: 's1', label: 'Salt Flats' }])).toBe(
      'The writer quotes this passage from "Salt Flats" (id s1):\n<<<\nThe tide came in.\n>>>',
    )
    expect(quotedText([{ text: '  ' }])).toBe('')
    expect(quotedText(undefined)).toBe('')
  })

  it('sends the quote ahead of the words, keeps it on the turn and in the history', async () => {
    const b = await makeBook()
    const adapter = new ScriptedAdapter([{ text: 'It works.' }, { text: 'Sure.' }])
    const conv = newConversation()
    const base = {
      model: { adapter, id: 'm', name: 'Test', profile: claude },
      book: b,
      conversation: conv,
      focus: { view: 'none' as const },
      locale: 'en' as const,
      skills: [],
      active: [],
      guards: DEFAULT_GUARDS,
    }
    const quote = { text: 'The tide came in.', scene: 's1', label: 'Salt Flats' }
    await runTurn({ ...base, text: 'Is this line too flat?', quotes: [quote] })
    const user = conv.turns.find((t) => t.type === 'user')!
    expect(user.type === 'user' && user.quotes).toEqual([quote])
    const sent = textOf(adapter.requests[0]!.messages.findLast((m) => m.role === 'user'))
    expect(sent).toContain('The writer quotes this passage from "Salt Flats"')
    expect(sent.indexOf('The tide came in.')).toBeLessThan(sent.indexOf('Is this line too flat?'))

    await runTurn({ ...base, text: 'And shorter?' })
    const msgs = adapter.requests[1]!.messages
    expect(textOf(msgs[0])).toContain('The tide came in.')
    expect(textOf(msgs.findLast((m) => m.role === 'user'))).not.toContain('The tide came in.')
  })
})
