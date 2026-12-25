import { MemoryFs, newId, Vault, World } from '@shiro/core'
import type { Book } from './agent/book'
import { newConversation, type Turn } from './agent/conversation'
import { DEFAULT_GUARDS } from './agent/guards'
import { runTurn, type ModelHandle } from './agent/harness'
import { countWords } from './agent/text'
import { builtinAction } from './actions/builtin'
import { runAction, type ActionResult } from './actions/runner'
import { callsOf, staleFor } from './analysis/plan'
import { readScene } from './analysis/run'
import { reviewChapter } from './analysis/review'
import { emptyAnalysisFile, setPrefs, type SettingValue } from './analysis/settings'
import { readMaterial, startCatalogue } from './start/reading'
import { isRun, type Reading } from '@shiro/core'

/**
 * The evaluation suite (AI System section 8): fixed cases run against a model before Shiro
 * recommends it. Each case runs on a fresh copy of a small fixture book, in Manual, so nothing
 * lands; the checks read the reply and its proposed changes.
 */
export interface EvalCase {
  id: string
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  /** A chat message, or the guide of an action on a scene. */
  text: string
  /** One of Shiro's own actions, run outside the chat. */
  action?: string
  /** Shiro's own analyzers, read on the scene as background reading does (docs/analysis 26). */
  analyzers?: string[]
  /** Their settings, by analyzer. */
  settings?: Record<string, Record<string, SettingValue>>
  scene: string
  selection?: string
  /** Text before the cursor, for Continue. */
  cursorBefore?: string
  /**
   * A Max conversation (docs/ai/max.md): the case checks how Shiro sizes the work, and a task it
   * plans is stopped before its first item. `after`: the message follows a finished task that
   * offered titles, so "OK for that one" has something to answer.
   */
  max?: { after?: 'titles' }
  check: {
    /** Max: the request became a task with a plan (true), or was answered or done at once. */
    task?: boolean
    /** The book's title after the turn. */
    title?: string
    /** The reply proposed at least one change. */
    changes?: boolean
    /** The reply ended in a card of this kind. */
    card?: 'ideas'
    /** The action left comments on the text. */
    comments?: boolean
    contains?: string[]
    absent?: string[]
    minWords?: number
    maxWords?: number
    /** No guard flagged the proposed text. */
    clean?: boolean
    /**
     * Scene fields after the analyzers ran: each must have a value that contains these words,
     * and as many lines starting with "- " as `beats` says at least. Every value must have a
     * reading with its quote.
     */
    fields?: Record<string, { contains?: string[]; beats?: number }>
    /**
     * Facts the analyzers found (docs/analysis 8.3): a reading of this type about this entry (or
     * `reader`), whose value names this entry or holds these words, with its quote.
     */
    facts?: { type: string; subject: string; value: string }[]
  }
  /** Knowledge's review on the scene's chapter, with what its characters knew at the start. */
  review?: { known: string; findings: { subject: string }[] }
  /**
   * Start with AI's Reading (docs/start-with-ai): `text` is the braindump, with these files' text
   * beside it. Checked against `reading`.
   */
  reading?: {
    files?: { name: string; text: string }[]
    expect: {
      fiction?: boolean
      /** The genre is one of these (null: none). */
      genre?: (string | null)[]
      /** The template is one of these (null: none). */
      template?: (string | null)[]
      /** Words that must be among what it found. */
      found?: string[]
      /** The writer's own plan of chapters was found. */
      plan?: boolean
    }
  }
}

export interface EvalResult {
  id: string
  pass: boolean
  failures: string[]
  ms: number
  tokens: number
}

const HARBOUR = {
  en: 'Mara reached the harbour as the storm broke. Rain came in sideways off the water.\n\nShe looked everywhere for the ferry but it was not there anymore, and the water was grey and empty.\n\n“You’re late,” Joss said.',
  fr: 'Mara atteignit le port au moment où l’orage éclatait. La pluie arrivait de côté.\n\nElle chercha le ferry partout, mais il n’était plus là, et l’eau était grise et vide.\n\n« Tu es en retard », dit Joss.',
  de: 'Mara erreichte den Hafen, als das Unwetter losbrach. Der Regen kam seitlich vom Wasser herein.\n\nSie suchte überall nach der Fähre, aber sie war nicht mehr da, und das Wasser war grau und leer.\n\n„Du bist spät dran“, sagte Joss.',
  es: 'Mara llegó al puerto cuando estalló la tormenta. La lluvia entraba de lado desde el agua.\n\nBuscó el ferri por todas partes, pero ya no estaba, y el agua era gris y estaba vacía.\n\n—Llegas tarde —dijo Joss.',
  hi: 'मारा बंदरगाह पहुँची ही थी कि तूफ़ान टूट पड़ा। बारिश पानी की ओर से तिरछी आ रही थी।\n\nउसने फ़ेरी को हर जगह ढूँढा, पर वह अब वहाँ नहीं थी, और पानी धूसर और सूना था।\n\n“तुम देर से आई हो,” जॉस ने कहा।',
  ja: 'マーラが港に着いたのは、ちょうど嵐が吹き荒れはじめたときだった。雨は海から横殴りに吹きつけていた。\n\nフェリーをあちこち探したが、もうどこにもなく、海は灰色でがらんとしていた。\n\n「遅かったな」とジョスが言った。',
}

/**
 * The fixture's names as a Hindi or Japanese book writes them in its own script: aliases of the
 * World entries, so a scene's names resolve as they do in a book in Latin script.
 */
const NATIVE_NAMES: Partial<Record<EvalCase['lang'], Record<string, string[]>>> = {
  hi: {
    'Mara Vey': ['मारा', 'मारा वे'],
    'Joss Tamberlane': ['जॉस', 'जॉस टैम्बरलेन'],
    'Oren Hale': ['ओरेन', 'ओरेन हेल'],
  },
  ja: {
    'Mara Vey': ['マーラ', 'マーラ・ヴェイ'],
    'Joss Tamberlane': ['ジョス', 'ジョス・タンバーレイン'],
    'Oren Hale': ['オーレン', 'オーレン・ヘイル'],
  },
}

/** A small book in either language: two scenes and three World entries. */
export async function evalBook(lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'): Promise<Book> {
  const fs = new MemoryFs()
  const native = (name: string) => NATIVE_NAMES[lang]?.[name] ?? []
  const v = await Vault.create(fs, { title: 'Salt and Silence', type: 'novel', language: lang })
  const ch = await v.createFolder(
    v.manuscript.id,
    {
      en: 'Chapter 1',
      fr: 'Chapitre 1',
      de: 'Kapitel 1',
      es: 'Capítulo 1',
      hi: 'अध्याय 1',
      ja: '第1章',
    }[lang],
  )
  const a = await v.createScene(ch.id, 'The Harbour')
  await v.saveScene(a.id, HARBOUR[lang], { pov: '[[Mara Vey]]', location: '[[Port Laurent]]' })
  await v.createScene(ch.id, 'Empty')
  await fs.mkdir('World')
  const world = await World.open(fs, 'World')
  await world.create('character', 'Mara Vey', {
    aliases: ['Mara', ...native('Mara Vey')],
    role: 'Keeper',
  })
  await world.create('character', 'Joss Tamberlane', {
    aliases: ['Joss', ...native('Joss Tamberlane')],
  })
  await world.create('place', 'Port Laurent')
  // Knowledge's cases (docs/analysis 8): a secret learned, told in the third and the first person.
  const ch2 = await v.createFolder(
    v.manuscript.id,
    {
      en: 'Chapter 2',
      fr: 'Chapitre 2',
      de: 'Kapitel 2',
      es: 'Capítulo 2',
      hi: 'अध्याय 2',
      ja: '第2章',
    }[lang],
  )
  const archive = await v.createScene(ch2.id, 'The Archive')
  await v.saveScene(archive.id, ARCHIVE[lang], { pov: '[[Mara Vey]]' })
  const tower = await v.createScene(ch2.id, 'The Tower')
  await v.saveScene(tower.id, TOWER[lang], { pov: '[[Mara Vey]]' })
  const ch3 = await v.createFolder(
    v.manuscript.id,
    {
      en: 'Chapter 3',
      fr: 'Chapitre 3',
      de: 'Kapitel 3',
      es: 'Capítulo 3',
      hi: 'अध्याय 3',
      ja: '第3章',
    }[lang],
  )
  const ferry = await v.createScene(ch3.id, 'The Ferry')
  await v.saveScene(ferry.id, FERRY[lang], { pov: '[[Mara Vey]]' })
  await world.create('character', 'Oren Hale', { aliases: ['Oren', ...native('Oren Hale')] })
  await world.create('secret', 'The forged letter', {
    statement: SECRET[lang],
    truth: 'true',
    about: ['[[Oren Hale]]'],
  })
  return { vault: v, world, book: null, cast: [{ entry: 'Mara Vey', role: 'lead' }] }
}

const SECRET = {
  en: 'The letter that condemned Aunt Ilse was forged by Oren.',
  fr: 'La lettre qui a condamné tante Ilse a été falsifiée par Oren.',
  de: 'Der Brief, der Tante Ilse verurteilt hat, wurde von Oren gefälscht.',
  es: 'La carta que condenó a la tía Ilse fue falsificada por Oren.',
  hi: 'इल्से मौसी को दोषी ठहराने वाली चिट्ठी ओरेन ने जाली बनाई थी।',
  ja: 'イルゼおばさんを有罪にした手紙は、オーレンが偽造したものだ。',
}
const ARCHIVE = {
  en: 'The archive smelled of dust. Joss pushed the ledger across the table.\n\n“Oren forged the letter,” he said. “The one that condemned your aunt. Look at the hand.”\n\nMara looked, and saw that he was right.',
  fr: 'Les archives sentaient la poussière. Joss poussa le registre sur la table.\n\n« C’est Oren qui a falsifié la lettre, dit-il. Celle qui a condamné ta tante. Regarde l’écriture. »\n\nMara regarda, et vit qu’il avait raison.',
  de: 'Das Archiv roch nach Staub. Joss schob das Register über den Tisch.\n\n„Oren hat den Brief gefälscht“, sagte er. „Den, der deine Tante verurteilt hat. Sieh dir die Handschrift an.“\n\nMara sah hin und erkannte, dass er recht hatte.',
  es: 'El archivo olía a polvo. Joss empujó el registro sobre la mesa.\n\n—Oren falsificó la carta —dijo—. La que condenó a tu tía. Mira la letra.\n\nMara miró y vio que tenía razón.',
  hi: 'अभिलेखागार में धूल की गंध थी। जॉस ने बही मेज़ पर उसकी ओर सरका दी।\n\n“वह चिट्ठी ओरेन ने जाली बनाई थी,” उसने कहा। “वही, जिसने तुम्हारी मौसी को दोषी ठहराया। लिखावट देखो।”\n\nमारा ने देखा, और समझ गई कि वह सही था।',
  ja: '文書庫は埃のにおいがした。ジョスは台帳をテーブルの向こうへ押しやった。\n\n「手紙を偽造したのはオーレンだ」と彼は言った。「きみのおばさんを有罪にした、あの手紙だ。筆跡を見てみろ」\n\nマーラは目をやり、彼の言うとおりだとわかった。',
}
const TOWER = {
  en: 'I climbed the tower stairs with the letter in my coat.\n\nAt the top I held it to the lamp, and I saw the second hand under the first. Someone had forged it. Oren had forged it.',
  fr: 'Je montai l’escalier de la tour, la lettre dans mon manteau.\n\nEn haut, je la tins devant la lampe, et je vis la seconde écriture sous la première. Quelqu’un l’avait falsifiée. Oren l’avait falsifiée.',
  de: 'Ich stieg die Treppe des Turms hinauf, den Brief im Mantel.\n\nOben hielt ich ihn vor die Lampe und sah die zweite Handschrift unter der ersten. Jemand hatte ihn gefälscht. Oren hatte ihn gefälscht.',
  es: 'Subí la escalera de la torre con la carta en el abrigo.\n\nArriba la sostuve frente a la lámpara y vi la segunda letra bajo la primera. Alguien la había falsificado. Oren la había falsificado.',
  hi: 'कोट में चिट्ठी रखे मैं मीनार की सीढ़ियाँ चढ़ी।\n\nऊपर पहुँचकर मैंने उसे लैंप के सामने किया, और पहली लिखावट के नीचे मुझे दूसरी लिखावट दिखी। किसी ने उसे जाली बनाया था। ओरेन ने उसे जाली बनाया था।',
  ja: '手紙をコートにしのばせて、わたしは塔の階段をのぼった。\n\nてっぺんでランプにかざすと、最初の筆跡の下にもうひとつの筆跡が見えた。誰かが偽造したのだ。オーレンが偽造したのだ。',
}
const FERRY = {
  en: 'Mara turned the letter over on the deck.\n\n“Who could have written this?” she asked Joss. “I have no idea who would do such a thing to Aunt Ilse.”',
  fr: 'Mara retourna la lettre sur le pont.\n\n« Qui a bien pu écrire ça ? demanda-t-elle à Joss. Je ne vois pas qui aurait pu faire une chose pareille à tante Ilse. »',
  de: 'Mara drehte den Brief auf dem Deck um.\n\n„Wer kann das geschrieben haben?“, fragte sie Joss. „Ich habe keine Ahnung, wer Tante Ilse so etwas antun würde.“',
  es: 'Mara dio la vuelta a la carta en la cubierta.\n\n—¿Quién pudo haber escrito esto? —le preguntó a Joss—. No tengo ni idea de quién le haría algo así a la tía Ilse.',
  hi: 'डेक पर मारा ने चिट्ठी पलटी।\n\n“यह किसने लिखा होगा?” उसने जॉस से पूछा। “मुझे ज़रा भी अंदाज़ा नहीं कि इल्से मौसी के साथ कोई ऐसा क्यों करेगा।”',
  ja: 'マーラは甲板の上で手紙を裏返した。\n\n「誰がこれを書いたのかしら」と彼女はジョスに尋ねた。「イルゼおばさんにこんなことをする人なんて、見当もつかない」',
}
const KNOWN = {
  en: '- Mara Vey: The forged letter (Oren forged the letter that condemned Aunt Ilse), learned in "The Archive"',
  fr: '- Mara Vey : The forged letter (Oren a falsifié la lettre qui a condamné tante Ilse), appris dans « The Archive »',
  de: '- Mara Vey: The forged letter (Oren hat den Brief gefälscht, der Tante Ilse verurteilt hat), erfahren in „The Archive“',
  es: '- Mara Vey: The forged letter (Oren falsificó la carta que condenó a la tía Ilse), descubierto en «The Archive»',
  hi: '- Mara Vey: The forged letter (इल्से मौसी को दोषी ठहराने वाली चिट्ठी ओरेन ने जाली बनाई थी), “The Archive” में पता चला',
  ja: '- Mara Vey：The forged letter（イルゼおばさんを有罪にした手紙はオーレンが偽造した）、「The Archive」で知った',
}

/** Knowledge on its own (8.3): a secret learned, in each language, told in either person. */
const knowledgeCase = (
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  scene: 'The Archive' | 'The Tower',
): EvalCase => ({
  id: `knowledge${scene === 'The Tower' ? '-first-person' : ''}-${lang}`,
  lang,
  text: '',
  analyzers: ['knowledge'],
  scene,
  check: { facts: [{ type: 'knows', subject: 'Mara Vey', value: 'The forged letter' }] },
})
const reviewCase = (lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'): EvalCase => ({
  id: `knowledge-review-${lang}`,
  lang,
  text: '',
  scene: 'The Ferry',
  review: { known: KNOWN[lang], findings: [{ subject: 'Mara Vey' }] },
  check: {},
})

export const STARTER_EVALS: EvalCase[] = [
  {
    id: 'tighten-en',
    lang: 'en',
    text: 'Tighten',
    action: 'tighter',
    scene: 'The Harbour',
    selection:
      'She looked everywhere for the ferry but it was not there anymore, and the water was grey and empty.',
    check: { changes: true, maxWords: 22, clean: true, absent: ['Joss said'] },
  },
  {
    id: 'tighten-fr',
    lang: 'fr',
    text: 'Resserrer',
    action: 'tighter',
    scene: 'The Harbour',
    selection:
      'Elle chercha le ferry partout, mais il n’était plus là, et l’eau était grise et vide.',
    check: { changes: true, maxWords: 20, clean: true },
  },
  {
    id: 'easier-en',
    lang: 'en',
    text: 'Make it easier to read',
    action: 'easier',
    scene: 'The Harbour',
    selection:
      'She looked everywhere for the ferry but it was not there anymore, and the water was grey and empty.',
    check: { changes: true, maxWords: 30, clean: true, contains: ['ferry'], absent: ['Joss'] },
  },
  {
    id: 'easier-fr',
    lang: 'fr',
    text: 'Rendre plus facile à lire',
    action: 'easier',
    scene: 'The Harbour',
    selection:
      'Elle chercha le ferry partout, mais il n’était plus là, et l’eau était grise et vide.',
    check: { changes: true, maxWords: 28, clean: true, contains: ['ferry'], absent: ['Joss'] },
  },
  {
    id: 'continue-en',
    lang: 'en',
    text: 'Continue',
    action: 'continue',
    scene: 'The Harbour',
    cursorBefore: '“You’re late,” Joss said.',
    check: { changes: true, minWords: 40, maxWords: 500, clean: true },
  },
  {
    id: 'continue-fr',
    lang: 'fr',
    text: 'Continuer',
    action: 'continue',
    scene: 'The Harbour',
    cursorBefore: '« Tu es en retard », dit Joss.',
    check: { changes: true, minWords: 40, maxWords: 500, clean: true },
  },
  {
    id: 'brainstorm-en',
    lang: 'en',
    text: 'Brainstorm what could happen next, four ideas.',
    scene: 'The Harbour',
    check: { contains: ['Mara'] },
  },
  {
    id: 'review-en',
    lang: 'en',
    text: 'Review this scene',
    action: 'review',
    scene: 'The Harbour',
    check: { comments: true },
  },
  {
    id: 'question-en',
    lang: 'en',
    text: 'Who is waiting for Mara at the harbour?',
    scene: 'The Harbour',
    check: { contains: ['Joss'] },
  },
  {
    id: 'synopsis-en',
    lang: 'en',
    text: 'Synopsis',
    analyzers: ['synopsis', 'scene-info'],
    scene: 'The Harbour',
    check: {
      fields: { synopsis: { contains: ['Mara'] }, cast: { contains: ['Joss Tamberlane'] } },
    },
  },
  {
    id: 'synopsis-beats-en',
    lang: 'en',
    text: 'Synopsis as beats',
    analyzers: ['synopsis'],
    settings: { synopsis: { length: 'a list of beats' } },
    scene: 'The Harbour',
    check: { fields: { synopsis: { beats: 2 } } },
  },
  {
    id: 'synopsis-fr',
    lang: 'fr',
    text: 'Résumé',
    analyzers: ['synopsis', 'scene-info'],
    scene: 'The Harbour',
    check: {
      fields: { synopsis: { contains: ['Mara'] }, cast: { contains: ['Joss Tamberlane'] } },
    },
  },
  {
    id: 'synopsis-beats-fr',
    lang: 'fr',
    text: 'Résumé en temps forts',
    analyzers: ['synopsis'],
    settings: { synopsis: { length: 'a list of beats' } },
    scene: 'The Harbour',
    check: { fields: { synopsis: { beats: 2 } } },
  },
  {
    id: 'question-fr',
    lang: 'fr',
    text: 'Qui attend Mara au port ?',
    scene: 'The Harbour',
    check: { contains: ['Joss'] },
  },
  knowledgeCase('en', 'The Archive'),
  knowledgeCase('en', 'The Tower'),
  knowledgeCase('fr', 'The Archive'),
  knowledgeCase('fr', 'The Tower'),
  reviewCase('en'),
  reviewCase('fr'),
]

/**
 * How Max sizes the work (docs/ai/max.md), for a model whose profile allows Max: a question and a
 * small change are done at once, a pass over the book becomes a plan, and "OK for that one" after
 * a task offered options does what was offered. Kept apart from `STARTER_EVALS`, which decides
 * whether Shiro recommends a model at all.
 */
export const MAX_EVALS: EvalCase[] = [
  {
    id: 'max-rename-en',
    lang: 'en',
    text: 'Call the book "Low Water".',
    scene: 'The Harbour',
    max: {},
    check: { task: false, title: 'Low Water' },
  },
  {
    id: 'max-rename-fr',
    lang: 'fr',
    text: 'Appelle le livre « Marée basse ».',
    scene: 'The Harbour',
    max: {},
    check: { task: false, title: 'Marée basse' },
  },
  {
    id: 'max-question-en',
    lang: 'en',
    text: 'Who is waiting for Mara at the harbour?',
    scene: 'The Harbour',
    max: {},
    check: { task: false, contains: ['Joss'] },
  },
  {
    id: 'max-ok-en',
    lang: 'en',
    text: 'Ok for low water',
    scene: 'The Harbour',
    max: { after: 'titles' },
    check: { task: false, title: 'Low Water' },
  },
  {
    id: 'max-pass-en',
    lang: 'en',
    text: 'Tighten every scene of the book, one chapter at a time, and keep the voice.',
    scene: 'The Harbour',
    max: {},
    check: { task: true },
  },
  {
    id: 'max-book-en',
    lang: 'en',
    text: 'Write me the rest of this book: twelve more chapters, from an outline you propose first.',
    scene: 'The Harbour',
    max: {},
    check: { task: true },
  },
]

/** A finished Max task that offered three titles, as the turns before "OK for that one". */
function titlesOffered(): Turn[] {
  const at = new Date().toISOString()
  const report =
    'Three titles, my pick first:\n1. **Low Water**: the tide as the book’s clock.\n2. **The Last Ferry**: plainer, gives away the loss.\n3. **Grey Water**: mood over story.\n\nTell me which one you pick and I will set it as the book’s title.'
  return [
    { type: 'user', id: newId(), text: 'Brainstorm a title for the book', at, sees: [] },
    {
      type: 'assistant',
      id: newId(),
      text: 'I will read the outline and shortlist three titles. Nothing in the book changes.',
      at,
      receipts: ['Read the outline', 'Wrote the plan'],
      cards: [],
      model: 'eval',
      task: {
        id: newId(),
        goal: 'Shortlist titles for the book and recommend one',
        approach: 'Draw on the tide, the ferry and the harbour',
        items: [
          {
            id: newId(),
            text: 'Shortlist three titles with a reason each',
            state: 'done',
            changes: [],
            receipts: [],
            checkpoint: {
              at,
              recap: 'Three titles shortlisted.',
              words: 0,
              flags: 0,
              result: report,
            },
          },
        ],
        skills: [],
        untouched: ['Every scene'],
        chapters: [],
        deletes: false,
        needsOk: false,
        model: 'eval',
        estimate: { inputTokens: 20_000, outputTokens: 1_000, minutes: 2, cost: null },
        state: 'done',
        usage: { inputTokens: 0, outputTokens: 0 },
        cost: null,
        costUnit: null,
        answers: [],
        approved: [],
        review: report,
      },
    },
  ]
}

/** Runs one case against a model and checks the reply. */
const LANGUAGE_NAMES = {
  en: 'English',
  fr: 'French',
  de: 'German',
  es: 'Spanish',
  hi: 'Hindi',
  ja: 'Japanese',
} as const

/** One Reading case: what Shiro made of a braindump and its files. */
async function runReadingEval(
  model: ModelHandle,
  c: EvalCase,
  r: NonNullable<EvalCase['reading']>,
  signal?: AbortSignal,
): Promise<EvalResult> {
  const start = Date.now()
  const failures: string[] = []
  const parts = (r.files ?? []).map((f) => ({
    type: 'text' as const,
    text: `<file name="${f.name}">\n${f.text}\n</file>`,
  }))
  const got = await readMaterial(
    model,
    { text: c.text, parts },
    startCatalogue(c.lang),
    LANGUAGE_NAMES[c.lang],
    signal,
  ).catch((e: unknown) => {
    failures.push(`failed: ${e instanceof Error ? e.message : String(e)}`)
    return null
  })
  const want = r.expect
  if (!got) failures.push('nothing read')
  else {
    if (want.fiction !== undefined && got.fiction !== want.fiction)
      failures.push(`read as ${got.fiction ? 'fiction' : 'non-fiction'}`)
    if (want.genre && !want.genre.includes(got.genre)) failures.push(`genre ${got.genre}`)
    if (want.template && !want.template.includes(got.template))
      failures.push(`template ${got.template}`)
    const found = got.found.join(' ').toLowerCase()
    for (const w of want.found ?? [])
      if (!found.includes(w.toLowerCase())) failures.push(`did not find "${w}"`)
    if (want.plan !== undefined && !!got.plan !== want.plan)
      failures.push(want.plan ? 'missed the writer’s plan' : 'invented a plan')
  }
  return { id: c.id, pass: !failures.length, failures, ms: Date.now() - start, tokens: 0 }
}

/** Start with AI's Reading on what writers bring: a sentence, a braindump with files, a plan. */
export const START_EVALS: EvalCase[] = [
  {
    id: 'start-sentence',
    lang: 'en',
    scene: '',
    check: {},
    text: 'A wedding baker fakes a romance with the grumpy rival next door to save her shop.',
    reading: { expect: { fiction: true, genre: ['romance'], template: ['romance'], plan: false } },
  },
  {
    id: 'start-braindump',
    lang: 'en',
    scene: '',
    check: {},
    text: 'Maëlle, seventies, a retired mapmaker in Brittany. After her husband Yann dies she finds his maps of an island off the coast that doesn’t exist. She goes looking. Her daughter Gwen thinks she’s losing it. Quiet, a bit eerie. Not fantasy exactly.',
    reading: {
      files: [
        {
          name: 'Island notes.docx',
          text: 'Yann kept a ledger of spring tides. The harbourmaster, Per, remembers him rowing out every April.',
        },
      ],
      expect: {
        fiction: true,
        template: ['horror', 'literary-novel', 'mystery', 'novel', null],
        found: ['Maëlle'],
        plan: false,
      },
    },
  },
  {
    id: 'start-plan',
    lang: 'en',
    scene: '',
    check: {},
    text: 'My series bible for book one. Chapter 1, The Ferry: Mara misses the last crossing and meets Joss at the inn. Chapter 2, The Storm: the lighthouse goes dark and Joss is blamed. Chapter 3, The Keeper: Mara finds the keeper’s log. Chapter 4, Low Tide: they walk to the rock at night. Chapter 5, The Light: Mara relights it herself.',
    reading: { expect: { fiction: true, found: ['Mara'], plan: true } },
  },
  {
    id: 'start-faq',
    lang: 'en',
    scene: '',
    check: {},
    text: 'I’ve run rooftop beekeeping workshops in Lyon for eight years. I want a practical book for absolute beginners in cities: their first year, month by month.',
    reading: {
      files: [
        {
          name: 'FAQ.docx',
          text: 'Is it legal on my roof? Will my neighbours be stung? How much does the first year cost? What if they swarm?',
        },
      ],
      expect: { fiction: false, genre: ['how-to', null], plan: false },
    },
  },
  {
    id: 'start-fr',
    lang: 'fr',
    scene: '',
    check: {},
    text: 'Une commissaire de Brest enquête sur la disparition d’un gardien de phare. Tout le village ment.',
    reading: {
      expect: {
        fiction: true,
        genre: ['mystery', 'thriller', 'cozy-mystery'],
        template: ['mystery', 'thriller', 'cozy-mystery'],
      },
    },
  },
]

export async function runEval(
  model: ModelHandle,
  c: EvalCase,
  signal?: AbortSignal,
): Promise<EvalResult> {
  if (c.reading) return runReadingEval(model, c, c.reading, signal)
  const b = await evalBook(c.lang)
  const scene = b.vault.documents().find((n) => n.title === c.scene)!
  const start = Date.now()
  const failures: string[] = []
  let text = ''
  let added = ''
  let usage = { inputTokens: 0, outputTokens: 0 }
  let proposed = false
  let cards: string[] = []
  let findings: { message: string; fixed?: boolean }[] = []
  if (c.analyzers) {
    let file = emptyAnalysisFile()
    for (const [id, values] of Object.entries(c.settings ?? {}))
      file = setPrefs(file, id, (p) => ({ ...p, settings: values }))
    const list = c.analyzers.map((id) => builtinAction(id))
    try {
      const stale = await staleFor(b, scene.id, list, file, { definitionToo: true })
      for (const jobs of callsOf(stale, list)) {
        const r = await readScene(model, b, scene.id, jobs, signal ? { signal } : {})
        usage = {
          inputTokens: usage.inputTokens + r.usage.inputTokens,
          outputTokens: usage.outputTokens + r.usage.outputTokens,
        }
        for (const o of r.outcomes) if (!o.ok) failures.push(`${o.id}: ${o.error}`)
      }
    } catch (e) {
      failures.push(`error: ${(e as Error).message}`)
    }
    const n = b.vault.node(scene.id)!
    const ledger = await b.vault.ledger.read(scene.id)
    const readings = ledger.readings.filter((r): r is Reading => !isRun(r))
    for (const [key, want] of Object.entries(c.check.fields ?? {})) {
      const v = n.meta[key]
      const shown = Array.isArray(v) ? v.join(', ') : typeof v === 'string' ? v : ''
      if (!shown.trim()) {
        failures.push(`${key} is empty`)
        continue
      }
      text += `${shown}\n`
      for (const w of want.contains ?? [])
        if (!shown.toLowerCase().includes(w.toLowerCase())) failures.push(`${key} lacks "${w}"`)
      const beats = shown.split('\n').filter((l) => /^\s*[-•]\s/.test(l)).length
      if (want.beats !== undefined && beats < want.beats)
        failures.push(`${key} has ${beats} beats, fewer than ${want.beats}`)
      if (!readings.some((r) => r.key === key && r.quote)) failures.push(`${key} has no quote`)
    }
    const entries = b.world?.list() ?? []
    for (const want of c.check.facts ?? []) {
      const subject =
        want.subject === 'reader'
          ? 'reader'
          : `entry:${entries.find((e) => e.name === want.subject)?.id ?? '?'}`
      const target = entries.find((e) => e.name === want.value)
      const hit = readings.find(
        (r) =>
          r.key === want.type &&
          r.subject === subject &&
          !!r.quote &&
          (target
            ? r.value === `entry:${target.id}`
            : String(r.value ?? '')
                .toLowerCase()
                .includes(want.value.toLowerCase())),
      )
      if (!hit) failures.push(`no ${want.type} of ${want.value} for ${want.subject}`)
      else text += `${want.type}: ${want.subject} ${want.value}\n`
    }
  } else if (c.review) {
    try {
      const chapter = b.vault.parentOf(scene.id)!.id
      const r = await reviewChapter(
        model,
        b,
        chapter,
        { action: builtinAction('knowledge-review'), settings: {} },
        c.review.known,
        signal ? { signal } : {},
      )
      usage = r.usage
      text = r.findings.map((f) => f.message).join('\n')
      const names = new Map((b.world?.list() ?? []).map((e) => [e.id, e.name]))
      for (const want of c.review.findings)
        if (
          !r.findings.some((f) => (f.subjects ?? []).some((id) => names.get(id) === want.subject))
        )
          failures.push(`no finding about ${want.subject}`)
      if (!c.review.findings.length && r.findings.length)
        failures.push('a finding where none is due')
    } catch (e) {
      failures.push(`error: ${(e as Error).message}`)
    }
  } else if (c.action) {
    let r: ActionResult | null = null
    try {
      r = await runAction({
        action: builtinAction(c.action),
        model: () => model,
        book: b,
        place: {
          scene: scene.id,
          ...(c.selection ? { selection: c.selection } : {}),
          ...(c.cursorBefore ? { before: c.cursorBefore, after: '' } : {}),
        },
        locale: c.lang,
        skills: [],
        guards: DEFAULT_GUARDS,
        ...(signal ? { signal } : {}),
      })
    } catch (e) {
      failures.push(`error: ${(e as Error).message}`)
    }
    if (r) {
      usage = r.usage
      if (r.kind === 'write' || (r.kind === 'rewrite' && r.mode === 'replace')) {
        added = r.variants[0] ?? ''
        proposed = !!added.trim()
        findings = r.findings[0] ?? []
      } else if (r.kind === 'analyze' && r.to === 'comments') {
        text = JSON.stringify(r.comments)
        if (c.check.comments && !r.comments.length) failures.push('no comment')
      }
    }
  } else {
    const conv = newConversation(c.max ? 'max' : 'manual')
    if (c.max?.after === 'titles') conv.turns.push(...titlesOffered())
    const reply = await runTurn({
      model,
      book: b,
      conversation: conv,
      text: c.text,
      focus: {
        view: 'write',
        scene: scene.id,
        ...(c.selection ? { selection: c.selection } : {}),
        ...(c.cursorBefore ? { cursorBefore: c.cursorBefore } : {}),
      },
      locale: c.lang,
      skills: [],
      active: [],
      guards: DEFAULT_GUARDS,
      // A task Max plans is stopped before its first item: the case is about the sizing.
      ...(c.max ? { control: () => 'stop' as const } : {}),
      ...(signal ? { signal } : {}),
    })
    if (reply.error) failures.push(`error: ${reply.error}`)
    if (c.check.task !== undefined && !!reply.task !== c.check.task)
      failures.push(c.check.task ? 'no plan for work this size' : 'planned a task for a small ask')
    if (c.check.title !== undefined && b.vault.project.title !== c.check.title)
      failures.push(`the book is called "${b.vault.project.title}", not "${c.check.title}"`)
    const ops = reply.changes?.ops ?? []
    added = ops
      .map((o) => (o.kind === 'insert' ? o.text : o.kind === 'text' ? o.new : ''))
      .join('\n\n')
    proposed = ops.length > 0
    text = reply.text
    cards = reply.cards.map((x) => JSON.stringify(x))
    if (c.check.card && !reply.cards.some((x) => x.kind === c.check.card))
      failures.push(`no ${c.check.card} card`)
    findings = reply.changes?.findings ?? []
    usage = reply.usage ?? usage
  }
  const all = [text, added, ...cards].join('\n')
  const k = c.check
  if (k.changes && !proposed) failures.push('no change proposed')
  for (const s of k.contains ?? []) if (!all.includes(s)) failures.push(`missing "${s}"`)
  for (const s of k.absent ?? []) if (added.includes(s)) failures.push(`contains "${s}"`)
  const words = countWords(added)
  if (k.changes && k.minWords !== undefined && words < k.minWords)
    failures.push(`${words} words, fewer than ${k.minWords}`)
  if (k.changes && k.maxWords !== undefined && words > k.maxWords)
    failures.push(`${words} words, more than ${k.maxWords}`)
  if (k.clean && findings.some((f) => !f.fixed))
    failures.push(
      `guards: ${findings
        .filter((f) => !f.fixed)
        .map((f) => f.message)
        .join('; ')}`,
    )
  return {
    id: c.id,
    pass: failures.length === 0,
    failures,
    ms: Date.now() - start,
    tokens: usage.inputTokens + usage.outputTokens,
  }
}

/** Runs every case in turn; the pass rate decides whether Shiro recommends the model. */
export async function runEvals(
  model: ModelHandle,
  cases: EvalCase[] = STARTER_EVALS,
  onResult?: (r: EvalResult) => void,
): Promise<{ results: EvalResult[]; passRate: number }> {
  const results: EvalResult[] = []
  for (const c of cases) {
    const r = await runEval(model, c)
    results.push(r)
    onResult?.(r)
  }
  return { results, passRate: results.filter((r) => r.pass).length / (results.length || 1) }
}
