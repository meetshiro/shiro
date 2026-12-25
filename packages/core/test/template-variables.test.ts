import { describe, expect, it } from 'vitest'
import {
  addFromTemplate,
  applyBookTemplate,
  bookVariables,
  builtinTemplates,
  castBySlot,
  entryFromTemplate,
  fillNames,
  fillVariables,
  formatTemplateDate,
  keywordsFor,
  MemoryFs,
  newSceneVariables,
  parseBookTemplate,
  parseItemTemplate,
  sceneFromTemplate,
  sceneKeeps,
  statusesFor,
  TEMPLATE_VARIABLES,
  templateSource,
  templateStructures,
  templateText,
  Vault,
  World,
  type BookTemplate,
  type EntryTemplate,
  type ItemTemplate,
  type TextTemplate,
} from '../src'
import { tipText } from './fixtures/save-template'
import { penOf } from './fixtures/book'

// Template variables and scene templates' metadata (docs/templates/README.md, “Variables” and
// “Scene, entry and note templates”).

const today = new Date(2026, 10, 13)
const starter = { chapter: 'Chapter 1', scene: 'Scene 1' }
const newBook = (language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') =>
  Vault.create(new MemoryFs(), { title: 'Low Water', type: 'novel', language })
const item = (text: string, id = 'x') => parseItemTemplate(text, id)
const scene = (head: string, body = '') =>
  `---\ntemplate: scene\nname: Arrival\n${head}---\n\n${body}\n`
const romance = () => builtinTemplates('en').find((t) => t.id === 'romance') as BookTemplate
const library = () => builtinTemplates('en').filter((t) => t.kind !== 'book') as ItemTemplate[]

/** Romance carrying `own` before the subtemplates it resolved: its own folder's, which win. */
const romanceWith = (own: ItemTemplate[]): BookTemplate => {
  const t = romance()
  return { ...t, templates: [...own, ...t.templates] }
}

/** A Romance with two leads in turn, as New project makes it. */
async function romanceBook(
  own: ItemTemplate[] = [],
  start: 'beats' | 'chapters' = 'beats',
  available: ItemTemplate[] = library(),
) {
  const v = await Vault.create(new MemoryFs(), {
    title: 'Sugar Rush',
    book: { genre: 'romance', fiction: true, shape: 'book', format: 'prose' },
    language: 'en',
  })
  const t = romanceWith(own)
  await applyBookTemplate(v, {
    template: t,
    book: templateStructures(t, 'en').book,
    scene: null,
    target: t.target,
    start,
    starter,
    available,
    answers: { pov: 'two' },
  })
  return v
}

describe('the variables of a template', () => {
  const all =
    'Title {{title}}. Book {{book.title}}. By {{author}}. On {{date}}. Lead {{cast.lead-1}}.'

  it('are the table’s, each known in its kinds of template', () => {
    expect(TEMPLATE_VARIABLES.map((v) => [v.name, v.in.join(' ')])).toEqual([
      ['pov', 'scene chapter'],
      ['synopsis', 'scene'],
      ['title', 'scene chapter note entry'],
      ['chapter', 'scene chapter'],
      ['book.title', 'scene chapter note entry'],
      ['author', 'scene chapter note entry'],
      ['date', 'scene chapter note entry'],
      ['cast', 'scene chapter note entry'],
    ])
    const sceneOnly = '{{pov}} {{synopsis}} {{chapter}}'
    expect(item(scene('', `> ${all} {{date:D MMMM YYYY}} ${sceneOnly}`)).problems).toEqual([])
    for (const kind of ['note', 'entry']) {
      const head = `---\ntemplate: ${kind}\nname: N\n${kind === 'entry' ? 'kind: character\n' : ''}---\n\n`
      expect(item(`${head}> ${all} {{date:YYYY}}\n`).problems).toEqual([])
      expect(item(`${head}> {{pov}} {{synopsis}} {{chapter}}\n`).problems).toEqual([
        `{{pov}} is filled in a new scene or chapter only, not in ${kind === 'entry' ? 'an entry' : 'a note'}`,
        `{{synopsis}} is filled in a new scene only, not in ${kind === 'entry' ? 'an entry' : 'a note'}`,
        `{{chapter}} is filled in a new scene or chapter only, not in ${kind === 'entry' ? 'an entry' : 'a note'}`,
      ])
    }
  })

  it('still refuses one Shiro does not know, and a format on any but the date', () => {
    const only =
      'Only {{pov}}, {{synopsis}}, {{title}}, {{chapter}}, {{book.title}}, {{author}}, {{date}} and {{cast.<slot>}} can be used in a template'
    expect(item(scene('', '> {{reader}}')).problems).toEqual([only])
    expect(item(scene('', '> {{book.author}}')).problems).toEqual([only])
    expect(item(scene('', '> {{cast}}')).problems).toEqual([only])
    expect(item(scene('', '> {{cast.Lead_1}}')).problems).toEqual([only])
    expect(item(scene('', '> {{title:upper}}')).problems).toEqual([
      '{{title}} takes no format: only {{date}} does, as {{date:D MMMM YYYY}}',
    ])
    // A scene template's synopsis and an entry template's prompts are checked as its text is.
    expect(item(scene("synopsis: '{{reader}} arrives.'\n")).problems).toEqual([only])
    expect(
      item('---\ntemplate: entry\nname: R\nkind: character\nfields:\n  wants: "{{pov}}?"\n---\n')
        .problems,
    ).toEqual(['{{pov}} is filled in a new scene or chapter only, not in an entry'])
  })

  it('writes the date in the book’s language, with and without a format', () => {
    expect(fillVariables('{{date}}', { today, language: 'en' })).toBe('13 November 2026')
    expect(fillVariables('{{date}}', { today, language: 'fr' })).toBe('13 novembre 2026')
    expect(fillVariables('{{ date: dddd D MMMM YYYY }}', { today, language: 'en' })).toBe(
      'Friday 13 November 2026',
    )
    expect(fillVariables('{{date:dddd D MMMM YYYY}}', { today, language: 'fr' })).toBe(
      'vendredi 13 novembre 2026',
    )
    expect(fillVariables('{{date:DD/MM/YY}}', { today, language: 'fr' })).toBe('13/11/26')
    expect(formatTemplateDate(new Date(2026, 0, 1), 'D MMMM', 'fr')).toBe('1er janvier')
    expect(formatTemplateDate(new Date(2026, 0, 1), 'MMM D, YYYY', 'en')).toBe('Jan 1, 2026')
  })

  it('fills every variable in a new scene, and leaves one with no value empty', async () => {
    const v = await romanceBook()
    await v.saveProject({ publish: { penName: penOf('Mara Vell') } })
    const t = item(
      scene(
        '',
        '{{title}} in {{chapter}} of {{book.title}} by {{author}}, {{date}}: {{pov}} and {{cast.lead-2}}{{cast.rival}}.',
      ),
    ).template as TextTemplate
    const chapter = v.outline().chapters[1]!
    const vars = await newSceneVariables(v, chapter.id, { title: 'Arrival', today })
    expect(templateText(t, vars)).toBe(
      `Arrival in ${chapter.title} of Sugar Rush by Mara Vell, 13 November 2026: Lead 2 and Lead 2.\n`,
    )
  })

  it('fills a note’s and an entry’s, and an entry field’s prompt', async () => {
    const v = await romanceBook()
    const note = item(
      '---\ntemplate: note\nname: Diary\n---\n\n> {{title}}, {{book.title}}, {{date:YYYY}}: {{cast.lead-1}}?\n',
    ).template as TextTemplate
    expect(templateText(note, await bookVariables(v, { title: 'Diary', today }))).toBe(
      '%%? Diary, Sugar Rush, 2026: Lead 1?%%\n',
    )
    const entry = item(
      '---\ntemplate: entry\nname: Rival\nkind: character\nfields:\n  wants: What does {{title}} want from {{cast.lead-1}}?\n---\n\n> Why {{book.title}}?\n',
    ).template as EntryTemplate
    const made = entryFromTemplate(entry, await bookVariables(v, { title: 'Theo', today }))
    expect(made.data.prompts).toEqual({
      wants: 'What does Theo want from Lead 1?',
      notes: 'Why Sugar Rush?',
    })
  })

  it('reads {{cast.lead-1}} as the lead is named now, and empty in a blank book', async () => {
    const v = await romanceBook()
    const w = await World.open(v.fs, 'World')
    await w.rename(w.list().find((e) => e.data.slot === 'cast.lead-1')!.id, 'Nell')
    const t = item(scene('', 'Dear {{cast.lead-1}},')).template as TextTemplate
    expect(templateText(t, await bookVariables(v, { world: w }))).toBe('Dear Nell,\n')
    const blank = await newBook()
    expect(templateText(t, await bookVariables(blank))).toBe('Dear ,\n')
    // The cards' names agree: a slot the cast does not have is empty, not left as written.
    expect(fillNames('{{cast.lead-1}} & {{cast.lead-2}}', await castBySlot(blank))).toBe(' & ')
    expect(fillNames('{{cast.lead-1}}, {{title}}', new Map([['cast.lead-1', 'Nell']]))).toBe(
      'Nell, {{title}}',
    )
  })
})

describe('a scene template’s metadata', () => {
  const meetCute = scene(
    `synopsis: '{{cast.lead-1}} and {{cast.lead-2}} meet, and it goes wrong.'
pov: cast.lead-2
label: Romance
status: To write
keywords: [First meeting, storm]
scene_structure: goal-conflict-outcome
target: 1500
values:
  tension: 2
  heat: 1
  chemistry: 7
  weather: Rain
plotlines: [The romance, '{{cast.lead-1}}', Nowhere]
field_defs:
  - { key: chemistry, name: Chemistry, type: rating }
`,
    '> Where are they, and why is {{pov}} there?',
  )

  it('is read from the front matter, and checked', () => {
    const r = item(meetCute, 'meet-cute')
    expect(r.problems).toEqual([])
    expect((r.template as TextTemplate).meta).toEqual({
      synopsis: '{{cast.lead-1}} and {{cast.lead-2}} meet, and it goes wrong.',
      pov: 'cast.lead-2',
      label: 'Romance',
      status: 'To write',
      keywords: ['First meeting', 'storm'],
      sceneStructure: 'goal-conflict-outcome',
      target: 1500,
      values: { tension: 2, heat: 1, chemistry: 7, weather: 'Rain' },
      plotlines: ['The romance', '{{cast.lead-1}}', 'Nowhere'],
      fieldDefs: [{ key: 'chemistry', name: 'Chemistry', type: 'rating' }],
    })
    expect(
      item(scene('pov: cast.Lead\ntarget: lots\nvalues: { pov: Mara }\nkeywords: storm\n'))
        .problems,
    ).toEqual([
      '"pov: cast.Lead" is not a cast slot: lowercase words, - and .',
      '`keywords` is a list',
      '`target` is a number of words',
      '"pov" in `values` is not a scene field\'s key',
    ])
  })

  it('makes a scene with it, reading the book as it is now', async () => {
    const v = await romanceBook()
    const w = await World.open(v.fs, 'World')
    await w.rename(w.list().find((e) => e.data.slot === 'cast.lead-2')!.id, 'Theo')
    const t = item(meetCute, 'meet-cute').template as TextTemplate
    const chapter = v.outline().chapters[0]!
    const made = await sceneFromTemplate(v, t, { parentId: chapter.id }, { world: w, today })
    expect(made.title).toBe('Arrival')
    expect(tipText(made.meta)).toBe('Where are they, and why is Theo there?')
    expect(made.meta).toEqual({
      pov: 'Theo',
      label: 'Romance',
      status: 'To write',
      keywords: ['First meeting', 'storm'],
      scene_structure: 'goal-conflict-outcome',
      target: 1500,
      plotlines: ['The romance', 'Lead 1'],
      tension: 2,
      heat: 1,
      chemistry: 7,
      // The template's line is the scene's aim, its synopsis; its prompts the plan's tips.
      synopsis: 'Lead 1 and Theo meet, and it goes wrong.',
      // As made, so Save project as template tells the template's aim from the writer's.
      brief: 'Lead 1 and Theo meet, and it goes wrong.',
      tips: [{ text: 'Where are they, and why is Theo there?' }],
      // The template it was made from, as a note keeps its own (docs/templates/README.md,
      // “Save project as template”).
      template: 'meet-cute',
    })
    expect(made.added).toEqual({
      labels: ['Romance'],
      statuses: ['To write'],
      keywords: ['First meeting', 'storm'],
      fields: ['chemistry'],
    })
    // A value for a field the book lacks and the template does not define: left out, and said.
    expect(made.skipped).toEqual({ fields: ['weather'], plotlines: ['Nowhere'] })
    expect(v.project.labels!.map((l) => l.name)).toContain('Romance')
    expect(statusesFor(v.project)).toContain('To write')
    expect(keywordsFor(v.project).map((k) => k.name)).toEqual(['First meeting', 'storm'])
    expect(v.project.fields!.find((f) => f.key === 'chemistry')).toEqual({
      key: 'chemistry',
      name: 'Chemistry',
      type: 'rating',
    })

    // Made: what the template sets wins over the Fields defaults, its line the scene's aim.
    const n = await v.createScene(chapter.id, made.title, undefined, made.body, made.meta)
    expect(n.meta.status).toBe('To write')
    expect(n.meta.synopsis).toBe('Lead 1 and Theo meet, and it goes wrong.')

    // A second scene from it adds nothing more to the book, whatever the case it is written in.
    const again = await sceneFromTemplate(
      v,
      { ...t, meta: { ...t.meta, label: 'romance', keywords: ['STORM'] } },
      { parentId: chapter.id },
      { world: w },
    )
    expect(again.added).toEqual({ labels: [], statuses: [], keywords: [], fields: [] })
    expect(again.meta.label).toBe('Romance')
    expect(again.meta.keywords).toEqual(['storm'])
    expect(v.project.labels!.filter((l) => l.name === 'Romance')).toHaveLength(1)
    expect(statusesFor(v.project).filter((s) => s === 'To write')).toHaveLength(1)
    expect(v.project.fields!.filter((f) => f.key === 'chemistry')).toHaveLength(1)
  })

  it('leaves the point of view to the writer when the book has no such lead', async () => {
    const v = await newBook()
    const chapter = await v.createFolder(v.manuscript.id, 'Chapter 1')
    const t = item(meetCute, 'meet-cute').template as TextTemplate
    const made = await sceneFromTemplate(v, t, { parentId: chapter.id })
    expect(made.meta).not.toHaveProperty('pov')
    expect(made.meta.synopsis).toBe('and meet, and it goes wrong.')
    expect(tipText(made.meta)).toBe('Where are they, and why is there?')
    // A name as written is a name.
    const named = await sceneFromTemplate(
      v,
      { ...t, meta: { pov: 'Mara' } },
      { parentId: chapter.id },
    )
    expect(named.meta.pov).toBe('Mara')
  })

  it('gives way to what the maker sets, and to the outline scene’s own keys', async () => {
    const v = await romanceBook()
    const t = item(meetCute, 'meet-cute').template as TextTemplate
    const chapter = v.outline().chapters[0]!
    const made = await sceneFromTemplate(v, t, {
      parentId: chapter.id,
      title: 'Meet cute',
      meta: { pov: 'Lead 1', label: 'Now', brief: 'The card’s text.', tension: 5 },
      plan: { label: 'Then', values: { heat: 3 } },
    })
    expect(made.meta.pov).toBe('Lead 1')
    expect(made.meta.label).toBe('Then')
    expect(made.meta.synopsis).toBe('The card’s text.')
    expect(made.meta.tension).toBe(5)
    expect(made.meta.heat).toBe(3)
    // The template's label was not used, so it was not added to the book.
    expect(made.added.labels).toEqual(['Then'])
    expect(tipText(made.meta)).toBe('Where are they, and why is Lead 1 there?')
  })
})

describe('scene templates at creation', () => {
  const arrival = `---
template: scene
name: Arrival
synopsis: 'Someone comes to {{book.title}}.'
pov: cast.lead
label: Arrivals
status: Planned
keywords: [Harbour]
target: 1200
values: { tension: 4 }
field_defs:
  - { key: tension, name: Tension, type: rating }
---

> Who sees {{pov}} first?
`
  const files = {
    'template.md': '---\ntemplate: book\nname: Harbour\nstart: chapters\n---\n',
    'binder.yaml': `chapters:
  - title: Chapter 1
    scenes:
      - { title: The ferry, template: arrival }
      - { title: The quay, template: arrival, pov: Anne, label: Departures, synopsis: She waits., values: { tension: 9 } }
cast:
  - { name: Joss, role: lead, slot: cast.lead }
`,
    'scenes/arrival.md': arrival,
  }

  it('gives a binder scene its template’s metadata, the outline’s own keys winning', async () => {
    const r = parseBookTemplate(files, 'harbour')
    expect(r.problems).toEqual([])
    expect(r.template!.binder!.folders[0]!.scenes[1]).toEqual({
      title: 'The quay',
      template: 'arrival',
      synopsis: 'She waits.',
      pov: 'Anne',
      label: 'Departures',
      values: { tension: 9 },
      // Its place in the binder (docs/templates/README.md, “Slots”).
      slot: 'binder.1.2',
    })
    const v = await newBook()
    await applyBookTemplate(v, {
      template: r.template!,
      book: null,
      scene: null,
      target: null,
      start: 'chapters',
      starter,
    })
    const [ferry, quay] = v.outline().chapters[0]!.children
    expect(ferry!.meta).toMatchObject({
      pov: 'Joss',
      label: 'Arrivals',
      status: 'Planned',
      keywords: ['Harbour'],
      target: 1200,
      tension: 4,
      synopsis: 'Someone comes to Low Water.',
    })
    expect(tipText(ferry!.meta)).toBe('Who sees Joss first?')
    expect(quay!.meta).toMatchObject({
      pov: 'Anne',
      label: 'Departures',
      status: 'Planned',
      tension: 9,
      synopsis: 'She waits.',
    })
    expect(tipText(quay!.meta)).toBe('Who sees Anne first?')
    // Each label once, the outline's and the template's.
    expect(v.project.labels!.map((l) => l.name)).toEqual(['Arrivals', 'Departures'])
    expect(v.project.fields!.map((f) => f.key)).toEqual(['tension'])
  })

  it('gives a beat card’s scene its template’s metadata, the card’s winning', async () => {
    const own = item(
      `---\ntemplate: scene\nname: Meet cute\nsynopsis: 'They meet.'\npov: cast.lead-2\nlabel: Romance\nstatus: To write\nvalues: { heat: 2 }\n---\n\n> Where, {{pov}}?\n`,
      'meet-cute',
    ).template!
    const v = await romanceBook([own])
    const s = v.scenes().find((n) => n.meta.slot === 'beat.meet-cute')!
    // The card's point of view by turns and its plotline win; the template gives the rest.
    expect(s.meta).toMatchObject({
      label: 'Romance',
      status: 'To write',
      heat: 2,
      synopsis: 'They meet.',
    })
    expect(s.meta.plotlines).toEqual(['The romance'])
    expect(tipText(v.node(s.id)!.meta)).toContain(`Where, ${s.meta.pov as string}?`)
    expect(v.project.labels!.filter((l) => l.name === 'Romance')).toHaveLength(1)
  })

  it('gives a card added by Set up again its template’s metadata too', async () => {
    const own = item(
      `---\ntemplate: scene\nname: First night\nlabel: Heat\nstatus: To write\n---\n\n> Whose night is it?\n`,
      'first-night',
    ).template!
    const t = romance()
    const { book } = templateStructures(t, 'en')
    const v = await Vault.create(new MemoryFs(), {
      title: 'Sugar Rush',
      book: { genre: 'romance', fiction: true, shape: 'book', format: 'prose' },
      language: 'en',
    })
    await applyBookTemplate(v, {
      template: t,
      book,
      scene: null,
      target: t.target,
      start: 'beats',
      starter,
      available: library(),
      answers: { heat: 'closed' },
    })
    expect(v.scenes().some((n) => n.meta.slot === 'beat.first-night')).toBe(false)
    await addFromTemplate(v, {
      template: { ...t, templates: [own, ...t.templates] },
      answers: { heat: 'open' },
      available: library(),
      book,
    })
    const s = v.scenes().find((n) => n.meta.slot === 'beat.first-night')!
    expect(s.meta).toMatchObject({ label: 'Heat', status: 'To write' })
    expect(tipText(v.node(s.id)!.meta)).toContain('Whose night is it?')
  })
})

describe('Save as template on a scene', () => {
  const fields = [
    { key: 'tension', name: 'Tension', type: 'rating' as const },
    { key: 'weather', name: 'Weather', type: 'text' as const },
  ]
  const meta = {
    label: 'Romance',
    status: 'First draft',
    keywords: ['Storm'],
    scene_structure: 'goal-conflict-outcome',
    target: 1800,
    tension: 6,
    pov: 'Mara',
    synopsis: 'Mara meets Theo at the bakery.',
  }
  const body = '## The bakery\n\nMara pushed the door open.\n'

  it('lists what it can keep, the synopsis unticked', () => {
    expect(sceneKeeps({ meta, fields })).toEqual([
      { key: 'label', value: 'Romance', on: true },
      { key: 'status', value: 'First draft', on: true },
      { key: 'keywords', value: 'Storm', on: true },
      { key: 'scene_structure', value: 'goal-conflict-outcome', on: true },
      { key: 'target', value: '1800', on: true },
      { key: 'values', value: 'Tension', on: true },
      { key: 'synopsis', value: 'Mara meets Theo at the bakery.', on: false },
    ])
  })

  it('round-trips the metadata, without the synopsis or the text', async () => {
    const keep = sceneKeeps({ meta, fields })
      .filter((k) => k.on)
      .map((k) => k.key)
    const text = templateSource({
      kind: 'scene',
      name: 'Bakery',
      body,
      scene: { meta, fields, keep },
    })
    // Never the synopsis nor the point of view; the text only as prompts, as before.
    expect(text).not.toContain('meets Theo')
    expect(text).not.toContain('pov')
    const t = item(text, 'bakery').template as TextTemplate
    expect(t.body).toBe('## The bakery\n\n> Mara pushed the door open.')
    expect(t.meta).toEqual({
      label: 'Romance',
      status: 'First draft',
      keywords: ['Storm'],
      sceneStructure: 'goal-conflict-outcome',
      target: 1800,
      values: { tension: 6 },
      fieldDefs: [{ key: 'tension', name: 'Tension', type: 'rating' }],
    })
    // In another book, which lacks the field: it comes with the template.
    const other = await newBook()
    const chapter = await other.createFolder(other.manuscript.id, 'Chapter 1')
    const made = await sceneFromTemplate(other, t, { parentId: chapter.id })
    expect(made.meta).toMatchObject({ label: 'Romance', status: 'First draft', tension: 6 })
    expect(made.meta).not.toHaveProperty('pov')
    expect(made.meta).not.toHaveProperty('brief')
    expect(made.added.fields).toEqual(['tension'])

    // Ticked, the synopsis comes back as the next scene's prompt; nothing ticked, nothing kept.
    const withSynopsis = item(
      templateSource({
        kind: 'scene',
        name: 'Bakery',
        body,
        scene: { meta, fields, keep: ['synopsis'] },
      }),
      'bakery',
    ).template as TextTemplate
    expect(withSynopsis.meta).toEqual({ synopsis: 'Mara meets Theo at the bakery.' })
    expect(
      (
        item(
          templateSource({
            kind: 'scene',
            name: 'Bakery',
            body,
            scene: { meta, fields, keep: [] },
          }),
          'bakery',
        ).template as TextTemplate
      ).meta,
    ).toBeUndefined()
  })
})
