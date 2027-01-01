import { describe, expect, it } from 'vitest'
import { appLink, openLink, placeUrl, safeRoute } from '../src'

describe('links that open the app at a place', () => {
  it('reads the app’s own link and the web app’s address of the same route', () => {
    const route = '/p/abc-123/write?scene=s-1'
    expect(appLink(openLink(route))).toEqual({ kind: 'place', route })
    expect(appLink(placeUrl(route))).toEqual({ kind: 'place', route })
    expect(placeUrl(route)).toBe('https://app.meetshiro.com/#/p/abc-123/write?scene=s-1')
  })

  it('opens only the app’s own places', () => {
    expect(safeRoute('/p/abc/world?entry=e1')).toBe('/p/abc/world?entry=e1')
    expect(safeRoute('/inbox')).toBe('/inbox')
    expect(safeRoute('/')).toBe('/')
    expect(safeRoute('//evil.example')).toBeNull()
    expect(safeRoute('/decks/add?x=1')).toBeNull()
    expect(appLink('shiro://open?to=https%3A%2F%2Fevil.example')).toBeNull()
    expect(appLink('https://evil.example/#/p/abc/write')).toBeNull()
  })

  it('starts a sprint, with its minutes when they make sense', () => {
    expect(appLink('shiro://sprint?minutes=20')).toEqual({ kind: 'sprint', minutes: 20 })
    expect(appLink('shiro://sprint')).toEqual({ kind: 'sprint' })
    expect(appLink('shiro://sprint?minutes=-3')).toEqual({ kind: 'sprint' })
  })

  it('keeps captures as captures', () => {
    expect(appLink('shiro://capture?voice=1')).toEqual({
      kind: 'capture',
      ask: { via: 'shortcut', mode: 'voice' },
    })
    expect(appLink('shiro://elsewhere')).toBeNull()
  })
})
