import { describe, expect, it } from 'vitest'
import {
  analyzeProse,
  plainProse,
  proseBaseline,
  ProseAnalyzer,
  ProseBook,
  proseDefaults,
  proseToSave,
  PROSE_DEFAULTS,
  readProse,
  syllables,
  type ProseRule,
} from '../src'

const en = (text: string, settings = PROSE_DEFAULTS) => analyzeProse(text, { lang: 'en', settings })
const fr = (text: string, settings = PROSE_DEFAULTS) => analyzeProse(text, { lang: 'fr', settings })
const de = (text: string, settings = PROSE_DEFAULTS) => analyzeProse(text, { lang: 'de', settings })
const es = (text: string, settings = PROSE_DEFAULTS) => analyzeProse(text, { lang: 'es', settings })
const found = (r: ReturnType<typeof analyzeProse>, rule: ProseRule) =>
  r.findings.filter((f) => f.rule === rule).map((f) => f.text)

describe('readability', () => {
  it('counts syllables by spelling, in English and in French', () => {
    expect(
      ['cat', 'water', 'wonderful', 'stopped', 'wanted', 'the'].map((w) => syllables(w, 'en')),
    ).toEqual([1, 2, 3, 1, 2, 1])
    expect(
      ['chat', 'porte', 'portes', 'maison', 'quelque', 'éléphant'].map((w) => syllables(w, 'fr')),
    ).toEqual([1, 1, 1, 2, 2, 3])
  })

  it('grades short plain sentences low and long learned ones high', () => {
    const easy = en('The cat sat on the mat. The dog ran to the park. We had fun.')
    const hard = en(
      'Notwithstanding considerable institutional resistance, the administration systematically implemented comprehensive organizational restructuring initiatives, fundamentally transforming departmental responsibilities and interdepartmental communication methodologies.',
    )
    expect(easy.readability.grade).toBeLessThan(3)
    expect(easy.readability.level).toBe('good')
    expect(easy.readability.ease).toBeGreaterThan(90)
    expect(hard.readability.grade).toBeGreaterThan(20)
    expect(hard.readability.level).toBe('hard')
    expect(hard.findings.map((f) => f.rule)).toContain('veryHard')
  })

  it('reads French with the Kandel and Moles weights', () => {
    const r = fr('Le chat dort. Il fait beau. Nous allons au parc.')
    expect(r.readability.grade).toBeLessThan(3)
    expect(r.readability.ease).toBeGreaterThan(90)
  })

  it('counts what Hemingway counts', () => {
    const r = en('One two three. Four five.\nSix seven eight nine ten.')
    expect(r.stats).toMatchObject({ words: 10, sentences: 3, paragraphs: 2 })
    expect(r.stats.characters).toBe('One two three. Four five.Six seven eight nine ten.'.length)
    expect(r.stats.readingSeconds).toBe(2)
    expect(r.lengths.mean).toBeCloseTo(3.3, 1)
  })

  it('marks long hard sentences by their grade, and leaves short ones alone', () => {
    const long =
      'The committee, having deliberated extensively about the unprecedented circumstances surrounding the controversial proposal, eventually concluded that additional consultation with representatives would be necessary.'
    const r = en(`Short words here. ${long}`)
    expect(r.sentences.map((s) => s.level)).toEqual(['ok', 'veryHard'])
    const lenient = en(long, { ...PROSE_DEFAULTS, hardGrade: 30, veryHardGrade: 40 })
    expect(found(lenient, 'hard')).toEqual([])
  })
})

describe('sentences', () => {
  it('keeps speech with its tag, and a title with its name', () => {
    const r = en('“Stop!” he said. Mr. Hale left. She ran.')
    expect(r.sentences.map((s) => s.words)).toEqual([3, 3, 2])
  })
})

describe('style checks in English', () => {
  it('finds adverbs, but not words that only end in -ly, nor names', () => {
    const r = en('She walked slowly and quietly. Her only family was early. Then Kelly came.')
    expect(found(r, 'adverb')).toEqual(['slowly', 'quietly'])
  })

  it('finds the passive voice, but not "was tired"', () => {
    const r = en(
      'The letter was written by Tom. The cake was being eaten. She was tired. It was quickly forgotten.',
    )
    expect(found(r, 'passive')).toEqual(['was written', 'was being eaten', 'was quickly forgotten'])
  })

  it('finds weakeners, plainer words with their alternative, and clichés', () => {
    const r = en(
      'It was very cold. In order to leave, he utilized the door. A shiver ran down his spine at the end of the day.',
    )
    expect(found(r, 'filler')).toEqual(['very'])
    expect(r.findings.filter((f) => f.rule === 'simpler').map((f) => [f.text, f.hint])).toEqual([
      ['In order to', 'to'],
      ['utilized', 'used'],
    ])
    expect(found(r, 'cliche')).toEqual(['down his spine', 'at the end of the day'])
  })

  it('counts dialogue, and tags as said or something else', () => {
    const r = en('“Come here,” she whispered. “Why?” Tom asked. He said nothing.\n“Now,” she said.')
    expect(r.dialogue.map((d) => r.findings && d.to - d.from)).toEqual([12, 6, 6])
    expect(r.stats.dialogueWords).toBe(4)
    expect(r.tags).toMatchObject({ plain: 2, other: 1 })
    expect(r.findings.filter((f) => f.rule === 'tag').map((f) => [f.text, f.hint])).toEqual([
      ['whispered', 'said'],
    ])
  })

  it('finds echoes within the window, not beyond it, and leaves names alone', () => {
    const gap = Array.from({ length: 35 }, (_, i) => `word${i}`).join(' ')
    const r = en(`The door opened. Mara saw the door. Mara smiled. ${gap} door.`)
    expect(found(r, 'echo')).toEqual(['door', 'door'])
    expect(r.echoes).toEqual([{ word: 'door', count: 2 }])
    expect(r.frequent.slice(0, 2)).toEqual([
      { word: 'door', count: 3 },
      { word: 'Mara', count: 2 },
    ])
  })

  it('finds runs of sentences that start alike, and repeated phrases', () => {
    const r = en('She ran. She hid. She waited. Then the bell rang. The bell rang. The bell rang.')
    expect(found(r, 'starter')).toEqual(['She', 'She', 'She'])
    expect(r.starters[0]).toEqual({ word: 'she', count: 3 })
    expect(r.phrases).toEqual([{ word: 'the bell rang', count: 3 }])
  })

  it('finds words overused against the rest of the book', () => {
    const book = proseBaseline(
      ['The harbour was quiet. '.repeat(200), 'Gulls circled. '.repeat(50)],
      'en',
    )
    const r = analyzeProse('Gulls and gulls and more gulls. The harbour slept.', {
      lang: 'en',
      baseline: book,
    })
    expect(r.overused.map((o) => o.word)).toEqual(['gulls'])
    expect(found(r, 'overused')).toEqual(['Gulls', 'gulls', 'gulls'])
  })
})

describe('style checks in French', () => {
  it('finds adverbs in -ment, but not nouns', () => {
    const r = fr(
      'Il marchait lentement. Le mouvement cessa un moment. Les éléments tombèrent. Elle partit prudemment.',
    )
    expect(found(r, 'adverb')).toEqual(['lentement', 'prudemment'])
  })

  it('finds the passive, but not verbs conjugated with être or reflexive ones', () => {
    const r = fr(
      'La porte fut ouverte par le gardien. Elle est partie. Il s’est levé. Les lettres ont été écrites.',
    )
    expect(found(r, 'passive')).toEqual(['fut ouverte', 'été écrites'])
  })

  it('reads dialogue in guillemets and after a dash, and inverted tags', () => {
    const r = fr('— Viens, dit-elle.\n« Où est-il ? » murmura Paul. Il s’assit.')
    expect(r.dialogue).toHaveLength(2)
    expect(r.tags).toMatchObject({ plain: 1, other: 1 })
    expect(r.tags.verbs.map((v) => v.word).sort()).toEqual(['dit', 'murmura'])
  })

  it('matches clichés and weakeners across apostrophes and ligatures', () => {
    const r = fr(
      'En un clin d’œil, son sang se glaça. C’était vraiment froid. Afin de partir, il effectua un saut.',
    )
    expect(found(r, 'cliche')).toEqual(['En un clin d’œil', 'sang se glaça'])
    expect(found(r, 'filler')).toEqual(['vraiment'])
    expect(r.findings.filter((f) => f.rule === 'simpler').map((f) => f.hint)).toEqual([
      'pour',
      'fit',
    ])
  })
})

describe('style checks in German', () => {
  it('finds the passive with werden, but not the future nor what someone becomes', () => {
    const r = de(
      'Das Haus wurde gestern von der Polizei durchsucht. Er wird morgen bestimmt kommen. Ich weiß, dass er gesehen wurde. Sie wurde berühmt. Er wird es gemacht haben.',
    )
    expect(found(r, 'passive')).toEqual([
      'wurde gestern von der Polizei durchsucht',
      'gesehen wurde',
    ])
  })

  it('flags no adverbs, and treats nouns after an article as words, not names', () => {
    const r = de(
      'Der Hund lief schnell. Der Hund bellte laut. Der Hund schlief ruhig. Anna lachte.',
    )
    expect(found(r, 'adverb')).toEqual([])
    expect(found(r, 'echo')).toContain('Hund')
  })

  it('reads „quotes“, tags, weakeners, plainer words and clichés', () => {
    const r = de(
      '„Komm her“, flüsterte sie. Es war wirklich spät, und aus heiterem Himmel kam Regen. Aufgrund des Regens blieb sie.',
    )
    expect(r.dialogue).toHaveLength(1)
    expect(found(r, 'tag')).toEqual(['flüsterte'])
    expect(found(r, 'filler')).toEqual(['wirklich'])
    expect(found(r, 'cliche')).toEqual(['aus heiterem Himmel'])
    expect(r.findings.filter((f) => f.rule === 'simpler').map((f) => f.hint)).toEqual(['wegen'])
  })
})

describe('style checks in Spanish', () => {
  it('finds adverbs in -mente, but not "la mente"', () => {
    const r = es('Caminaba lentamente. Tenía la mente en blanco. Habló claramente.')
    expect(found(r, 'adverb')).toEqual(['lentamente', 'claramente'])
  })

  it('finds the passive with ser, but not adjectives', () => {
    const r = es(
      'La casa fue construida por su abuelo. Era muy querido. Es aburrido. La ciudad ha sido destruida.',
    )
    expect(found(r, 'passive')).toEqual(['fue construida', 'sido destruida'])
  })

  it('reads dialogue after a dash, tags, weakeners and clichés', () => {
    const r = es('—Ven aquí —susurró ella.\nRealmente era un silencio sepulcral. Utilizó la llave.')
    expect(r.dialogue).toHaveLength(1)
    expect(found(r, 'tag')).toEqual(['susurró'])
    expect(found(r, 'filler')).toEqual(['Realmente'])
    expect(found(r, 'cliche')).toEqual(['un silencio sepulcral'])
    expect(r.findings.filter((f) => f.rule === 'simpler').map((f) => f.hint)).toEqual(['usó'])
  })
})

describe('reading again', () => {
  it('gives the same report as a first reading after edits, settings changes and moves', () => {
    const paras = [
      'She walked slowly to the door. The door was opened by Tom.',
      '“Come here,” she whispered. The bell rang. The bell rang.',
      'The bell rang again, very loudly, at the end of the day.',
    ]
    const a = new ProseAnalyzer()
    const opts = { lang: 'en' as const }
    a.analyze(paras.join('\n'), opts)
    const edits = [
      [paras[0], paras[1] + ' She ran.', paras[2]],
      [paras[2], paras[0], paras[1]],
      [paras[0], paras[0], 'New words here, slowly.'],
    ]
    for (const e of edits)
      expect(a.analyze(e.join('\n'), opts)).toEqual(analyzeProse(e.join('\n'), opts))
    const off = { ...opts, settings: { ...PROSE_DEFAULTS, off: ['adverb' as const] } }
    expect(a.analyze(paras.join('\n'), off)).toEqual(analyzeProse(paras.join('\n'), off))
  })

  it('leaves out findings ignored where they are, and counts them', () => {
    const text = 'She walked slowly. He walked slowly too.'
    const first = en(text).findings.find((f) => f.rule === 'adverb')!
    const r = analyzeProse(text, { lang: 'en', dismissed: new Set([first.id]) })
    expect(r.findings.filter((f) => f.rule === 'adverb').map((f) => f.from)).toEqual([
      text.indexOf('slowly too'),
    ])
    expect(r.dismissed).toBe(1)
  })
})

describe('the book', () => {
  it('keeps word counts per scene, replaced as scenes change', () => {
    const book = new ProseBook('en')
    book.set('a', 'Gulls circled. Gulls cried.')
    book.set('b', 'The harbour slept.')
    expect(book.baseline.words).toBe(7)
    book.set('a', 'Gulls circled.')
    book.set('b', null)
    expect(book.baseline).toEqual(proseBaseline(['Gulls circled.'], 'en'))
  })
})

describe('project settings', () => {
  it('turns checks off, ignores words and adds to the lists', () => {
    const s = readProse({
      prose: {
        off: ['adverb', 'nonsense'],
        ignore: ['Very'],
        extra: {
          filler: ['somehow'],
          cliche: ['salt of the earth'],
          simpler: ['commence = start'],
        },
      },
    })
    // Strong language is checked for young readers only, acronyms in non-fiction only, and the
    // Easy Read rules for Easy Read only, a manuscript's signs in Japanese only.
    expect(s.off).toEqual(['adverb', 'acronym', 'language', 'easyread', 'notation', 'variant'])
    expect(readProse({ audience: 'middle-grade', prose: { off: ['adverb'] } }).off).toEqual([
      'adverb',
      'acronym',
      'easyread',
      'notation',
      'variant',
    ])
    expect(proseToSave(s)).toMatchObject({ off: ['adverb'] })
    const r = en('He was very slowly somehow the salt of the earth. They commence.', s)
    expect(found(r, 'adverb')).toEqual([])
    expect(found(r, 'filler')).toEqual(['somehow'])
    expect(found(r, 'cliche')).toEqual(['salt of the earth'])
    expect(r.findings.find((f) => f.rule === 'simpler')?.hint).toBe('begin')
  })

  it('clamps numbers, falls back to defaults and saves only what differs', () => {
    const s = readProse({ prose: { targetGrade: 99, echoWindow: 'x', minWords: 20 } })
    expect(s.targetGrade).toBe(20)
    expect(s.echoWindow).toBe(PROSE_DEFAULTS.echoWindow)
    expect(proseToSave(s)).toEqual({ targetGrade: 20, minWords: 20 })
    expect(proseToSave(readProse({}))).toBeUndefined()
  })

  it('starts from the readers’ reading band, and saves only what differs from it', () => {
    const young = { audience: 'middle-grade' }
    const s = readProse(young)
    expect(s).toMatchObject({ targetGrade: 6, floorGrade: 3, hardGrade: 7, veryHardGrade: 10 })
    expect(proseToSave(s, young)).toBeUndefined()
    expect(proseToSave({ ...s, targetGrade: 7 }, young)).toEqual({ targetGrade: 7 })
    expect(proseDefaults({ audience: 'specialist' }).targetGrade).toBe(14)
  })

  it('says a children’s text reads younger than its readers, from a hundred words', () => {
    const plain = Array.from({ length: 30 }, () => 'The cat sat. It was red.').join(' ')
    const settings = readProse({ audience: 'young-adult' })
    expect(en(plain, settings).readability.level).toBe('young')
    expect(en('The cat sat. It was red.', settings).readability.level).toBe('good')
    expect(en(plain).readability.level).toBe('good')
  })
})

describe('plain text from Markdown', () => {
  it('reads what the reader reads, one paragraph per line', () => {
    const md =
      '# Title\n\nShe *ran* home%%note%%.[^1] See [[Mara Vey|Mara]] and {++new++}\nline two.\n\n* * *\n\n> A quote [@x, p. 2]\n\n[^1]: A note.'
    expect(plainProse(md)).toBe('Title\nShe ran home. See Mara and new line two.\nA quote')
  })
})
