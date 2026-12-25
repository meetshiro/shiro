import { describe, expect, it } from 'vitest'
import { messages, sections } from '../src/i18n'
import { createAppI18n, setSceneWord } from '../src/i18n/messages'

// A book whose scenes are sections says "section" wherever the interface says "scene"
// (src/i18n/sections, `setSceneWord`). These hold that the section strings match the ones they
// stand in for, and that a new string naming scenes gets its section wording too.

type Tree = { [k: string]: string | Tree }

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k
    if (typeof v === 'string') out[key] = v
    else Object.assign(out, flatten(v, key))
  }
  return out
}

const flat = {
  en: flatten(messages.en as Tree),
  fr: flatten(messages.fr as Tree),
  de: flatten(messages.de as Tree),
  es: flatten(messages.es as Tree),
  hi: flatten(messages.hi as Tree),
  ja: flatten(messages.ja as Tree),
}

/**
 * Strings that say "scene" and keep it in a book of sections: outside a book (Home, the Extras
 * store, templates for new books), about fiction's own tools (scripts, scene structures), the
 * pickers that offer both words, an idiom, and the names of query and prompt variables.
 */
const KEEP = [
  'home.',
  'book.',
  'adapt.',
  'extras.',
  'structures.',
  'templates.sheet.',
  'templates.library.',
  'templates.project.structuresOf',
  'templates.project.words.',
  'display.',
  'onboarding.',
  'focusPanel.',
  'settings.ai.tasks.categories.behind.',
  'settings.actions.variables',
  'settings.webhooks.',
  'board.script.',
  'scene.formatScript',
  'fields.questionHint',
  'tour.home.',
  'chapterPage.',
  'partPage.',
  'continuous.section',
  'write.firstSection',
  'world.continuity.queryHint',
  'world.continuity.forHint',
]
const kept = (key: string) =>
  KEEP.some((k) => key.startsWith(k)) || /scene_structure|sceneStructure|Structure/.test(key)
const words = (s: string) => s.replace(/\{[^}]*\}/g, '')
const holes = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort()
const forms = (s: string) => s.replace(/\{'\|'\}/g, '').split('|').length

describe('section strings', () => {
  it('cover the same keys in every language', () => {
    const keys = Object.keys(sections.en).sort()
    for (const l of ['fr', 'de', 'es', 'hi', 'ja'] as const)
      expect(Object.keys(sections[l]).sort()).toEqual(keys)
  })

  it('stand in for strings that exist, with the same placeholders and plural forms', () => {
    for (const l of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const)
      for (const [key, text] of Object.entries(sections[l] as Record<string, string>)) {
        const base = flat[l][key]
        expect(base, `${l}.${key}`).toBeTypeOf('string')
        expect(holes(text), `${l}.${key}`).toEqual(holes(base!))
        expect(forms(text), `${l}.${key}`).toBe(forms(base!))
      }
  })

  it('say section, never scene', () => {
    const scene = {
      en: /\bscenes?\b/i,
      fr: /\bscènes?\b/i,
      de: /szene/i,
      es: /\bescenas?\b/i,
      hi: /दृश्य/,
      ja: /シーン/,
    }
    for (const l of ['en', 'fr', 'de', 'es', 'hi', 'ja'] as const)
      for (const [key, text] of Object.entries(sections[l] as Record<string, string>)) {
        if (key === 'write.new.aliases.scene') continue
        expect(words(text), `${l}.${key}`).not.toMatch(scene[l])
      }
  })

  it('exist for every string that names scenes', () => {
    const missing = Object.entries(flat.en)
      .filter(([key, text]) => /\bscenes?\b/i.test(words(text)) && !kept(key))
      .filter(([key]) => !(key in sections.en) && !key.split('.').at(-1)!.includes('.'))
      .map(([key]) => key)
    expect(missing).toEqual([])
  })

  it('show in place of the scene strings while a book of sections is open', () => {
    const i18n = createAppI18n('fr')
    const t = i18n.global.t as (key: string, p?: object, o?: object) => string
    expect(t('board.newSceneIn')).toMatch(/scène/)
    setSceneWord('section')
    expect(t('board.newSceneIn')).toMatch(/section/)
    expect(t('board.newSceneIn', {}, { locale: 'de' })).toMatch(/Abschnitt/)
    expect(t('board.newSceneIn', {}, { locale: 'hi' })).toMatch(/खंड/)
    expect(t('board.newSceneIn', {}, { locale: 'ja' })).toMatch(/節/)
    setSceneWord('scene')
    expect(t('board.newSceneIn')).toMatch(/scène/)
  })
})
