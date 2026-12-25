import { describe, expect, it } from 'vitest'
import { createShiroI18n } from '../src/i18n'
import {
  appReportLines,
  blankBookTemplate,
  categoryGroups,
  libraryActions,
} from '../src/components/templates/templateLibrary'

// The template library (docs/templates/README.md, “The library”), as the shelf, My library and
// Settings › Book › Templates show it: the shelf's groups, Blank book's template, and each row's
// menu.

const book = (id: string, category: string | null, plugin = `my.templates.${id}`) => ({
  kind: 'book' as const,
  id,
  name: id,
  category,
  plugin: { id: plugin, name: id },
})

describe('the shelf groups the writer’s templates by category', () => {
  it('puts those with none first, as Your templates, then each group by name', () => {
    const g = categoryGroups([
      book('tide', 'Sea'),
      book('plain', null),
      book('moor', 'Moors'),
      book('harbour', 'Sea'),
    ])
    expect(g.map((x) => [x.category, x.items.map((i) => i.id)])).toEqual([
      [null, ['plain']],
      ['Moors', ['moor']],
      ['Sea', ['tide', 'harbour']],
    ])
  })

  it('has one group, as today, when none has a category', () => {
    expect(categoryGroups([book('a', null), book('b', null)])).toHaveLength(1)
    expect(categoryGroups([])).toEqual([])
  })
})

describe('Blank book’s template', () => {
  const offered = [book('tide', null), book('romance', null, 'com.example.romance')]
  it('is the writer’s own book template the default names', () => {
    expect(blankBookTemplate(offered, 'tide')?.id).toBe('tide')
  })
  it('is none once cleared, deleted, or when the id is not one of the writer’s', () => {
    expect(blankBookTemplate(offered, null)).toBeNull()
    expect(blankBookTemplate(offered, 'gone')).toBeNull()
    expect(blankBookTemplate(offered, 'romance')).toBeNull()
  })
})

describe('the row menu', () => {
  it('offers Set as default on book templates only, and the four library actions on every one', () => {
    expect(libraryActions('book')).toEqual([
      'default',
      'edit',
      'duplicate',
      'rename',
      'export',
      'delete',
    ])
    for (const kind of ['chapter', 'scene', 'entry', 'note'] as const)
      expect(libraryActions(kind)).toEqual(['edit', 'duplicate', 'rename', 'export', 'delete'])
    // Not Show file: My library keeps templates in its own file, not one each.
    expect(libraryActions('book')).not.toContain('reveal')
  })
})

describe('the report of a template from another app', () => {
  const report = {
    app: 'scrivener' as const,
    counts: { chapters: 2, scenes: 1, labels: 0, entryTemplates: 3 },
    notes: [
      { code: 'tag' as const, item: '<$wc>' },
      { code: 'compile' as const },
      { code: 'text-field' as const, item: 'Hour', type: 'Number' },
      { code: 'text' as const, count: 4 },
      { code: 'kind' as const, item: 'Magic system' },
    ],
  }
  const lines = (locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') => {
    const i18n = createShiroI18n(locale)
    return appReportLines(report, (key, values, n) =>
      n === undefined ? i18n.global.t(key, values) : i18n.global.t(key, values, n),
    )
  }

  it('says what came across by kind, and each thing left with its reason', () => {
    expect(lines('en')).toEqual({
      came: ['2 chapters', '1 scene title', '3 entry templates'],
      left: [
        '<$wc>: no Shiro variable says the same, left out',
        'Compile formats: Shiro has none like them. Choose a preset in Publish',
        'Hour: Shiro has no field of its type, so it is a text field',
        'The text of 4 documents is yours, and a template never carries it',
        'Magic system: Shiro has no kind like it, so it is a Lore template',
      ],
    })
  })

  it('says it in French', () => {
    expect(lines('fr')).toEqual({
      came: ['2 chapitres', '1 titre de scène', '3 modèles de fiche'],
      left: [
        '<$wc> : aucune variable Shiro ne dit la même chose, laissée de côté',
        'Formats de compilation : Shiro n’en a pas de semblables. Choisissez un préréglage dans Publier',
        'Hour : Shiro n’a pas de champ de ce type, c’est donc un champ texte',
        'Le texte de 4 documents est le vôtre, et un modèle ne l’emporte jamais',
        'Magic system : Shiro n’a pas de genre de fiche semblable, c’est donc un modèle de règle du monde',
      ],
    })
  })
})
