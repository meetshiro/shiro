import { describe, expect, it } from 'vitest'
import {
  MemoryFs,
  Vault,
  World,
  addFromTemplate,
  isCardSlot,
  builtinTemplates,
  beatCards,
  setupOf,
  outlineSize,
  parseBookTemplate,
  readCast,
  sceneTension,
  tropesFor,
  templateStructures,
  type BookTemplate,
} from '../src'
import { tipText } from './fixtures/save-template'
import { BUILTIN_TEMPLATE_FILES } from '../src/templates/builtin-templates'

// The Romance genre template (docs/templates, "Beat cards"): questions on a setup screen, a trope deck, four
// lanes, cards as scenes in chapters of two or three, archetypes of the leads, and what the book keeps of its answers.

const starter = { chapter: 'Chapter 1', scene: 'Scene 1' }
const romance = (lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') =>
  builtinTemplates(lang).find((t) => t.id === 'romance') as BookTemplate

const answers = {
  premise: 'A wedding baker fakes a romance with the grumpy rival next door.',
  'lead-1': 'Nell',
  'lead-1-type': 'sunshine',
  'lead-1-wound': 'Left at the altar.',
  'lead-2': 'Theo',
  'lead-2-type': 'grumpy',
  together: 'competition',
  outside: 'A bakery contest neither can lose.',
  tropes: 'fake-dating,slow-burn',
  heat: 'open',
}

async function make(
  a: Record<string, string>,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
) {
  return Vault.create(new MemoryFs(), {
    title: 'Sugar Rush',
    book: { genre: 'romance', fiction: true, shape: 'book', format: 'prose' },
    language,
    start: true,
    starter,
    setup: { answers: a },
  })
}

describe('the romance genre template', () => {
  it('asks its questions in steps, and offers the genre’s tropes in both languages', () => {
    for (const lang of ['en', 'fr'] as const) {
      const t = romance(lang)
      expect(t.steps.map((s) => s.id)).toEqual([
        'story',
        'leads',
        'together',
        'tropes',
        'heat',
        'shape',
      ])
      expect(t.ask.every((q) => q.step)).toBe(true)
      const tropes = t.ask.find((q) => q.type === 'tropes')!
      expect(tropes.choices.length).toBeGreaterThanOrEqual(15)
      // The same tropes, with the same cards, in English and French.
      const ids = (l: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') =>
        tropesFor('romance', l).map((x) => `${x.id}:${(x.beats ?? []).map((b) => b.id).join('+')}`)
      expect(ids(lang).sort()).toEqual(ids('en').sort())
    }
    // Every trope file reads, and has its French version.
    for (const path of Object.keys(BUILTIN_TEMPLATE_FILES).filter((p) =>
      /^tropes\/[^.]+\.md$/.test(p),
    ))
      expect(BUILTIN_TEMPLATE_FILES[path.replace(/\.md$/, '.fr.md')], path).toBeDefined()
  })

  it('starts on beat cards: chapters of two or three scenes, in four lanes, named after the leads', async () => {
    const v = await make(answers)
    const scenes = v.scenes()
    const titles = scenes.map((s) => s.title)
    // Every scene a card's: two or three to a chapter, one point of view to each.
    const chapters = v.outline().chapters
    expect(chapters.length).toBeGreaterThanOrEqual(20)
    expect(chapters.length).toBeLessThanOrEqual(26)
    for (const c of chapters) {
      expect(c.children.length).toBeGreaterThanOrEqual(2)
      expect(c.children.length).toBeLessThanOrEqual(3)
      expect(new Set(c.children.map((s) => s.meta.pov)).size).toBe(1)
    }
    expect(chapters.map((c) => c.children[0]!.meta.pov).slice(0, 4)).toEqual([
      'Nell',
      'Theo',
      'Nell',
      'Theo',
    ])
    // A key beat comes as a little sequence in its chapter, and every scene is a card's.
    const meet = chapters.find((c) => c.children.some((s) => s.title === 'Meet cute'))!
    expect(meet.children.map((s) => s.title)).toEqual([
      'Before they meet',
      'Meet cute',
      'Replaying it',
    ])
    expect(meet.children[0]!.meta).toMatchObject({
      plotlines: ['The romance'],
      structure_beat: 'Meet cute',
      synopsis:
        'One of them on an ordinary day, already a little off balance, heading for the other without knowing.',
    })
    // A scene of the card's sequence has a slot of its own (docs/templates/README.md, “Slots”).
    expect(meet.children[0]!.meta.slot).toBe('beat.meet-cute.before-1')
    expect(scenes.some((s) => /^Scene \d$/.test(s.title))).toBe(false)
    // Romancing the Beat's whole set of beats, a reaction after the ones that need it.
    expect(titles).toContain('Inkling of desire')
    expect(titles).toContain('Wake up')
    expect(titles[titles.indexOf('No way') + 1]).toBe('Telling someone')
    // The card's text is the aim, never a tip; its guidance is the tips, never the text.
    expect(tipText(meet.children[0]!.meta)).not.toContain('Must do')
    expect((await v.readScene(meet.children[0]!.id)).body).not.toContain('%%')
    // The title page counts what the book is made with.
    const t = romance()
    const { book } = templateStructures(t, 'en')
    expect(outlineSize(t, { book, target: null, start: 'beats', answers: { ...answers } })).toEqual(
      {
        chapters: chapters.length,
        scenes: chapters.reduce((n, c) => n + c.children.length, 0),
        beats: true,
      },
    )
    expect(titles[0]).toBe('Introducing Nell')
    expect(titles).toContain('The deal')
    expect(titles).toContain('The contest is announced')
    expect(titles).toContain('Theo’s lie, tested')
    // A slow burn moves the first kiss after the midpoint, and the first night after it.
    expect(titles.indexOf('First kiss')).toBeGreaterThan(titles.indexOf('Midpoint of love'))
    expect(titles.indexOf('First night')).toBeGreaterThan(titles.indexOf('First kiss'))
    expect(v.project.plotlines?.map((p) => p.name)).toEqual([
      'The romance',
      'Nell',
      'Theo',
      'The outside plot',
    ])
    const scene = (t: string) => scenes.find((s) => s.title === t)!
    expect(scene('Meet cute').meta).toMatchObject({
      structure_beat: 'Meet cute',
      slot: 'beat.meet-cute',
      plotlines: ['The romance'],
    })
    // A lead's own card is in their point of view; the others take turns.
    expect(scene('Theo’s lie, tested').meta.pov).toBe('Theo')
    expect(scene('Introducing Nell').meta.pov).toBe('Nell')
    // Guidance as the plan's tips, never as text.
    expect(tipText(scene('The deal').meta)).toContain('Readers expect: Terms spoken out loud')
    expect(tipText(scene('Meet cute').meta)).toContain(
      'Where are they, and why are both of them there?',
    )
    expect(scenes.every((s) => !v.bodyOf(s.id).includes('%%'))).toBe(true)
    expect(scenes.every((s) => s.words === 0)).toBe(true)
  })

  it('makes the leads from the answers: names, archetype, wound, and the couple', async () => {
    const v = await make(answers)
    const w = await World.open(v.fs, 'World')
    const nell = w.list().find((e) => e.name === 'Nell')!
    expect(nell.data.wound).toBe('Left at the altar.')
    const prompts = nell.data.prompts as Record<string, string>
    expect(prompts.wound).toBeUndefined()
    expect(prompts.mask).toBe('When do they smile hardest?')
    const theo = w.list().find((e) => e.name === 'Theo')!
    expect((theo.data.prompts as Record<string, string>).mask).toBe(
      'How does the grump keep everyone at arm’s length?',
    )
    const couple = w.list().find((e) => e.name === 'Nell & Theo')!
    expect(couple.kind).toBe('group')
    expect(couple.data.members).toEqual(['[[Nell]]', '[[Theo]]'])
    // Fake dating brings its audience and its rules.
    expect(w.list().some((e) => e.name === 'The audience')).toBe(true)
    expect(v.notes.children.map((n) => n.title)).toEqual([
      'Premise',
      'The outside plot',
      'Tropes',
      'The rules',
    ])
    // The premise and the outside plot take the writer's line in place of their first prompt.
    const premise = (await v.readScene(v.notes.children[0]!.id)).body
    expect(premise).toContain('A wedding baker fakes a romance')
    expect(premise).not.toContain('Who wants what')
    expect(readCast(v.project.cast).map((c) => c.entry)).toEqual([
      'Nell',
      'Theo',
      'Nell’s best friend',
      'The audience',
    ])
  })

  it('keeps on each of the cast its template, who it is to the others, and what the setup knew', async () => {
    const v = await make(answers)
    const w = await World.open(v.fs, 'World')
    const get = (name: string) => w.list().find((e) => e.name === name)!
    // Which template each came from: Theo is the grumpy lead, Nell the sunshine one.
    expect(get('Theo').data.template).toBe('lead-grumpy')
    expect(get('Nell').data.template).toBe('lead-sunshine')
    expect(get('Nell & Theo').data.template).toBe('couple')
    // The leads are love interests, the best friend is Nell's, the audience is fooled by both.
    const rel = (name: string) => get(name).relations.map((r) => `${r.kind} ${r.to}`)
    expect(rel('Nell')).toEqual(['love interest of Theo'])
    expect(rel('Nell’s best friend')).toEqual(['friend of Nell'])
    expect(rel('The audience')).toEqual(['fooled by Nell', 'fooled by Theo'])
    // The spark of sunshine and grumpy goes in the couple's Why it matters, and asks no more.
    const couple = get('Nell & Theo')
    expect(couple.data.why).toMatch(/light gets past the other’s walls/)
    expect((couple.data.prompts as Record<string, string>).why).toBeUndefined()
    // The archetype's wounds and lies to try: Nell's wound is written, so only her lies are offered.
    expect(get('Theo').data.suggestions).toEqual({
      wound: [
        'Opened up once, and was laughed at for it.',
        'Looked after a sick parent while everyone else left.',
      ],
      lie: [
        'Letting people in only gives them a way to hurt you.',
        'People leave. Count only on yourself.',
      ],
    })
    expect(Object.keys(get('Nell').data.suggestions as object)).toEqual(['lie'])
    // The Tropes note writes what the setup decided in place of its prompts, and keeps the twist.
    const tropes = v.notes.children.find((n) => n.title === 'Tropes')!
    const body = (await v.readScene(tropes.id)).body
    expect(body).toContain('Fake dating. They pretend to be a couple, until they do not have to.')
    expect(body).toContain('Slow burn.')
    expect(body).toContain('Open door. Love scenes on the page, written for feeling.')
    expect(body).toContain('Happily ever after')
    expect(body).not.toContain('Which tropes does this love story use?')
    expect(body).toContain('How does each one surprise a reader who knows it?')
  })

  it('names the relationships in French too', async () => {
    const v = await make({ ...answers, 'lead-2': 'Théo' }, 'fr')
    const w = await World.open(v.fs, 'World')
    const get = (name: string) => w.list().find((e) => e.name === name)
    expect(get('Nell')!.relations.map((r) => `${r.kind} ${r.to}`)).toEqual(['amour de Théo'])
    expect(get('Proche de Nell')!.relations.map((r) => r.kind)).toEqual(['proche de'])
    const codes = v.notes.children.find((n) => n.title === 'Les codes')!
    expect((await v.readScene(codes.id)).body).toContain('Faux couple.')
  })

  it('keeps its answers and the reader’s contract, and adds Tension and Heat', async () => {
    const v = await make(answers)
    const k = setupOf(v.project)!
    expect(k.answers['lead-1']).toBe('Nell')
    expect(k.answers.tropes).toBe('fake-dating,slow-burn')
    expect(k.promises.map((p) => p.slot)).toContain('beat.first-kiss')
    expect(k.promises.find((p) => p.slot === 'beat.first-kiss')!.at).toBe(58)
    expect(k.promises.map((p) => p.name)).toContain('The deal')
    expect(v.project.fields?.map((f) => f.key)).toEqual(['tension', 'heat'])
    const s = v.scenes()[0]!
    await v.updateMeta(s.id, { tension: 6 })
    expect(sceneTension(v.node(s.id)!, v.project.fields!)).toBe(6)
  })

  it('second chance meets again in place of the meet cute', () => {
    const t = romance()
    const { book } = templateStructures(t, 'en')
    const cards = beatCards(t, book, { tropes: 'second-chance' })
    expect(cards.filter((c) => c.beat === 'Meet cute').map((c) => c.name)).toEqual([
      'Meeting again',
    ])
    expect(cards.some((c) => c.id === 'meet-cute')).toBe(false)
  })

  it('works in French, with the French structure’s beats', async () => {
    const v = await make({ ...answers, 'lead-2': 'Théo' }, 'fr')
    const titles = v.scenes().map((s) => s.title)
    expect(titles[0]).toBe('Voici Nell')
    expect(titles).toContain('La rencontre')
    expect(titles).toContain('Le marché')
    const meet = v.scenes().find((s) => s.title === 'La rencontre')!
    expect(meet.meta.structure_beat).toBe('Rencontre')
    expect(tipText(meet.meta)).toContain('Les lecteurs attendent : ')
    expect(v.project.plotlines?.map((p) => p.name)).toEqual([
      'L’histoire d’amour',
      'Nell',
      'Théo',
      'L’intrigue extérieure',
    ])
  })

  it('reads steps, text questions and tropes from a writer’s own template, and says what is wrong', () => {
    const r = parseBookTemplate(
      {
        'template.md': [
          '---',
          'template: book',
          'name: Mine',
          'genre: romance',
          'steps: [{ id: who, title: Who }]',
          'ask:',
          '  - { id: hero, step: who, type: name, question: Hero, into: cast.hero }',
          '  - { id: deck, step: nowhere, type: tropes, question: Tropes, default: "slow-burn,nope" }',
          '---',
        ].join('\n'),
        'outline.yaml':
          'lanes: [{ id: love, name: Love }]\nbeats:\n  - { id: kiss, name: Kiss, at: 40, lane: hate }\n',
      },
      'mine',
    )
    const t = r.template!
    expect(t.ask.map((q) => [q.type, q.default])).toEqual([
      ['name', ''],
      ['tropes', 'slow-burn'],
    ])
    expect(r.problems).toEqual([
      'outline.yaml: "kiss" is in the lane "hate", which `lanes` lacks',
      'ask deck: "nowhere" is not one of `steps`',
    ])
  })

  it('sets up again from Settings › Book › Setup: new cards where they fall, names kept unless the template gave them', async () => {
    const t = romance()
    const { book } = templateStructures(t, 'en')
    const first = { ...answers, heat: 'closed', tropes: 'fake-dating' }
    const v = await make(first)
    const before = v.manuscript.children.length
    const slots = (n: { meta: Record<string, unknown>; children: never[] }[]): string[] =>
      n.flatMap((c) => [
        ...(typeof c.meta.slot === 'string' ? [c.meta.slot] : []),
        ...slots(c.children as never),
      ])
    expect(slots(v.manuscript.children as never)).not.toContain('beat.first-night')
    const world = await World.open(v.fs, 'World')
    const lead = world.list().find((e) => e.data.slot === 'cast.lead-1')!
    expect(lead.name).toBe('Nell')

    await addFromTemplate(v, {
      template: t,
      answers: { ...first, heat: 'open', 'lead-1': 'Nellie' },
      book,
      world,
    })
    // The cards' own scenes, in order: their sequences' scenes have slots of their own.
    const order = slots(v.manuscript.children as never).filter(isCardSlot)
    expect(order).toContain('beat.first-night')
    expect(v.manuscript.children.length).toBe(before + 1)
    // Right after the card before it, as the outline orders them.
    const cards = beatCards(t, book, { ...first, heat: 'open' }).map((c) => `beat.${c.id}`)
    const prev = cards[cards.indexOf('beat.first-night') - 1]!
    expect(order.indexOf('beat.first-night')).toBe(order.indexOf(prev) + 1)
    expect(world.list().find((e) => e.data.slot === 'cast.lead-1')!.name).toBe('Nellie')
    expect(setupOf(v.project)!.answers.heat).toBe('open')
    // Every chapter still numbered in order.
    expect(v.manuscript.children.map((c) => c.title)).toEqual(
      v.manuscript.children.map((_, i) => `Chapter ${i + 1}`),
    )

    // A name the writer changed stays theirs; nothing is ever removed.
    await world.rename(lead.id, 'Eleanor')
    await addFromTemplate(v, { template: t, answers: { ...first, 'lead-1': 'Nora' }, book, world })
    expect(world.list().find((e) => e.data.slot === 'cast.lead-1')!.name).toBe('Eleanor')
    expect(slots(v.manuscript.children as never)).toContain('beat.first-night')
  })

  it('groups its tropes, pairs and clashes them, and knows its leads, archetypes and curve', () => {
    for (const lang of ['en', 'fr'] as const) {
      const t = romance(lang)
      const tropes = tropesFor('romance', lang)
      const ids = new Set(tropes.map((x) => x.id))
      for (const x of tropes) {
        expect(['tension', 'closeness', 'secret', 'past'], x.id).toContain(x.group)
        for (const p of x.pairs ?? []) expect(ids.has(p), `${x.id} pairs ${p}`).toBe(true)
        for (const c of x.clashes ?? [])
          expect(ids.has(c.with), `${x.id} clashes ${c.with}`).toBe(true)
      }
      const e = t.extras
      expect(e.leads).toEqual(['lead-1', 'lead-2'])
      for (const lead of e.leads)
        for (const k of ['-type', '-wound', '-lie'])
          expect(
            t.ask.some((q) => q.id === lead + k),
            lead + k,
          ).toBe(true)
      const kinds = t.ask.find((q) => q.id === 'lead-1-type')!.choices.map((c) => c.id)
      for (const k of kinds.filter((x) => x !== 'open')) {
        expect(e.archetypes[k]?.spark, k).toBeTruthy()
        expect(e.archetypes[k]!.wounds.length, k).toBeGreaterThan(1)
      }
      for (const s of e.sparks) for (const k of s.pair) expect(kinds).toContain(k)
      expect(e.curve.map(([x]) => x)).toEqual([...e.curve.map(([x]) => x)].sort((a, b) => a - b))
      const { book } = templateStructures(t, lang)
      const cards = beatCards(t, book, { heat: 'open' }).map((c) => c.id)
      for (const d of e.drag) expect(cards, d).toContain(d)
    }
  })

  it('puts a dragged card where the writer put it, over a trope’s move', () => {
    const t = romance()
    const { book } = templateStructures(t, 'en')
    const at = (a: Record<string, string>, id: string) =>
      beatCards(t, book, a).find((c) => c.id === id)!.at
    expect(at({ tropes: 'slow-burn' }, 'first-kiss')).toBe(58)
    expect(at({ tropes: 'slow-burn', at: 'first-kiss:47' }, 'first-kiss')).toBe(47)
  })
})
