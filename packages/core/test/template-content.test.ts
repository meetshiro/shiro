import { describe, expect, it } from 'vitest'
import {
  activeProcess,
  addTemplateProperties,
  BUILTIN_STRUCTURE_FILES,
  BUILTIN_TEMPLATE_FILES,
  bookOf,
  bookTemplateFiles,
  builtinProcesses,
  builtinStructures,
  builtinTemplates,
  entryFromTemplate,
  fieldsOf,
  MemoryFs,
  notebookRoot,
  parseBookTemplate,
  parseStructure,
  processNoteTitles,
  PROJECT_TYPES,
  stepNote,
  templatesFromFiles,
  Vault,
  World,
  type BinderNode,
  type BookStructure,
  type BookTemplate,
  type EntryTemplate,
} from '../src'
import { bookFrom, bookFromSaved, everything, setUp, words } from './fixtures/save-template'

// Content (docs/templates/README.md, “Built-ins”): the book templates the spec promises (Young
// adult, Snowflake planning, Non-fiction with a proposal), six more book structures, and character
// questionnaires as entry templates. Each is read with no problem in both languages, and what a
// book made from it starts with is what it says.

const LANGS = ['en', 'fr'] as const
const NEW_BOOKS = ['young-adult', 'snowflake-planning', 'non-fiction-proposal'] as const
const NEW_STRUCTURES = [
  'freytags-pyramid',
  'fichtean-curve',
  'w-plot',
  'twenty-four-chapters',
  'heroines-journey',
  'twelve-chapter-mystery',
] as const
const QUESTIONNAIRES = ['character-interview', 'goal-motivation-conflict', 'voice-sheet'] as const

const book = (id: string, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') =>
  builtinTemplates(lang).find((t) => t.kind === 'book' && t.id === id) as BookTemplate
const entry = (id: string, lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') =>
  builtinTemplates(lang).find((t) => t.kind === 'entry' && t.id === id) as EntryTemplate
/** A book template's own files, by path inside its folder, as a plugin would hold them. */
const filesOf = (id: string) =>
  Object.fromEntries(
    Object.entries(BUILTIN_TEMPLATE_FILES)
      .filter(([p]) => p.startsWith(`projects/${id}/`))
      .map(([p, text]) => [p.slice(`projects/${id}/`.length), text]),
  )
/** Every answer a template's choice questions can take, one question at a time. */
const everyAnswer = (t: BookTemplate) => [
  {},
  ...t.ask.flatMap((q) =>
    q.type === 'choice' ? q.choices.map((c) => ({ [q.id]: c.id }) as Record<string, string>) : [],
  ),
]
const notesIn = (folder: BinderNode | undefined) => folder?.children.map((n) => n.title) ?? []
const world = (v: Vault) => World.open(v.fs, notebookRoot(v.project))

describe('the new book templates', () => {
  it('are offered, with no problem, in English and French', () => {
    for (const lang of LANGS) {
      const r = templatesFromFiles(BUILTIN_TEMPLATE_FILES, lang)
      expect(r.refused.map((x) => [x.path, x.problems])).toEqual([])
      for (const id of NEW_BOOKS) {
        const p = parseBookTemplate(filesOf(id), id, lang)
        expect(p.problems, `${id} (${lang})`).toEqual([])
        expect(p.template?.language).toBe(lang)
      }
    }
  })

  for (const id of NEW_BOOKS)
    for (const lang of LANGS)
      it(`${id} (${lang}): every answer makes a book that saves as a template and comes back the same`, async () => {
        const t = book(id, lang)
        for (const answers of everyAnswer(t)) {
          const v = await bookFrom(t, answers, lang)
          const { files } = await bookTemplateFiles(
            v,
            { id: 'saved', name: 'Saved' },
            { ...everything, pov: false },
            words,
            t,
          )
          const next = await bookFromSaved(files, answers, lang)
          expect(await setUp(next), JSON.stringify(answers)).toEqual(await setUp(v))
          expect(activeProcess(next)?.def.id).toBe(activeProcess(v)?.def.id)
        }
      })
})

describe('young adult', () => {
  it('sets the readers and no genre, on the fiction shelf', () => {
    for (const lang of LANGS) {
      const t = book('young-adult', lang)
      expect([t.genre, t.fiction, t.shape, t.audience]).toEqual([null, true, 'book', 'young-adult'])
      expect(t.target).toBe(70000)
      expect(t.steps.map((s) => s.id)).toEqual(['story', 'lead', 'adults', 'choice', 'shape'])
    }
  })

  it('starts a book for young readers: the lead, the adult in charge, the adult world, the first choice', async () => {
    const t = book('young-adult')
    const v = await bookFrom(t, {
      lead: 'Lead',
      power: 'school',
      age: 'older',
      wants: 'To try out for the team.',
      rule: 'No one leaves the grounds.',
      choice: 'Leaving the grounds at night.',
    })
    expect(bookOf(v.project).audience).toBe('young-adult')
    expect(bookOf(v.project).genre).toBeNull()
    expect(v.project.structure).toBe('save-the-cat')
    expect(v.notes.children.map((n) => [n.title, n.meta.slot])).toEqual([
      ['Premise', 'note.premise'],
      ['The adult world', 'note.adult-world'],
      ['The first choice', 'note.first-choice'],
    ])
    const w = await world(v)
    const lead = w.list().find((e) => e.data.slot === 'cast.lead')!
    const adult = w.list().find((e) => e.data.slot === 'cast.adult')!
    expect(adult.name).toBe('A teacher')
    // What the writer said goes on the lead's page; the rest are questions.
    expect(lead.data.wants).toBe('To try out for the team.')
    expect(Object.keys(lead.data.prompts as object)).toEqual(
      expect.arrayContaining(['hides', 'with_friends', 'firsts', 'belonging', 'arc']),
    )
    // Its age is a number, a property of every character in the book.
    expect(fieldsOf(v, 'character').find((f) => f.key === 'age')).toMatchObject({
      type: 'number',
      name: 'Age',
    })
    expect(Object.keys(adult.data.prompts as object)).toEqual(
      expect.arrayContaining(['right_about', 'wrong_about', 'gives_way']),
    )
    expect(v.bodyOf(v.notes.children[2]!.id)).toContain('Leaving the grounds at night.')
  })

  it('starts a new book from the shelf, as a genre template does, with its readers and length', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Low Water',
      book: { genre: null, fiction: true, shape: 'book', format: 'prose' },
      language: 'fr',
      start: true,
      setup: { template: 'young-adult', answers: { age: 'younger' } },
    })
    expect(v.project.template).toBe('young-adult')
    expect(bookOf(v.project).audience).toBe('young-adult')
    expect(v.project.goals?.target).toBe(55000)
    expect(v.notes.children.map((n) => n.title)).toEqual([
      'Prémisse',
      'Le monde des adultes',
      'Le premier choix',
    ])
  })

  it('aims at a length for the lead’s age, and a second narrator takes turns', () => {
    const t = book('young-adult')
    const age = t.ask.find((q) => q.id === 'age')!
    expect(age.choices.map((c) => c.target)).toEqual([55000, 70000, 80000])
    const two = t.ask.find((q) => q.id === 'pov')!.choices.find((c) => c.id === 'two')!
    expect(two.pov).toEqual(['cast.lead', 'cast.lead-2'])
    expect(two.cast?.map((c) => c.template)).toEqual(['young-lead'])
  })
})

describe('snowflake planning', () => {
  it('follows the Snowflake process, with a note for each of its steps, in its order', async () => {
    for (const lang of LANGS) {
      const t = book('snowflake-planning', lang)
      const process = builtinProcesses(lang).find((p) => p.id === 'snowflake')!
      expect(t.process).toBe('snowflake')
      expect([t.genre, t.fiction]).toEqual([null, true])
      const v = await bookFrom(t, {}, lang)
      const a = activeProcess(v)!
      expect(a.def.id).toBe('snowflake')
      // Each step's note is the process's own: the drawer finds it, and opens it, not another.
      for (const step of process.steps) expect(stepNote(v, a.state, step.id)).not.toBeNull()
      const folder = v.notes.children.find((n) => n.title === process.name)
      expect(notesIn(folder)).toEqual(process.steps.map((s, i) => `${i + 1}. ${s.name}`))
      expect(notesIn(folder)).toEqual(processNoteTitles(t, lang))
    }
    expect(processNoteTitles(book('snowflake-planning'), 'en')).toEqual([
      '1. One sentence',
      '2. One paragraph',
      '3. The characters',
      '4. One page',
      '5. Character synopses',
      '6. Four pages',
      '7. Character charts',
      '8. Scene list',
    ])
  })

  it('has the characters of step 3 in the World, and the paragraph of step 2 as its outline', async () => {
    const v = await bookFrom(book('snowflake-planning'))
    const w = await world(v)
    const cast = w.list().filter((e) => e.kind === 'character')
    expect(cast.map((e) => e.name).sort()).toEqual(['Antagonist', 'Lead'])
    for (const e of cast)
      expect(Object.keys(e.data.prompts as object)).toEqual([
        'storyline',
        'motivation',
        'goal',
        'conflict',
        'epiphany',
        'summary',
        'one_page_synopsis',
      ])
    // One chapter to each sentence of the paragraph: the setup, three disasters, the ending.
    expect(v.scenes().map((s) => [s.title, s.meta.structure_beat])).toEqual([
      ['The setup', 'Hook'],
      ['First disaster', 'Plot point one'],
      ['Second disaster', 'Midpoint'],
      ['Third disaster', 'Plot point two'],
      ['The ending', 'Climax'],
    ])
    expect(v.project.structure).toBe('three-act')
    expect(v.project.goals?.target).toBe(90000)
  })
})

describe('non-fiction with a proposal', () => {
  it('follows the Book proposal process: its parts in the order an agent reads them', async () => {
    for (const lang of LANGS) {
      const t = book('non-fiction-proposal', lang)
      const process = builtinProcesses(lang).find((p) => p.id === 'book-proposal')!
      expect(t.process).toBe('book-proposal')
      expect([t.genre, t.fiction]).toEqual([null, false])
      expect(process.steps.map((s) => s.id)).toEqual([
        'overview',
        'audience',
        'comparables',
        'platform',
        'marketing',
        'chapters',
        'sample',
      ])
      const v = await bookFrom(t, {}, lang)
      const folder = v.notes.children.find((n) => n.title === process.name)
      // A note for each part, and the sample chapter in the manuscript.
      expect(notesIn(folder)).toEqual(
        process.steps.flatMap((s, i) => (s.into === 'note' ? [`${i + 1}. ${s.name}`] : [])),
      )
      expect(v.manuscript.children).toHaveLength(1)
    }
    const v = await bookFrom(book('non-fiction-proposal'))
    expect(v.manuscript.children.map((c) => c.title)).toEqual(['Sample chapter'])
    expect(notesIn(v.notes.children[0])).toEqual([
      '1. Overview',
      '2. Audience',
      '3. Comparable titles',
      '4. Author platform',
      '5. Marketing',
      '6. Chapter summaries',
    ])
    expect(v.project.goals?.target).toBe(60000)
  })

  it('brings the sections of the kind of book it is', async () => {
    const own = async (kind: string) => {
      const v = await bookFrom(book('non-fiction-proposal'), { kind })
      return (await v.fs.list('Templates/Scenes'))
        .map((e) => e.name)
        .filter((n) => !/\.fr\./.test(n))
    }
    expect(await own('teaches')).toEqual(
      expect.arrayContaining(['how-to-section.md', 'exercise.md', 'key-points.md']),
    )
    expect(await own('tells')).toEqual(
      expect.arrayContaining(['scene-from-the-record.md', 'the-context.md']),
    )
    expect(await own('argues')).toContain('the-argument.md')
  })

  it('refuses a process that does not exist or does not suit the book', () => {
    const files = (process: string, fiction: boolean) => ({
      'template.md': `---\ntemplate: book\nname: Mine\nfiction: ${fiction}\nprocess: ${process}\n---\n`,
    })
    expect(parseBookTemplate(files('book-proposal', false), 'mine').problems).toEqual([])
    expect(parseBookTemplate(files('nowhere', false), 'mine').problems).toEqual([
      '"process: nowhere" is not one of Shiro\'s processes: book-proposal, first-draft-month, snowflake',
    ])
    expect(parseBookTemplate(files('book-proposal', true), 'mine').problems).toEqual([
      '"process: book-proposal" is for non-fiction books',
    ])
  })
})

describe('the new book structures', () => {
  for (const id of NEW_STRUCTURES)
    it(`${id} reads with no problem in both languages, its parts and beats in order`, () => {
      for (const lang of LANGS) {
        const file = `${id}${lang === 'fr' ? '.fr' : ''}.md`
        const r = parseStructure(BUILTIN_STRUCTURE_FILES[file]!, id, lang)
        expect(r.problems, file).toEqual([])
        const s = r.structure as BookStructure
        expect(s.kind).toBe('book')
        expect(s.by, file).toBeTruthy()
        // The parts cover the book: each ends after the one before, the last at 100.
        const to = s.parts.map((p) => p.to)
        expect(to).toEqual([...to].sort((a, b) => a - b))
        expect(to.at(-1)).toBe(100)
        const shares = s.parts.map((p, i) => p.to - (i ? s.parts[i - 1]!.to : 0))
        expect(shares.reduce((a, b) => a + b, 0)).toBe(100)
        // Beats rise through the book, each with what it must do.
        const at = s.beats.map((b) => b.at)
        expect(at).toEqual([...at].sort((a, b) => a - b))
        expect(new Set(at).size).toBe(at.length)
        for (const b of s.beats) expect(b.text, `${file}: ${b.name}`).not.toBe('')
        expect(s.for.length).toBeGreaterThan(0)
        for (const t of s.for) expect(PROJECT_TYPES).toContain(t)
      }
    })

  it('follows each tradition: its beats, their order and their places', () => {
    const s = (id: string) => builtinStructures('en').find((x) => x.id === id) as BookStructure
    const names = (id: string) => s(id).beats.map((b) => b.name)
    expect(s('freytags-pyramid').parts.map((p) => p.name)).toEqual([
      'Exposition',
      'Rising action',
      'Climax',
      'Falling action',
      'Dénouement',
    ])
    // The pyramid's peak is in the middle; the Fichtean curve's comes late, after its crises.
    expect(s('freytags-pyramid').beats.find((b) => b.name === 'Climax')!.at).toBe(50)
    expect(s('fichtean-curve').beats.find((b) => b.name === 'Climax')!.at).toBe(72)
    expect(names('fichtean-curve').filter((n) => n.endsWith('crisis'))).toHaveLength(5)
    // The W: two falls and two rises, its lows at a quarter and three quarters.
    expect(
      s('w-plot')
        .beats.filter((b) => b.name.includes('turning point'))
        .map((b) => b.at),
    ).toEqual([25, 75])
    expect(s('twenty-four-chapters').beats).toHaveLength(24)
    // Murdock's ten stages, from the separation to the integration, on a circle.
    expect(s('heroines-journey').beats).toHaveLength(10)
    expect(s('heroines-journey').by).toBe('Maureen Murdock')
    expect(s('heroines-journey').art).toBe('circle')
    expect(names('heroines-journey')[0]).toBe('Separation from the feminine')
    expect(names('heroines-journey').at(-1)).toBe('Integration')
    expect(s('twelve-chapter-mystery').beats).toHaveLength(12)
    expect(names('twelve-chapter-mystery').slice(1, 2)).toEqual(['The crime'])
  })
})

describe('character questionnaires', () => {
  it('read with no problem in both languages, for every genre, with the same fields', () => {
    for (const id of QUESTIONNAIRES) {
      const en = entry(id, 'en')
      const fr = entry(id, 'fr')
      for (const t of [en, fr]) {
        expect(t, id).toBeTruthy()
        expect(t.entryKind).toBe('character')
        expect(t.for).toEqual([])
      }
      expect(fr.fields.map((f) => f.key)).toEqual(en.fields.map((f) => f.key))
      expect(fr.fields.map((f) => f.property?.type)).toEqual(en.fields.map((f) => f.property?.type))
    }
  })

  it('make an entry with their questions, and their typed fields become the book’s properties', async () => {
    const v = await Vault.create(new MemoryFs(), {
      title: 'Low Water',
      type: 'novel',
      language: 'en',
    })
    const interview = entry('character-interview')
    expect(await addTemplateProperties(v, [interview])).toEqual(['age', 'closest'])
    expect(fieldsOf(v, 'character').filter((f) => ['age', 'closest'].includes(f.key))).toEqual([
      expect.objectContaining({ key: 'age', type: 'number', name: 'Age' }),
      expect.objectContaining({ key: 'closest', type: 'entry', kinds: ['character'] }),
    ])
    // Once only.
    expect(await addTemplateProperties(v, [interview])).toEqual([])
    const made = entryFromTemplate(interview)
    const prompts = made.data.prompts as Record<string, string>
    // A section at a time: the past's questions, in order, after the questions of now.
    const keys = Object.keys(prompts)
    expect(keys.slice(keys.indexOf('childhood'), keys.indexOf('childhood') + 5)).toEqual([
      'childhood',
      'first_memory',
      'wound',
      'pride',
      'year_before',
    ])
    expect(prompts.first_memory).toBe('What is the first thing they remember?')
    // A typed field is a property, not a field of the entry's own.
    expect('age' in made.data).toBe(false)
    expect(made.data.childhood).toBe('')

    const gmc = entryFromTemplate(entry('goal-motivation-conflict'))
    expect(Object.keys(gmc.data.prompts as object)).toEqual([
      'outer_goal',
      'outer_motivation',
      'outer_conflict',
      'opponent',
      'inner_goal',
      'inner_motivation',
      'inner_conflict',
      'stakes',
      'in_one_line',
    ])
    expect(await addTemplateProperties(v, [entry('goal-motivation-conflict')])).toEqual([
      'opponent',
    ])
    const voice = entryFromTemplate(entry('voice-sheet', 'fr'))
    expect((voice.data.prompts as Record<string, string>).voice).toBe(
      'Quelle voix, en trois mots ?',
    )
  })
})
