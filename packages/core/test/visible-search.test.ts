import { describe, expect, it } from 'vitest'
import { findPattern, replaceIn, visibleText } from '../src/search'

describe('find and replace on the text as it reads', () => {
  it('reads Markdown as the editor shows it', () => {
    expect(
      visibleText(
        '# Title\n\nMa**ra** went to [the shop](https://x.io/mara).[^1] ![Mara](img.png)\n\n[^1]: A note.',
      ).text,
    ).toBe('Title\n\nMara went to the shop. Mara\n\nA note.')
    expect(visibleText('[[Mara Vey|Mara]] and {++new++} <span>x</span> snake_case').text).toBe(
      'Mara and new x snake_case',
    )
  })

  it('finds a phrase across emphasis, never in a link address', () => {
    const md = 'Ma**ra** went to [the shop](https://x.io/mara).'
    expect(replaceIn(md, { query: 'mara' }, 'Maya')).toBe(
      'Maya went to [the shop](https://x.io/mara).',
    )
    expect(replaceIn('*Mara* ran.', { query: 'Mara' }, 'Maya')).toBe('*Maya* ran.')
  })

  it('replaces only the match asked for', () => {
    const md = 'Rain. Rain. Rain.'
    expect(replaceIn(md, { query: 'Rain' }, 'Snow', { from: 6, to: 10 })).toBe('Rain. Snow. Rain.')
  })

  it('keeps regular expression groups', () => {
    expect(replaceIn('Mr *Smith*.', { query: 'Mr (\\w+)', regex: true }, '$1')).toBe('Smith.')
  })
})

describe('replacing across emphasis', () => {
  it('leaves no stray asterisks when a match starts outside emphasis and ends inside it', () => {
    expect(replaceIn('the *cat sat* down', { query: 'the cat' }, 'a dog')).toBe('a dog *sat* down')
    expect(replaceIn('Dear **Anna Vey**, hello', { query: 'Dear Anna' }, 'Chère Anne')).toBe(
      'Chère Anne **Vey**, hello',
    )
    // And when it starts inside and ends outside.
    expect(replaceIn('*the old cat* sat down', { query: 'cat sat' }, 'dog lay')).toBe(
      '*the old dog lay* down',
    )
    // A match that is all of the emphasis takes its marks along, as before.
    expect(replaceIn('the *cat* sat', { query: 'the cat' }, 'a dog')).toBe('a dog sat')
  })
})

describe('replacing with a regular expression across the project', () => {
  it('puts groups back as the text has them, curly quotes and all', () => {
    const o = { query: 'Anna (.*) Paul', regex: true }
    expect(replaceIn('Anna n’aimait pas Paul.', o, 'Paul $1 Anna')).toBe('Paul n’aimait pas Anna.')
    expect(replaceIn('Anna n’aimait pas Paul.', o, '[$&]')).toBe('[Anna n’aimait pas Paul].')
  })

  it('finds a pattern typed with the apostrophe the editor writes', () => {
    const re = findPattern({ query: 'l’Aube', regex: true })!
    expect(visibleText('Elle vit l’Aube.').text.match(re)).not.toBeNull()
    expect(replaceIn('Elle vit l’Aube.', { query: 'l’Aube', regex: true }, 'le Soir')).toBe(
      'Elle vit le Soir.',
    )
  })

  it('replaces what a lookbehind found', () => {
    const o = { query: '(?<=Mr )Smith', regex: true }
    expect(replaceIn('Mr Smith met Smith.', o, 'Jones')).toBe('Mr Jones met Smith.')
  })

  it('reads `$$` and a named group, and leaves an unknown group as typed', () => {
    const o = { query: '(?<first>\\w+) (\\w+)', regex: true }
    expect(replaceIn('Mara Vey', o, '$2, $<first> $$1 $9')).toBe('Vey, Mara $1 $9')
  })
})
