import { describe, expect, it } from 'vitest'
import {
  addFromTemplate,
  addTemplateProperties,
  bookTemplateFiles,
  builtinTemplates,
  customKindOf,
  entryFromTemplate,
  fieldData,
  fieldsOf,
  MemoryFs,
  parseBookTemplate,
  parseItemTemplate,
  readCustomKinds,
  readFieldDefs,
  templateAdditions,
  templateGroups,
  Vault,
  World,
  type AvailableTemplate,
  type BookTemplate,
  type EntryTemplate,
} from '../src'
import { bookFrom, everything, nothing, words } from './fixtures/save-template'

// Typed fields, and kinds of the writer's own (docs/templates/README.md, “Fields and properties”):
// an entry template's field can be a property of the book on its kind, a book template can bring
// kinds of its own, and Fantasy's Magic and Faction, Science fiction's Technology and Faction, are
// kinds.

const entry = (fields: string, kind = 'character', id = 'rival') =>
  parseItemTemplate(`---\ntemplate: entry\nname: Rival\nkind: ${kind}\nfields:\n${fields}---\n`, id)

/** A book template's files: `template.md` and whatever else is given. */
const book = (
  files: Record<string, string>,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
) => {
  const r = parseBookTemplate(
    { 'template.md': '---\ntemplate: book\nname: Guilds\n---\n', ...files },
    'guilds',
    lang,
  )
  return r
}

const GUILD = [
  '---',
  'name: Guild',
  'icon: users',
  'properties:',
  '  leader: { type: entry, kinds: [character], name: Led by }',
  '  rivals: { type: entries, kinds: [guild] }',
  '  motto: { type: text, long: true }',
  '---',
  '',
].join('\n')
const GUILD_FR = GUILD.replace('name: Guild', 'name: Guilde').replace('Led by', 'Dirigée par')
const MASTER = [
  '---',
  'template: entry',
  'name: Guild master',
  'kind: guild',
  'fields:',
  "  motto: 'What do they swear by?'",
  "  dues: { type: number, name: Dues, prompt: 'What does it cost to join?' }",
  '---',
  '',
].join('\n')

async function blank(language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') {
  return Vault.create(new MemoryFs(), { title: 'High Water', type: 'novel', language })
}

describe('typed fields in an entry template', () => {
  it('bring their help, on one line, and refuse help that is not text', () => {
    const r = entry("  charm: { type: rating, help: '  1, cold;   5, magnetic ' }\n")
    expect(r.problems).toEqual([])
    const f = (r.template as EntryTemplate).fields[0]!
    expect(f.property).toMatchObject({ key: 'charm', help: '1, cold; 5, magnetic' })
    expect(entry('  charm: { type: rating, help: [x] }\n').problems.join()).toMatch(/help/)
  })
  it('reads each type a property has, as the property it becomes on the kind', () => {
    const r = entry(
      [
        "  wound: 'Who let them down?'",
        "  past: { type: text, long: true, prompt: 'What happened before page one?' }",
        "  age: { type: number, name: Age, prompt: 'How old at the start?' }",
        '  charm: { type: rating }',
        '  mood: { type: list, options: [calm, wild] }',
        '  sworn: { type: checkbox }',
        '  born: { type: date }',
        '  allegiance: { type: entry, kinds: [group, guild] }',
        '  friends: { type: entries, kinds: [character] }',
        '  traits: { type: tags, options: [brave] }',
        '  scars: { type: tags }',
        '',
      ].join('\n'),
    )
    expect(r.problems).toEqual([])
    const t = r.template as EntryTemplate
    expect(t.fields[0]).toEqual({ key: 'wound', prompt: 'Who let them down?' })
    const props = Object.fromEntries(t.fields.flatMap((f) => (f.property ? [[f.key, f]] : [])))
    expect(props.past).toEqual({
      key: 'past',
      prompt: 'What happened before page one?',
      property: { key: 'past', name: 'Past', type: 'text', long: true, on: ['character'] },
    })
    expect(props.age!.property).toEqual({
      key: 'age',
      name: 'Age',
      type: 'number',
      on: ['character'],
    })
    expect(props.mood!.property!.options).toEqual(['calm', 'wild'])
    expect(props.allegiance!.property!.kinds).toEqual(['group', 'guild'])
    expect(props.scars!.property).toMatchObject({ type: 'tags', options: [] })
    expect(Object.values(props).map((f) => f.property!.type)).toEqual([
      'text',
      'number',
      'rating',
      'list',
      'checkbox',
      'date',
      'entry',
      'entries',
      'tags',
      'tags',
    ])
  })

  it('refuses a wrong type, a list with no options, an unknown key, or a key out of its type', () => {
    for (const [line, says] of [
      ['  x: { type: story-time }', 'needs a `type`'],
      ['  x: { type: long-text }', 'needs a `type`'],
      ["  x: { prompt: 'No type?' }", 'needs a `type`'],
      ['  x: { type: list }', 'a list with no `options`'],
      ['  x: { type: list, options: [] }', 'a list with no `options`'],
      ['  x: { type: text, colour: red }', '"colour", which is not one of'],
      ['  x: { type: number, long: true }', '`long: true` only on a text field'],
      ['  x: { type: number, options: [a] }', 'only a list or tags field has'],
      ['  x: { type: text, kinds: [character] }', 'only an entry or entries field has'],
      ['  x: { type: entry, kinds: [Not a kind] }', 'which is not a kind'],
      ['  pov: { type: text }', 'a key Shiro keeps for itself'],
      ['  x: { type: text, prompt: [a] }', '`prompt` that is not text'],
      ['  x: [a, b]', 'a prompt, or a typed field'],
    ] as const) {
      const r = entry(`${line}\n`)
      expect(r.problems.join('\n'), line).toContain(says)
    }
  })

  it('takes a kind of the book’s own by its id, and refuses one that is no id', () => {
    const own = entry("  motto: 'Why?'\n", 'guild', 'master')
    expect(own.problems).toEqual([])
    expect((own.template as EntryTemplate).entryKind).toBe('guild')
    expect(entry("  motto: 'Why?'\n", 'Guild Hall').problems.join()).toContain('needs a `kind`')
    // Shiro's kinds are never a kind of the book's own.
    expect(book({ 'kinds/place.md': GUILD }).problems.join()).toContain("is not a kind's id")
  })

  it('reads `long` on a book’s property, and keeps it only on text', () => {
    const [a, b] = readFieldDefs([
      { key: 'past', name: 'Past', type: 'text', long: true, on: ['character'] },
      { key: 'age', name: 'Age', type: 'number', long: true },
    ])
    expect(a!.long).toBe(true)
    expect(fieldData(a!).long).toBe(true)
    expect(b!.long).toBeUndefined()
  })
})

describe('a typed field becomes a property of the book', () => {
  const tpl = () =>
    entry(
      [
        "  wound: 'Who let them down?'",
        "  age: { type: number, name: Age, prompt: 'How old at the start, {{title}}?' }",
        "  past: { type: text, long: true, prompt: 'What happened before page one?' }",
        '',
      ].join('\n'),
    ).template as EntryTemplate

  it('on the kind, once, the first time the template is used, never replacing the book’s', async () => {
    const v = await blank()
    await v.saveProject({
      fields: [{ key: 'past', name: 'Backstory', type: 'list', options: ['dark'], on: ['place'] }],
    })
    expect(await addTemplateProperties(v, [tpl()])).toEqual(['age', 'past'])
    expect(await addTemplateProperties(v, [tpl()])).toEqual([])
    const all = fieldsOf(v, 'all')
    expect(all.map((f) => f.key)).toEqual(['past', 'age'])
    expect(all[1]).toMatchObject({ name: 'Age', type: 'number', on: ['character'] })
    // The book's own property of that key keeps its name and type, and shows on the template's
    // kind too (docs/templates/README.md, “Fields and properties”).
    expect(all[0]).toMatchObject({ name: 'Backstory', type: 'list', on: ['place', 'character'] })
    expect(fieldsOf(v, 'character').map((f) => f.key)).toEqual(['past', 'age'])
  })

  it('gives an entry made from it the prompts, typed fields among them, and no value', () => {
    const made = entryFromTemplate(tpl(), { values: { title: 'Nell' } })
    expect(made.kind).toBe('character')
    expect(made.data).toEqual({
      wound: '',
      prompts: {
        wound: 'Who let them down?',
        age: 'How old at the start, Nell?',
        past: 'What happened before page one?',
      },
      // Which template it came from, for its kind line and sentence.
      template: 'rival',
    })
  })

  it('in a book made from a book template that carries it, at once', async () => {
    const r = book({
      'entries/rival.md': `---\ntemplate: entry\nname: Rival\nkind: character\nfields:\n  age: { type: number, prompt: 'How old?' }\n---\n`,
    })
    expect(r.problems).toEqual([])
    const v = await bookFrom(r.template!)
    expect(fieldsOf(v, 'character')).toEqual([
      { key: 'age', name: 'Age', type: 'number', on: ['character'] },
    ])
  })
})

describe('kinds a book template brings', () => {
  const guilds = (lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') =>
    book(
      {
        'kinds/guild.md': GUILD,
        'kinds/guild.fr.md': GUILD_FR,
        'entries/guild-master.md': MASTER,
        'binder.yaml':
          "cast:\n  - { name: 'The Weavers', template: guild-master, slot: cast.guild-1 }\n",
        'template.md':
          '---\ntemplate: book\nname: Guilds\ndefaults:\n  entry:\n    guild: guild-master\n---\n',
      },
      lang,
    )

  it('are read in the book’s language, with their properties on them', () => {
    const r = guilds('fr')
    expect(r.problems).toEqual([])
    expect(r.template!.kinds).toEqual([
      {
        id: 'guild',
        name: 'Guilde',
        icon: 'users',
        properties: [
          {
            key: 'leader',
            name: 'Dirigée par',
            type: 'entry',
            kinds: ['character'],
            on: ['guild'],
          },
          { key: 'rivals', name: 'Rivals', type: 'entries', kinds: ['guild'], on: ['guild'] },
          { key: 'motto', name: 'Motto', type: 'text', long: true, on: ['guild'] },
        ],
      },
    ])
  })

  it('refuse a kind file with a problem, and an entry template or default of a kind none brings', () => {
    expect(book({ 'kinds/guild.md': '---\nicon: users\ncolour: red\n---\n' }).problems).toEqual([
      'kinds/guild.md: "colour" is not one of name, icon, properties',
      'kinds/guild.md: Front matter needs a `name`',
    ])
    const lacking = book({
      'entries/guild-master.md': MASTER,
      'template.md':
        '---\ntemplate: book\nname: Guilds\ndefaults:\n  entry:\n    guild: null\n---\n',
    })
    expect(lacking.problems).toEqual([
      `entries/guild-master.md: "kind: guild" is none of Shiro's kinds, and not in kinds/`,
      `template.md: "guild" in \`defaults\` entry is none of Shiro's kinds, and not in kinds/`,
    ])
  })

  it('go to the book’s .shiro/kinds and its properties, and its entries are of the kind', async () => {
    const v = await bookFrom(guilds('fr').template!, {}, 'fr')
    expect(await readCustomKinds(v.fs)).toEqual([{ id: 'guild', name: 'Guilde', icon: 'users' }])
    expect(fieldsOf(v, 'guild').map((f) => [f.key, f.name])).toEqual([
      ['leader', 'Dirigée par'],
      ['rivals', 'Rivals'],
      ['motto', 'Motto'],
      ['dues', 'Dues'],
    ])
    const world = await World.open(v.fs, 'World')
    const weavers = world.find('The Weavers')!
    expect(customKindOf(weavers, await readCustomKinds(v.fs))?.id).toBe('guild')
    expect(weavers.folder).toBe('Guilde')
    expect(weavers.data.prompts).toEqual({
      motto: 'What do they swear by?',
      dues: 'What does it cost to join?',
    })
  })

  it('are offered by Add from a template to a book that lacks them, and never replace its own', async () => {
    const v = await blank()
    const t = guilds().template!
    const add = await templateAdditions(v, t)
    expect(add.kinds.map((k) => k.id)).toEqual(['guild'])
    expect(add.fields.map((f) => f.key)).toEqual(['leader', 'rivals', 'motto', 'dues'])
    await addFromTemplate(v, { template: t })
    expect((await readCustomKinds(v.fs)).map((k) => k.name)).toEqual(['Guild'])
    expect((await templateAdditions(v, t)).kinds).toEqual([])
    // A kind of that id the writer has stays theirs.
    const w = await blank()
    await w.fs.mkdir('.shiro/kinds')
    await w.fs.write('.shiro/kinds/guild.md', '---\nname: Houses\n---\n')
    await addFromTemplate(w, { template: t })
    expect(await readCustomKinds(w.fs)).toEqual([{ id: 'guild', name: 'Houses' }])
  })

  it('a template of a kind the book lacks is offered nowhere in it', async () => {
    const master = {
      ...(parseItemTemplate(MASTER, 'guild-master').template as EntryTemplate),
      where: 'builtin',
    } as AvailableTemplate<EntryTemplate>
    const groups = templateGroups<EntryTemplate>([master], {
      kind: 'entry',
      genre: null,
      entryKind: 'character',
    })
    expect([...groups.book, ...groups.more, ...groups.elsewhere]).toEqual([])
  })

  it('round-trip through Save project as template, typed fields and all', async () => {
    const v = await bookFrom(guilds().template!)
    await v.fs.write('.shiro/kinds/guild.md', '---\nname: Weavers’ guild\nicon: users\n---\n')
    const { files } = await bookTemplateFiles(
      v,
      { id: 'saved', name: 'Saved' },
      { ...nothing, templates: true, kinds: true, fields: true },
      words,
    )
    expect(Object.keys(files).filter((p) => p.startsWith('kinds/'))).toEqual(['kinds/guild.md'])
    const r = parseBookTemplate(files, 'saved')
    expect(r.problems).toEqual([])
    const next = await bookFrom(r.template!)
    expect(await readCustomKinds(next.fs)).toEqual([
      { id: 'guild', name: 'Weavers’ guild', icon: 'users' },
    ])
    expect(fieldsOf(next, 'all')).toEqual(fieldsOf(v, 'all'))
    expect(next.project.template_defaults).toEqual({ entry: { guild: 'guild-master' } })
    // Without its kinds, the template of the kind and its default stay behind.
    const bare = await bookTemplateFiles(
      v,
      { id: 'saved', name: 'Saved' },
      { ...everything, setup: false, kinds: false },
      words,
    )
    expect(parseBookTemplate(bare.files, 'saved').problems).toEqual([])
    expect(Object.keys(bare.files).some((p) => p.includes('guild-master'))).toBe(false)
  })
})

describe('Fantasy and Science fiction', () => {
  const genre = (id: string, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') =>
    builtinTemplates(lang).find((t) => t.id === id) as BookTemplate

  it('bring Magic, Faction and Technology as kinds, their entries of them, the answers in Magic', async () => {
    const v = await bookFrom(genre('fantasy'), {
      rule: 'Singers call fire.',
      price: 'Each song takes a memory.',
    })
    const kinds = await readCustomKinds(v.fs)
    expect(kinds).toEqual([
      { id: 'faction', name: 'Faction', icon: 'users' },
      { id: 'magic', name: 'Magic', icon: 'gem' },
    ])
    const world = await World.open(v.fs, 'World')
    const magic = world.list().find((e) => e.data.slot === 'cast.magic')!
    expect(customKindOf(magic, kinds)?.id).toBe('magic')
    expect(magic.folder).toBe('Magic')
    expect(magic.data).toMatchObject({
      rule: 'Singers call fire.',
      costs: 'Each song takes a memory.',
    })
    const faction = world.list().find((e) => e.data.slot === 'cast.faction-1')!
    expect(customKindOf(faction, kinds)?.id).toBe('faction')
    expect(fieldsOf(v, 'faction').map((f) => [f.key, f.type, f.kinds])).toEqual([
      ['purpose', 'text', undefined],
      ['leader', 'entry', ['character']],
      ['members', 'entries', ['character']],
      ['allies', 'entries', ['faction']],
      ['enemies', 'entries', ['faction']],
    ])
    expect(fieldsOf(v, 'magic').find((f) => f.key === 'costs')).toMatchObject({ long: true })
    expect(v.project.template_defaults).toMatchObject({
      entry: { faction: 'faction', magic: 'magic' },
    })
    const fr = await bookFrom(genre('science-fiction', 'fr'), {}, 'fr')
    expect((await readCustomKinds(fr.fs)).map((k) => k.name)).toEqual(['Faction', 'Technologie'])
  })
})
