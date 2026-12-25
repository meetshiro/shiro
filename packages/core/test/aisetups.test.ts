import { describe, expect, it } from 'vitest'
import { cleanAiSetups } from '../src'

const sonnet = { route: 'cloud', provider: 'shiro', modelId: 'claude-sonnet-5-5' }

describe('AI setups on the account', () => {
  it('keeps setups as sent', () => {
    const s = {
      setups: [
        { id: 'balanced', kind: 'balanced', chains: { write: [sonnet] } },
        { id: 's-ab12cd', kind: 'local', name: '  Ghostwriting ', chains: {} },
      ],
      last: 's-ab12cd',
    }
    expect(cleanAiSetups(s)).toEqual({
      setups: [
        { id: 'balanced', kind: 'balanced', chains: { write: [sonnet] } },
        { id: 's-ab12cd', kind: 'local', name: 'Ghostwriting', chains: {} },
      ],
      last: 's-ab12cd',
    })
  })

  it('turns down what is not a setup', () => {
    expect(cleanAiSetups(null)).toBeNull()
    expect(cleanAiSetups({ setups: [{ id: 'x', kind: 'fast', chains: {} }] })).toBeNull()
    expect(
      cleanAiSetups({
        setups: [{ id: 'x', kind: 'best', chains: { write: [{ route: 'mail' }] } }],
      }),
    ).toBeNull()
  })

  it('keeps at most four models a chain and drops extra fields', () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ ...sonnet, modelId: `m${i}`, key: 'sk' }))
    const out = cleanAiSetups({ setups: [{ id: 'best', kind: 'best', chains: { ask: many } }] })
    expect(out!.setups[0]!.chains.ask).toHaveLength(4)
    expect(out!.setups[0]!.chains.ask![0]).not.toHaveProperty('key')
  })

  it('keeps a known icon and drops one it does not know', () => {
    const out = cleanAiSetups({
      setups: [
        { id: 'best', kind: 'best', icon: 'moon', chains: {} },
        { id: 'local', kind: 'local', icon: 'unicorn', chains: {} },
      ],
    })
    expect(out!.setups[0]!.icon).toBe('moon')
    expect(out!.setups[1]).not.toHaveProperty('icon')
  })
})
