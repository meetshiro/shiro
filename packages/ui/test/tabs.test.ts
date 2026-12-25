import { describe, expect, it } from 'vitest'
import {
  besideOf,
  blankTab,
  isBlankTab,
  lensOfTab,
  parseTab,
  tabKey,
} from '../src/composables/useDeskTabs'
import { isWriteView, textScopeOf } from '../src/composables/useWriteView'

describe('desk tabs', () => {
  it('keeps several scenes as one text as a Write tab', () => {
    for (const scope of ['book', 'chapter:Manuscript/01 One', 'collection:c1'] as const) {
      const key = tabKey({ kind: 'text', scope })
      expect(key).toBe(`text:${scope}`)
      expect(parseTab(key)).toEqual({ kind: 'text', scope })
      expect(lensOfTab(key)).toBe('write')
      expect(besideOf(key)).toBeNull()
    }
  })

  it('reads scenes, entries and pages as before', () => {
    expect(parseTab('SAMPLE0101')).toEqual({ kind: 'doc', id: 'SAMPLE0101' })
    expect(parseTab('entry:mara')).toEqual({ kind: 'entry', id: 'mara' })
    expect(parseTab('view:map')).toEqual({ kind: 'view', view: 'map' })
    // An empty World's own page is a World tab too.
    expect(parseTab('view:home')).toEqual({ kind: 'view', view: 'home' })
    expect(lensOfTab('view:home')).toBe('world')
    // A key that names no text stays a document's id.
    expect(parseTab('text:nothing')).toEqual({ kind: 'doc', id: 'text:nothing' })
  })

  it('keeps the Board and Publish as a tab each, of their own lens', () => {
    for (const place of ['board', 'publish'] as const) {
      const key = tabKey({ kind: 'place', place })
      expect(key).toBe(`place:${place}`)
      expect(parseTab(key)).toEqual({ kind: 'place', place })
      expect(lensOfTab(key)).toBe(place)
      expect(besideOf(key)).toBeNull()
    }
    // A media board in World is not the Board, and a key that names no place stays an id.
    expect(lensOfTab('board:b1')).toBe('world')
    expect(parseTab('place:nowhere')).toEqual({ kind: 'doc', id: 'place:nowhere' })
  })

  it('keeps a blank tab in no lens, and nothing beside the text', () => {
    const key = blankTab()
    expect(key).toMatch(/^blank:\w+$/)
    expect(blankTab()).not.toBe(key)
    const target = parseTab(key)
    expect(target.kind).toBe('blank')
    expect(tabKey(target)).toBe(key)
    expect(isBlankTab(key)).toBe(true)
    expect(isBlankTab('SAMPLE0101')).toBe(false)
    expect(lensOfTab(key)).toBeNull()
    expect(besideOf(key)).toBeNull()
  })
})

describe('Write view', () => {
  it('knows its settings and the texts a URL can show', () => {
    expect(['scene', 'book'].every(isWriteView)).toBe(true)
    expect(isWriteView('chapter')).toBe(false)
    expect(isWriteView('page')).toBe(false)
    expect(textScopeOf('book')).toBe('book')
    expect(textScopeOf('chapter:x')).toBe('chapter:x')
    // One scene on its own is not a text.
    expect(textScopeOf('scene')).toBeNull()
    expect(textScopeOf(undefined)).toBeNull()
  })
})
