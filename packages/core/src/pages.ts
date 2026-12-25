import { langOf } from './language'
import { bookOf, type BookSettings } from './book'
import type { BinderNode, Vault } from './vault/vault'

/**
 * The book's pages before and after the story (docs/write/book-pages.md): front matter (copyright,
 * dedication, contents, a map) and back matter (acknowledgements, about the author, also by). Each
 * page is a file in `Front matter` or `Back matter`, beside `Manuscript`, in the order the book
 * prints them. Some are written by the writer like a scene (a dedication, acknowledgements); others
 * are made at export from Publish › Details (copyright, contents, about the author), and their file
 * only holds their place. A page with `off: true` is listed but left out until switched on. The
 * title page is the book's own and is always first; the cover sits before it once there is one.
 */

/** Pages Shiro makes at export from the book's details; their file only says where they go. */
export const MADE_PAGES = [
  'copyright',
  'contents',
  'notes',
  'bibliography',
  'index',
  'reading-order',
  'also-by',
  'teaser',
  'about',
  'newsletter',
] as const
export type MadePage = (typeof MADE_PAGES)[number]

/** Pages the writer writes, as a scene is written. `page` is one of their own naming. */
export const WRITTEN_PAGES = [
  'dedication',
  'epigraph',
  'content-note',
  'authors-note',
  'foreword',
  'preface',
  'introduction',
  'abstract',
  'acknowledgements',
  'map',
  'cast',
  'setting',
  'afterword',
  'historical-note',
  'glossary',
  'appendix',
  'previously-published',
  'page',
] as const
export type WrittenPage = (typeof WRITTEN_PAGES)[number]

export type PageKind = MadePage | WrittenPage
export type PageSide = 'front' | 'back'

export const isMadePage = (k: unknown): k is MadePage =>
  typeof k === 'string' && (MADE_PAGES as readonly string[]).includes(k)
export const isBookPageKind = (k: unknown): k is PageKind =>
  isMadePage(k) || (typeof k === 'string' && (WRITTEN_PAGES as readonly string[]).includes(k))

/** Where a page usually goes, when added on its own (`addPage`). */
export const PAGE_SIDE: Record<PageKind, PageSide> = {
  copyright: 'front',
  contents: 'front',
  dedication: 'front',
  epigraph: 'front',
  'content-note': 'front',
  'authors-note': 'front',
  foreword: 'front',
  preface: 'front',
  introduction: 'front',
  abstract: 'front',
  map: 'front',
  cast: 'front',
  setting: 'front',
  acknowledgements: 'back',
  afterword: 'back',
  'historical-note': 'back',
  glossary: 'back',
  appendix: 'back',
  'previously-published': 'back',
  notes: 'back',
  bibliography: 'back',
  index: 'back',
  'reading-order': 'back',
  'also-by': 'back',
  teaser: 'back',
  about: 'back',
  newsletter: 'back',
  page: 'back',
}

/**
 * The usual order on each side, as printed books have it (Chicago Manual of Style, 1.4): a page
 * added on its own goes before the first one that comes after it here.
 */
export const PAGE_ORDER: readonly PageKind[] = [
  'copyright',
  'content-note',
  'dedication',
  'epigraph',
  'contents',
  'abstract',
  'foreword',
  'preface',
  'introduction',
  'authors-note',
  'map',
  'cast',
  'setting',
  'afterword',
  'historical-note',
  'acknowledgements',
  'glossary',
  'appendix',
  'previously-published',
  'page',
  'notes',
  'bibliography',
  'index',
  'about',
  'reading-order',
  'also-by',
  'teaser',
  'newsletter',
]

const NAMES: Record<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', Record<PageKind, string>> = {
  en: {
    copyright: 'Copyright',
    contents: 'Contents',
    notes: 'Notes',
    bibliography: 'Bibliography',
    index: 'Index',
    'reading-order': 'Reading order',
    'also-by': 'Also by',
    teaser: 'Next book',
    about: 'About the author',
    newsletter: 'Newsletter',
    dedication: 'Dedication',
    epigraph: 'Epigraph',
    'content-note': 'Content note',
    'authors-note': "Author's note",
    foreword: 'Foreword',
    preface: 'Preface',
    introduction: 'Introduction',
    abstract: 'Abstract',
    acknowledgements: 'Acknowledgements',
    map: 'Map',
    cast: 'Characters',
    setting: 'Setting and time',
    afterword: 'Afterword',
    'historical-note': 'Historical note',
    glossary: 'Glossary',
    appendix: 'Appendix',
    'previously-published': 'Previously published',
    page: 'Page',
  },
  fr: {
    copyright: 'Droits',
    contents: 'Table des matières',
    notes: 'Notes',
    bibliography: 'Bibliographie',
    index: 'Index',
    'reading-order': 'Ordre de lecture',
    'also-by': 'Du même auteur',
    teaser: 'Prochain livre',
    about: "À propos de l'auteur",
    newsletter: "Lettre d'information",
    dedication: 'Dédicace',
    epigraph: 'Épigraphe',
    'content-note': 'Avertissement',
    'authors-note': "Note de l'auteur",
    foreword: 'Avant-propos',
    preface: 'Préface',
    introduction: 'Introduction',
    abstract: 'Résumé',
    acknowledgements: 'Remerciements',
    map: 'Carte',
    cast: 'Personnages',
    setting: 'Lieu et époque',
    afterword: 'Postface',
    'historical-note': 'Note historique',
    glossary: 'Glossaire',
    appendix: 'Annexe',
    'previously-published': 'Publications originales',
    page: 'Page',
  },
  de: {
    copyright: 'Impressum',
    contents: 'Inhalt',
    notes: 'Anmerkungen',
    bibliography: 'Literaturverzeichnis',
    index: 'Register',
    'reading-order': 'Lesereihenfolge',
    'also-by': 'Ebenfalls erschienen',
    teaser: 'Das nächste Buch',
    about: 'Über den Autor',
    newsletter: 'Newsletter',
    dedication: 'Widmung',
    epigraph: 'Motto',
    'content-note': 'Inhaltshinweis',
    'authors-note': 'Anmerkung des Autors',
    foreword: 'Geleitwort',
    preface: 'Vorwort',
    introduction: 'Einleitung',
    abstract: 'Zusammenfassung',
    acknowledgements: 'Danksagung',
    map: 'Karte',
    cast: 'Figuren',
    setting: 'Ort und Zeit',
    afterword: 'Nachwort',
    'historical-note': 'Historische Anmerkung',
    glossary: 'Glossar',
    appendix: 'Anhang',
    'previously-published': 'Erstveröffentlichungen',
    page: 'Seite',
  },
  es: {
    copyright: 'Créditos',
    contents: 'Índice',
    notes: 'Notas',
    bibliography: 'Bibliografía',
    index: 'Índice analítico',
    'reading-order': 'Orden de lectura',
    'also-by': 'Del mismo autor',
    teaser: 'Próximo libro',
    about: 'Sobre el autor',
    newsletter: 'Boletín',
    dedication: 'Dedicatoria',
    epigraph: 'Epígrafe',
    'content-note': 'Advertencia de contenido',
    'authors-note': 'Nota del autor',
    foreword: 'Prólogo',
    preface: 'Prefacio',
    introduction: 'Introducción',
    abstract: 'Resumen',
    acknowledgements: 'Agradecimientos',
    map: 'Mapa',
    cast: 'Personajes',
    setting: 'Lugar y época',
    afterword: 'Posfacio',
    'historical-note': 'Nota histórica',
    glossary: 'Glosario',
    appendix: 'Apéndice',
    'previously-published': 'Publicaciones originales',
    page: 'Página',
  },
  hi: {
    copyright: 'कॉपीराइट',
    contents: 'विषय-सूची',
    notes: 'टिप्पणियाँ',
    bibliography: 'संदर्भ-ग्रंथ सूची',
    index: 'अनुक्रमणिका',
    'reading-order': 'पढ़ने का क्रम',
    'also-by': 'लेखक की अन्य किताबें',
    teaser: 'अगली किताब',
    about: 'लेखक के बारे में',
    newsletter: 'न्यूज़लेटर',
    dedication: 'समर्पण',
    epigraph: 'आरंभिक उद्धरण',
    'content-note': 'सामग्री चेतावनी',
    'authors-note': 'लेखक की ओर से',
    foreword: 'प्राक्कथन',
    preface: 'प्रस्तावना',
    introduction: 'परिचय',
    abstract: 'सार',
    acknowledgements: 'आभार',
    map: 'नक्शा',
    cast: 'पात्र',
    setting: 'स्थान और काल',
    afterword: 'पश्चलेख',
    'historical-note': 'ऐतिहासिक टिप्पणी',
    glossary: 'शब्दावली',
    appendix: 'परिशिष्ट',
    'previously-published': 'पहले प्रकाशित',
    page: 'पृष्ठ',
  },
  ja: {
    copyright: '奥付',
    contents: '目次',
    notes: '注',
    bibliography: '参考文献',
    index: '索引',
    'reading-order': '読む順番',
    'also-by': '同じ著者の作品',
    teaser: '次巻予告',
    about: '著者について',
    newsletter: 'ニュースレター',
    dedication: '献辞',
    epigraph: 'エピグラフ',
    'content-note': '内容に関するご注意',
    'authors-note': '著者より',
    foreword: '序文',
    preface: 'まえがき',
    introduction: 'はじめに',
    abstract: '要旨',
    acknowledgements: '謝辞',
    map: '地図',
    cast: '登場人物',
    setting: '舞台と時代',
    afterword: 'あとがき',
    'historical-note': '歴史的背景について',
    glossary: '用語集',
    appendix: '付録',
    'previously-published': '初出一覧',
    page: 'ページ',
  },
}

/** A page's name in the book's language: "Acknowledgements", "Remerciements". */
export const pageName = (kind: PageKind, language: string | undefined) =>
  NAMES[langOf(language)][kind]

// Only the Latin accents go: Devanagari vowel signs and Japanese voicing marks are letters there
// ("सार" is not "सर", "がき" is not "かき").
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, "'")
    .replace(/[.:。：।]+$/, '')
    .trim()
    .toLocaleLowerCase()

/**
 * The page a heading names, in the book's language or in English ("Dedication", "Remerciements",
 * "Acknowledgments"), case and accents aside: a heading of an uploaded file that is a page the
 * writer writes, not a chapter. Only pages the writer writes: one Shiro makes holds no text.
 */
export function pageOfTitle(title: string, language: string | undefined): PageKind | null {
  const t = fold(title)
  if (!t) return null
  const tables = [NAMES[langOf(language)], NAMES.en]
  for (const kind of WRITTEN_PAGES) {
    if (kind === 'page') continue
    if (tables.some((names) => fold(names[kind]) === t)) return kind
  }
  // The American spelling.
  if (t === 'acknowledgments') return 'acknowledgements'
  return null
}

/** One of the book's pages, as `bookPages` reads it. */
export interface BookPage {
  node: BinderNode
  /** What the page is; `page` for a folder or page of the writer's own naming. */
  kind: PageKind
  side: PageSide
  made: boolean
  /** Listed but left out until switched on. */
  off: boolean
}

const pageOf = (node: BinderNode, side: PageSide): BookPage => {
  const kind = isBookPageKind(node.meta.page) ? node.meta.page : 'page'
  return { node, kind, side, made: isMadePage(kind), off: node.meta.off === true }
}

/** The book's pages on each side of the story, in the order they print. */
export function bookPages(v: Vault): { front: BookPage[]; back: BookPage[] } {
  return {
    front: (v.frontMatter?.children ?? []).map((n) => pageOf(n, 'front')),
    back: (v.backMatter?.children ?? []).map((n) => pageOf(n, 'back')),
  }
}

/** One page of a book's starting set: on its usual side unless `side` says, `off` to wait. */
export interface PageSpec {
  kind: PageKind
  side?: PageSide
  off?: boolean
}

const p = (kind: PageKind, more: Omit<PageSpec, 'kind'> = {}): PageSpec => ({ kind, ...more })
const NOVEL_FRONT = [p('copyright'), p('dedication'), p('epigraph', { off: true }), p('contents')]
const NOVEL_BACK = [p('acknowledgements'), p('about'), p('also-by')]

/**
 * The pages a new book starts with, by its genre (docs/write/book-pages.md): what a published book
 * of the kind usually has. A blank book has none (only its title page); `setUpPages` is called
 * only for a book made from a template.
 */
export function defaultPages(book: Pick<BookSettings, 'genre' | 'fiction' | 'shape' | 'format'>) {
  const g = book.genre ?? ''
  if (book.format === 'screenplay' || g === 'feature-film' || g === 'tv-hour' || g === 'half-hour')
    return []
  if (book.format === 'stage-play' || g === 'one-act-play' || g === 'full-length-play')
    return [p('cast'), p('setting', { off: true })]
  switch (g) {
    case 'historical':
      return [...NOVEL_FRONT, p('historical-note'), ...NOVEL_BACK]
    case 'fantasy':
    case 'science-fiction':
      return [
        ...NOVEL_FRONT,
        p('map'),
        p('cast', { off: true }),
        p('glossary', { off: true }),
        ...NOVEL_BACK,
      ]
    case 'romance':
    case 'romantasy':
      return [
        p('copyright'),
        p('content-note', { off: true }),
        p('dedication'),
        p('epigraph', { off: true }),
        p('contents'),
        ...(g === 'romantasy' ? [p('map')] : []),
        ...NOVEL_BACK,
        p('teaser'),
        p('newsletter'),
      ]
    case 'memoir':
      return [
        p('copyright'),
        p('dedication'),
        p('epigraph', { off: true }),
        p('contents'),
        p('authors-note'),
        p('acknowledgements'),
        p('about'),
      ]
    case 'how-to':
    case 'narrative':
      return [
        p('copyright'),
        p('dedication', { off: true }),
        p('contents'),
        p('foreword', { off: true }),
        p('introduction'),
        p('acknowledgements'),
        p('notes'),
        p('bibliography'),
        p('index'),
        p('about'),
      ]
    case 'essays':
      return [
        p('copyright'),
        p('dedication'),
        p('contents'),
        p('acknowledgements'),
        p('previously-published', { off: true }),
        p('about'),
      ]
    case 'academic':
      return [
        p('abstract'),
        p('acknowledgements', { side: 'front' }),
        p('contents'),
        p('bibliography'),
        p('appendix', { off: true }),
      ]
  }
  if (book.shape === 'collection')
    return [
      p('copyright'),
      p('dedication'),
      p('contents'),
      p('acknowledgements'),
      p('previously-published', { off: true }),
      p('about'),
    ]
  if (book.fiction === false)
    return [p('copyright'), p('contents'), p('introduction'), p('acknowledgements'), p('about')]
  return [...NOVEL_FRONT, ...NOVEL_BACK]
}

/** The text a written page starts with: the dedication and epigraph already set in Details. */
function startText(v: Vault, kind: PageKind): string {
  const publish = (v.project.publish ?? {}) as Record<string, unknown>
  if (kind === 'dedication' || kind === 'epigraph')
    return typeof publish[kind] === 'string' ? (publish[kind] as string) : ''
  return ''
}

/** Puts in a new book's pages (`defaultPages`), unless it has some already. */
export async function setUpPages(v: Vault): Promise<void> {
  if (v.frontMatter?.children.length || v.backMatter?.children.length) return
  for (const spec of defaultPages(bookOf(v.project, v.series))) {
    const side = spec.side ?? PAGE_SIDE[spec.kind]
    await v.createPage(
      side,
      pageName(spec.kind, v.project.language),
      { page: spec.kind, ...(spec.off ? { off: true } : {}) },
      startText(v, spec.kind),
    )
  }
}

/**
 * Adds a page (New › Book page): on its usual side, before the first page that usually comes after
 * it. A page Shiro makes that the book has already is switched on and returned as it is.
 */
export async function addPage(
  v: Vault,
  kind: PageKind,
  opts: { side?: PageSide; title?: string } = {},
): Promise<BinderNode> {
  const side = opts.side ?? PAGE_SIDE[kind]
  const list = bookPages(v)[side]
  const have = kind !== 'page' ? list.find((x) => x.kind === kind) : undefined
  if (have && (have.made || kind === 'dedication' || kind === 'epigraph')) {
    if (have.off) await setPageOff(v, have.node.id, false)
    return have.node
  }
  const rank = PAGE_ORDER.indexOf(kind)
  const at = list.findIndex((x) => PAGE_ORDER.indexOf(x.kind) > rank)
  return v.createPage(
    side,
    opts.title ?? pageName(kind, v.project.language),
    { page: kind },
    startText(v, kind),
    at < 0 ? undefined : at,
  )
}

/** Switches a page on or off: off, it stays listed and out of the book. */
export async function setPageOff(v: Vault, id: string, off: boolean): Promise<void> {
  await v.updateMeta(id, { off: off ? true : undefined })
}

/** Moves a folder of the writer's (appendices, say) from the story into the back matter. */
export async function moveToBackMatter(v: Vault, id: string): Promise<void> {
  const folder = await v.matterFolder('back')
  await v.move(id, folder.id, folder.children.length)
}
