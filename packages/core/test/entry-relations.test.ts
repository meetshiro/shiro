import { describe, expect, it } from 'vitest'
import {
  archetypesOf,
  archetypeSuggestions,
  builtinTemplates,
  parseBookTemplate,
  parseItemTemplate,
  relationAnswer,
  retemplate,
  withBase,
  type BookTemplate,
  type EntryTemplate,
  type ItemTemplate,
} from '../src'

const items = (lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') =>
  builtinTemplates(lang).filter((x) => x.kind !== 'book') as unknown as ItemTemplate[]
const entries = (lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') =>
  items(lang).filter((x): x is EntryTemplate => x.kind === 'entry')

// Who an entry is to the cast (docs/templates, "Scene, entry and note templates"): an entry
// template's `relation`, an archetype's name, and a book template's cast `relations` and `spark`.

const parse = (front: string, id = 'the-ex') =>
  parseItemTemplate(`---\ntemplate: entry\nname: The ex\nkind: character\n${front}---\n`, id)

describe('an entry template’s relation', () => {
  it('reads its label, its question and the prompts that name the one chosen', () => {
    const r = parse(
      [
        'relation:',
        "  label: 'ex of'",
        "  ask: 'Whose ex?'",
        "  prompts: { role: 'How did it end with {{to}}?' }",
        'fields:',
        "  role: 'Whose ex, and how did it end?'",
        '',
      ].join('\n'),
    )
    expect(r.problems).toEqual([])
    expect((r.template as EntryTemplate).relation).toEqual({
      label: 'ex of',
      ask: 'Whose ex?',
      both: false,
      prompts: { role: 'How did it end with {{to}}?' },
    })
  })

  it('says what is wrong with one', () => {
    expect(parse("relation: 'ex of'\n").problems.join(' ')).toMatch(/`relation` needs a `label`/)
    expect(
      parse(
        "relation: { label: 'ex of', ask: 'Whose?', prompts: { role: '{{nope}}' } }\n",
      ).problems.join(' '),
    ).toMatch(/relation\.prompts: Only \{\{pov\}\}/)
    expect(parse("archetype: ''\n").problems.join(' ')).toMatch(/`archetype`/)
  })

  it('comes from the base, while the archetype’s name is the variant’s alone', () => {
    const all = items('en')
    const grumpy = all.find((x) => x.id === 'lead-grumpy') as EntryTemplate
    const lead = withBase(grumpy, all)
    expect(lead.archetype).toBe('Grumpy')
    expect(lead.relation?.label).toBe('love interest of')
    const base = all.find((x) => x.id === 'romance-lead') as EntryTemplate
    expect(base.archetype).toBeUndefined()
  })

  it('is in both languages for every built-in template that has one', () => {
    const en = entries('en')
    const fr = entries('fr')
    for (const t of en) {
      const f = fr.find((x) => x.id === t.id)!
      expect(!!f.relation, t.id).toBe(!!t.relation)
      expect(!!f.archetype, t.id).toBe(!!t.archetype)
      expect(Object.keys(f.relation?.prompts ?? {}), t.id).toEqual(
        Object.keys(t.relation?.prompts ?? {}),
      )
    }
  })
})

describe('a book template’s cast relations', () => {
  const book = (cast: string) =>
    parseBookTemplate(
      {
        'template.md': '---\ntemplate: book\nname: Mine\nfiction: true\n---\n',
        'binder.yaml': `cast:\n${cast}`,
      },
      'mine',
    )

  it('reads who each is to whom, and where the spark goes', () => {
    const r = book(
      [
        '  - { name: A, slot: cast.a, relations: [{ to: cast.b, kind: friend of }] }',
        '  - { name: B, slot: cast.b, spark: why }',
        '',
      ].join('\n'),
    )
    expect(r.problems).toEqual([])
    expect(r.template!.binder!.cast.map((c) => [c.relations, c.spark])).toEqual([
      [[{ to: 'cast.b', kind: 'friend of' }], undefined],
      [undefined, 'why'],
    ])
  })

  it('says what is wrong with them', () => {
    expect(book('  - { name: A, relations: friend }\n').problems.join(' ')).toMatch(
      /`relations` is a list/,
    )
    expect(book('  - { name: A, relations: [{ kind: friend of }] }\n').problems.join(' ')).toMatch(
      /needs `to`, a cast slot/,
    )
    expect(book("  - { name: A, spark: 'Why it matters' }\n").problems.join(' ')).toMatch(
      /`spark` names the field/,
    )
  })
})

describe('the helpers a new entry uses', () => {
  it('answers a relation: one to each chosen, and prompts that name them in the book’s language', () => {
    const ex = entries('en').find((x) => x.id === 'the-ex')!
    expect(relationAnswer(ex, ['Theo'])).toEqual({
      relations: [{ to: '[[Theo]]', kind: 'ex of' }],
      prompts: {
        role: 'How did it end with Theo?',
        truth: 'What do they know that Theo does not want said?',
      },
    })
    const audience = entries('fr').find((x) => x.id === 'the-audience')!
    expect(relationAnswer(audience, ['Nell', 'Théo'], { language: 'fr' }).relations).toEqual([
      { to: '[[Nell]]', kind: 'cible de' },
      { to: '[[Théo]]', kind: 'cible de' },
    ])
    const ex2 = entries('fr').find((x) => x.id === 'the-ex')!
    expect(relationAnswer(ex2, ['Nell', 'Théo'], { language: 'fr' }).prompts.role).toBe(
      'Comment cela s’est-il fini avec Nell et Théo ?',
    )
    expect(relationAnswer(ex, [])).toEqual({ relations: [], prompts: {} })
  })

  it('finds an archetype’s wounds and lies in the book template that names it', () => {
    const romance = builtinTemplates('en').find((x) => x.id === 'romance') as BookTemplate
    const s = archetypeSuggestions(romance, 'lead-grumpy')
    expect(s.wound).toContain('Opened up once, and was laughed at for it.')
    expect(s.lie).toContain('People leave. Count only on yourself.')
    expect(archetypeSuggestions(romance, 'best-friend')).toEqual({})
    expect(archetypeSuggestions(null, 'lead-grumpy')).toEqual({})
  })

  it('swaps an archetype: the prompts of empty fields change, what is written stays', () => {
    const all = items('en')
    const grumpy = entries('en').find((x) => x.id === 'lead-grumpy')!
    const sunshine = entries('en').find((x) => x.id === 'lead-sunshine')!
    expect(archetypesOf(grumpy, all).map((x) => x.id)).toEqual(
      expect.arrayContaining(['romance-lead', 'lead-grumpy', 'lead-sunshine']),
    )
    const data = {
      template: 'lead-grumpy',
      wound: 'Laughed at once.',
      mask: '',
      prompts: { wound: 'Who let them down?', mask: 'How does the grump keep everyone away?' },
    }
    const patch = retemplate(data, sunshine, all)
    expect(patch.template).toBe('lead-sunshine')
    const prompts = patch.prompts as Record<string, string>
    expect(prompts.mask).toBe('When do they smile hardest?')
    expect(prompts.wound).toBe('Who let them down?')
    expect('wound' in patch).toBe(false)
    expect(patch.lie).toBe('')
  })
})
