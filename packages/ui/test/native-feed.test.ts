import type { Vault } from '@shiro/core'
import { describe, expect, it, vi } from 'vitest'
import { lineOf, playKeys, spotlightEntries } from '../src/native/feed'

describe('the iPhone app’s own parts', () => {
  it('gives iPhone search a line of each scene, without its Markdown', () => {
    expect(lineOf('# Title\n\n**Mara** came back _late_.')).toBe('Title Mara came back late.')
    expect(lineOf('x'.repeat(300)).length).toBe(140)
  })

  it('lists a book’s scenes and characters, each at its place', () => {
    const vault = {
      scenes: () => [{ id: 's-1', title: 'The harbour' }],
      bodyOf: () => 'Mara came back late.',
    } as unknown as Vault
    const entries = spotlightEntries('b1', vault, [
      { id: 'mara', name: 'Mara', data: { description: 'A pilot.' } },
    ])
    expect(entries).toEqual([
      {
        id: 'scene:s-1',
        kind: 'scene',
        title: 'The harbour',
        text: 'Mara came back late.',
        url: 'https://app.meetshiro.com/#/p/b1/write?scene=s-1',
      },
      {
        id: 'character:mara',
        kind: 'character',
        title: 'Mara',
        text: 'A pilot.',
        url: 'https://app.meetshiro.com/#/p/b1/world?entry=mara',
      },
    ])
  })

  it('plays a command’s keys on the page, as the keyboard would have', () => {
    const heard = vi.fn()
    const target = new EventTarget()
    target.addEventListener('keydown', (e) => heard(e))
    playKeys('mod+shift+k', target)
    const e = heard.mock.calls[0]![0] as KeyboardEvent
    expect([e.key, e.metaKey, e.shiftKey, e.code]).toEqual(['K', true, true, 'KeyK'])
  })
})
