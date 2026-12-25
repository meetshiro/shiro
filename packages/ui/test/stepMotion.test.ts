import { describe, expect, it } from 'vitest'
import { ghostOf, guarded } from '../src/stepMotion'

// A wizard's motion never stands in the way of its step (stepMotion.ts): a way in that cannot be
// read or played is lost, and the step changes all the same.
describe('guarded', () => {
  it('plays what was read', () => {
    const played: string[] = []
    const turn = guarded(() => {
      played.push('read')
      return () => played.push('played')
    })
    turn?.()
    expect(played).toEqual(['read', 'played'])
  })

  it('gives nothing to play when reading fails or there is nothing', () => {
    expect(
      guarded(() => {
        throw new Error('no page')
      }),
    ).toBeNull()
    expect(guarded(() => null)).toBeNull()
  })

  it('swallows a failure while playing', () => {
    const turn = guarded(() => () => {
      throw new Error('gone')
    })
    expect(() => turn?.()).not.toThrow()
  })
})

describe('ghostOf', () => {
  it('copies what leaves with nothing a test, a script or a screen reader finds', () => {
    const host = document.createElement('div')
    const el = document.createElement('div')
    el.innerHTML =
      '<button id="go" data-testid="create-go" aria-label="Go" role="radio" data-v-1a2b>Go</button>'
    host.append(el)
    document.body.append(host)
    el.getBoundingClientRect = () => new DOMRect(0, 0, 100, 40)
    const leave = ghostOf(host, [el])
    el.remove()
    leave()
    const copy = host.lastElementChild as HTMLElement
    expect(copy.getAttribute('aria-hidden')).toBe('true')
    const b = copy.querySelector('button')!
    expect([...b.attributes].map((a) => a.name).sort()).toEqual(['data-v-1a2b'])
    host.remove()
  })
})
