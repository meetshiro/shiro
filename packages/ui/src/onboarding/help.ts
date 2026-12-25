import { langOf } from '@shiro/core'
// The help pages on meetshiro.com (docs/onboarding): the app links to them rather than carrying its
// own copy, and ⌘K lists the ones whose name or words match what was typed. Each page's address is
// set here, in every language, as the help pages on meetshiro.com name it.

export const SITE = 'https://meetshiro.com'

export interface HelpPage {
  /** i18n key under `help.pages.`, with `title` and `words` (what people type to find it). */
  key: string
  /** Hindi and Japanese pages keep the English slug (the site names them so). */
  slug: { en: string; fr: string; de: string; es: string }
}

export const HELP_PAGES: HelpPage[] = [
  {
    key: 'gettingStarted',
    slug: { en: 'getting-started', fr: 'premiers-pas', de: 'erste-schritte', es: 'primeros-pasos' },
  },
  {
    key: 'lenses',
    slug: { en: 'lenses', fr: 'les-vues', de: 'ansichten', es: 'vistas' },
  },
  {
    key: 'board',
    slug: { en: 'board', fr: 'tableau', de: 'board', es: 'tablero' },
  },
  {
    key: 'search',
    slug: {
      en: 'search-and-commands',
      fr: 'recherche-et-commandes',
      de: 'suche-und-befehle',
      es: 'busqueda-y-comandos',
    },
  },
  {
    key: 'focus',
    slug: {
      en: 'focus-and-sprints',
      fr: 'concentration-et-sprints',
      de: 'fokus-und-sprints',
      es: 'concentracion-y-sprints',
    },
  },
  {
    key: 'askShiro',
    slug: { en: 'ask-shiro', fr: 'demander-a-shiro', de: 'shiro-fragen', es: 'preguntar-a-shiro' },
  },
  {
    key: 'models',
    slug: {
      en: 'choose-a-model',
      fr: 'choisir-un-modele',
      de: 'modell-waehlen',
      es: 'elegir-un-modelo',
    },
  },
  {
    key: 'aiOff',
    slug: {
      en: 'turn-ai-off',
      fr: 'desactiver-l-ia',
      de: 'ki-ausschalten',
      es: 'desactivar-la-ia',
    },
  },
  {
    key: 'files',
    slug: {
      en: 'files-history-and-trash',
      fr: 'fichiers-historique-et-corbeille',
      de: 'dateien-verlauf-und-papierkorb',
      es: 'archivos-historial-y-papelera',
    },
  },
  {
    key: 'export',
    slug: {
      en: 'export-your-book',
      fr: 'exporter-votre-livre',
      de: 'buch-exportieren',
      es: 'exportar-tu-libro',
    },
  },
  {
    key: 'encryptedBooks',
    slug: {
      en: 'encrypted-books',
      fr: 'livres-chiffres',
      de: 'verschluesselte-buecher',
      es: 'libros-cifrados',
    },
  },
  { key: 'carnet', slug: { en: 'carnet', fr: 'carnet', de: 'carnet', es: 'carnet' } },
]

const SECTION = {
  en: '/help/',
  fr: '/fr/mode-d-emploi/',
  de: '/de/hilfe/',
  es: '/es/ayuda/',
  hi: '/hi/help/',
  ja: '/ja/help/',
}

/** The help's address in the interface's language (English for any language the site lacks). */
export function helpUrl(locale: string, page?: HelpPage): string {
  const lang = langOf(locale)
  const slug = page ? (lang === 'hi' || lang === 'ja' ? page.slug.en : page.slug[lang]) : ''
  return `${SITE}${SECTION[lang]}${page ? `${slug}/` : ''}`
}

/**
 * Lower case without Latin accents. Only the Latin combining accents go: Devanagari vowel signs and
 * Japanese voicing marks are part of the letter, and dropping them would make other words.
 */
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()

/** Japanese (kanji or kana) is written without spaces between words. */
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter('ja', { granularity: 'word' })
    : null

/** The words of a text: split at spaces and punctuation, and Japanese cut into its words. */
function wordsOf(text: string): string[] {
  const parts = fold(text)
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean)
  if (!segmenter) return parts
  return parts.flatMap((p) =>
    CJK.test(p) ? [...segmenter.segment(p)].filter((s) => s.isWordLike).map((s) => s.segment) : [p],
  )
}

/** A Japanese word without the kana that inflect it (書き出す → 書き出), to find 書き出し too. */
const stem = (w: string) =>
  /\p{Script=Han}/u.test(w) ? w.replace(/\p{Script=Hiragana}+$/u, '') || w : w

/** Words a question is made of that say nothing about what it asks, in each language. */
const SMALL = new Set(
  (
    'a an the and or to of in on at for is are do does did can could how what where when why which ' +
    'who i my me it its this that with without from get go gone use using want need there'
  )
    .concat(
      ' le la les un une des de du et ou en au aux a est sont comment quoi ou quand pourquoi quel ' +
        'quelle qui je j me mon ma mes ce cet cette avec sans pour par sur dans faire peut on il y',
    )
    .concat(
      ' der die das ein eine einen und oder zu im in am an auf für ist sind wie was wo wann warum ' +
        'welche wer ich mein meine mich es mit ohne von kann man',
    )
    .concat(
      ' el la los las un una unos y o a al del en con sin por para es son como que donde cuando ' +
        'por qué cual quien yo mi mis me lo se puedo hacer',
    )
    .concat(
      ' क्या कैसे कहाँ कहां कब क्यों कौन कौनसा कौन-सा मैं मेरा मेरी मेरे मुझे यह वह ये वो इस उस का की ' +
        'के को में से पर और या है हैं था थी थे हो कर करें करूँ करूं करना करता करती करते सकता सकती ' +
        'सकते हूँ हूं ने एक तो भी अपना अपनी अपने जो कोई गया गई गए',
    )
    .concat(
      ' の を に は が で と へ も か や な ね よ から まで より だ です ます ました ません する します ' +
        'し した して したい さ れ た て い ま ない たい でき できる できます どう どうやって どこ いつ なぜ ' +
        '何 なに どの どれ どんな 誰 私 これ それ あれ この その あの ため 方法 やり方 には ください',
    )
    .split(' ')
    .filter(Boolean)
    .map(fold),
)

/**
 * The pages that answer what was typed, best first. Each word that means something must start a
 * word of the page's title or its search words, though a long question may miss one, so "how do
 * I turn AI off" finds its page as well as "export" does. At most `max`.
 */
export function matchHelp(
  query: string,
  text: (page: HelpPage) => { title: string; words: string },
  max = 3,
): HelpPage[] {
  const typed = wordsOf(query).filter((w) => !SMALL.has(w))
  // One kanji can be a whole word (本, 章); one Latin letter says nothing.
  if (!typed.length || (typed.join('').length < 2 && !/\p{Script=Han}/u.test(typed[0]!))) return []
  // Japanese words are found inside the page's words, by their stem; others start a page's word.
  const hits = (w: string, list: string[]) =>
    CJK.test(w) ? list.some((a) => a.includes(stem(w))) : list.some((a) => a.startsWith(w))
  const scored: { page: HelpPage; score: number }[] = []
  for (const page of HELP_PAGES) {
    const { title, words } = text(page)
    const inTitle = wordsOf(title)
    const all = [...inTitle, ...wordsOf(words)]
    const found = typed.filter((w) => hits(w, all)).length
    // A word or two must all match; a longer question may carry one word the page lacks.
    if (found < (typed.length >= 3 ? typed.length - 1 : typed.length)) continue
    const score = found * 10 + typed.filter((w) => hits(w, inTitle)).length
    scored.push({ page, score })
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((s) => s.page)
}
