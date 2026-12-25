import { hindiDesign } from '../hindi/book'
import { isLanguage, langOf } from '../language'
import { indentJapanese } from '../japanese/book'
import { bookNames, bookOf, isScriptFormat, sceneFormat, typeOf } from '../book'
import { chapterWordIn, numbered, type ChapterWord } from '../vault/names'
import type { BinderNode, Vault } from '../vault/vault'
import {
  isNoteStyle,
  referenceSortKey,
  renderInText,
  renderNote,
  renderReference,
  type CitationStyle,
  type CslItem,
} from '../world/citations'
import { spaceBeforeMarks, spellingOf, type Spelling } from '../spelling'
import { LANGUAGE_TAGS, type BookLanguage } from '../translations'
import { authorOf, addressText, type BookPenName, type OwnAuthorDetails } from '../pennames'
import type { Block, Book, BookMeta, Note, Run, Section, SectionImage, SectionKind } from './ast'
import { BookIndex, indexKeys, type IndexTarget } from './bookindex'
import {
  inlineMarkdown,
  parseBody,
  withAttribution,
  type CiteRender,
  type ParseContext,
} from './markdown'
import { capitalize, germanOrdinal, numberWord, roman, spanishOrdinal } from './numbers'
import { leftOut, type CompileSettings, type Numbering } from './presets'
import { STORE_NAMES, type StoreId } from './editions'
import type { Design } from './styles'
import { typicalAgeRange, type OwnAgeRange } from './audience'
import { scriptStyle } from '../script/fountain'
import { bookPages, type BookPage, type MadePage, type PageKind, type PageSide } from '../pages'

/** Publishing details, stored under `publish` in `.shiro/project.json`. */
export interface PublishInfo {
  subtitle?: string
  /**
   * The copy of the book's pen name (docs/pen-names): the book's author. Read it with
   * `authorOf`, which also applies what the book sets for itself in `own`.
   */
  penName?: BookPenName
  /** The pen name was chosen for this book in Details, not taken from its series. */
  penNameOwn?: boolean
  /** About the author, Also by and the newsletter, set for this book only. */
  own?: OwnAuthorDetails
  /** Print ISBN, and the ebook's own ISBN when it has one. */
  isbn?: string
  ebookIsbn?: string
  publisher?: string
  genre?: string
  description?: string
  keywords?: string[]
  /** Copyright year; this year when absent. */
  year?: string
  dedication?: string
  epigraph?: string
  /** The cover image, a path inside the vault. */
  cover?: string
  /** What KDP asks about AI: none, AI-assisted, or AI-generated text. */
  aiUse?: 'none' | 'assisted' | 'generated'
  /** Contact lines for the first page of a standard manuscript. */
  contact?: string
  /** Where readers get this book, by store; `other` is a universal link or the writer's site. */
  stores?: Partial<Record<StoreId, string>>
  /** Answers on the KDP checklist the writer ticks by hand. */
  checked?: string[]
  /** The reading age and US grade range set by hand, for the readers it was set for (audience.ts). */
  ageRange?: OwnAgeRange
  [key: string]: unknown
}

export function readPublish(project: object): PublishInfo {
  const p = (project as { publish?: unknown }).publish
  return p && typeof p === 'object' ? (p as PublishInfo) : {}
}

export interface SeriesBookInfo {
  title: string
  number?: number
  current?: boolean
  /** Where readers get it, by store (its Details' store links). */
  links?: Partial<Record<StoreId, string>>
  /** Its description, for the next book's teaser. */
  description?: string
}

export interface SeriesContext {
  name: string
  /** This book's number in the series. */
  number?: number
  /** Every book in reading order, this one included. */
  books: SeriesBookInfo[]
}

/** A book's link for a store: that store's, else the universal one. None for a Kindle book elsewhere. */
export function storeLink(
  links: Partial<Record<StoreId, string>> | undefined,
  store: StoreId | undefined,
): string | undefined {
  const own = store ? links?.[store]?.trim() : undefined
  return own || links?.other?.trim() || undefined
}

export interface BuildInput {
  vault: Vault
  settings: CompileSettings
  publish: PublishInfo
  series?: SeriesContext | null
  /** Research sources by citation key, for citations and the bibliography. */
  sources?: Map<string, CslItem>
  citationStyle?: CitationStyle
  now?: Date
  /** Open comments, put in the Word file as comments on their passages when tracking changes. */
  comments?: { doc: string; quote: string; text: string }[]
  /** Entries print's index takes wherever the text names them (with `indexEntries` on). */
  indexTargets?: IndexTarget[]
  /** Texts in place of scenes' own, by scene id: the alternatives the settings prefer. */
  texts?: ReadonlyMap<string, string>
  /** How the book looks (its export style); absent for Shiro's Classic style. */
  design?: Design
  /** The store this ebook is for: the back matter links to it. */
  store?: StoreId
}

/** A scene's open comments as CriticMarkup notes on their passages, for Word's comments. */
function withComments(body: string, list: { quote: string; text: string }[]): string {
  let out = body
  for (const c of list) {
    const q = c.quote.trim()
    const at = q ? out.indexOf(q) : -1
    const note = `{>>${c.text.replace(/<<\}/g, '')}<<}`
    if (at < 0) continue
    out = `${out.slice(0, at)}{==${q}==}${note}${out.slice(at + q.length)}`
  }
  return out
}

/** The language the book prints its own words in: the original's, or a translation's. */
type Lang = BookLanguage

const NBSP = ' '

/** Words the compiled book prints, in each language. French puts a no-break space before colons. */
export const BOOK_STRINGS: Record<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', Record<string, string>> &
  Partial<Record<Lang, Record<string, string>>> = {
  en: {
    writtenBy: 'Written by',
    scriptMore: '(MORE)',
    scriptContd: "(CONT'D)",
    chapter: 'Chapter',
    part: 'Part',
    contents: 'Contents',
    notes: 'Notes',
    bibliography: 'Bibliography',
    index: 'Index',
    see: 'see',
    seeAlso: 'see also',
    image: 'Image: {text}',
    alsoBy: 'Also by {author}',
    readingOrder: 'The {series} in order',
    teaser: 'Coming next',
    teaserStore: 'Get {title} at {store}',
    screenFrom: 'From',
    screenTo: 'To',
    screenCc: 'Cc',
    screenDate: 'Date',
    screen_post: 'Post',
    screen_profile: 'Dating profile',
    screen_email: 'Email',
    screen_search: 'Search results',
    screen_news: 'News article',
    screen_review: 'Review',
    screen_notifications: 'Notifications',
    screen_thread: 'Comment thread',
    teaserLink: 'Find {title} here',
    about: 'About the author',
    newsletter: 'Stay in touch',
    newsletterText: 'Hear first about new books: sign up at',
    copyright: 'Copyright © {year} {author}',
    rights: 'All rights reserved.',
    isbn: 'ISBN {isbn}',
    ebookIsbn: 'Ebook ISBN {isbn}',
    published: 'Published by {publisher}',
    seriesLine: 'Book {n} of {series}',
    ai_none: 'This book was written without generative AI.',
    ai_assisted: 'The author used AI tools for feedback and editing; the text is the author’s own.',
    ai_generated: 'Parts of this text were drafted with AI tools and revised by the author.',
    fiction:
      'This is a work of fiction. Names, characters, places and incidents are products of the author’s imagination or are used fictitiously.',
  },
  fr: {
    writtenBy: 'Écrit par',
    scriptMore: '(À SUIVRE)',
    scriptContd: '(SUITE)',
    chapter: 'Chapitre',
    part: 'Partie',
    contents: 'Table des matières',
    notes: 'Notes',
    bibliography: 'Bibliographie',
    index: 'Index',
    see: 'voir',
    seeAlso: 'voir aussi',
    image: `Image${NBSP}: {text}`,
    alsoBy: `Du même auteur`,
    readingOrder: `{series}${NBSP}: ordre de lecture`,
    teaser: 'À suivre',
    teaserStore: 'Retrouvez {title} sur {store}',
    screenFrom: 'De',
    screenTo: 'À',
    screenCc: 'Cc',
    screenDate: 'Date',
    screen_post: 'Publication',
    screen_profile: 'Profil de rencontre',
    screen_email: 'E-mail',
    screen_search: 'Résultats de recherche',
    screen_news: 'Article de presse',
    screen_review: 'Avis',
    screen_notifications: 'Notifications',
    screen_thread: 'Fil de commentaires',
    teaserLink: 'Retrouvez {title} ici',
    about: 'À propos de l’auteur',
    newsletter: 'Restons en contact',
    newsletterText: `Pour être prévenu des prochains livres${NBSP}:`,
    copyright: `© {author}, {year}`,
    rights: 'Tous droits réservés.',
    isbn: `ISBN${NBSP}: {isbn}`,
    ebookIsbn: `ISBN numérique${NBSP}: {isbn}`,
    published: 'Publié par {publisher}',
    seriesLine: `{series}, tome {n}`,
    ai_none: 'Ce livre a été écrit sans IA générative.',
    ai_assisted:
      'L’auteur a utilisé des outils d’IA pour des retours et la correction ; le texte est le sien.',
    ai_generated:
      'Certains passages ont été rédigés avec des outils d’IA puis révisés par l’auteur.',
    fiction:
      'Ceci est une œuvre de fiction. Les noms, personnages, lieux et événements sont le fruit de l’imagination de l’auteur ou utilisés de manière fictive.',
  },
  es: {
    writtenBy: 'Escrito por',
    scriptMore: '(MÁS)',
    scriptContd: '(CONT.)',
    screenFrom: 'De',
    screenTo: 'Para',
    screenCc: 'CC',
    screenDate: 'Fecha',
    screen_post: 'Publicación',
    screen_profile: 'Perfil de citas',
    screen_email: 'Correo electrónico',
    screen_search: 'Resultados de búsqueda',
    screen_news: 'Artículo de prensa',
    screen_review: 'Reseña',
    screen_notifications: 'Notificaciones',
    screen_thread: 'Hilo de comentarios',
    chapter: 'Capítulo',
    part: 'Parte',
    contents: 'Índice',
    notes: 'Notas',
    bibliography: 'Bibliografía',
    index: 'Índice analítico',
    see: 'véase',
    seeAlso: 'véase también',
    image: 'Imagen: {text}',
    alsoBy: 'Otros libros de {author}',
    readingOrder: '{series}: orden de lectura',
    teaser: 'Próximamente',
    teaserStore: 'Consigue {title} en {store}',
    teaserLink: 'Encuentra {title} aquí',
    about: 'Sobre el autor',
    newsletter: 'Sigamos en contacto',
    newsletterText: 'Entérate antes que nadie de los nuevos libros:',
    copyright: '© {year} {author}',
    rights: 'Todos los derechos reservados.',
    isbn: 'ISBN {isbn}',
    ebookIsbn: 'ISBN del libro electrónico {isbn}',
    published: 'Publicado por {publisher}',
    seriesLine: 'Libro {n} de {series}',
    ai_none: 'Este libro se escribió sin IA generativa.',
    ai_assisted: 'El autor usó herramientas de IA para comentarios y corrección; el texto es suyo.',
    ai_generated: 'Algunas partes se redactaron con herramientas de IA y el autor las revisó.',
    fiction:
      'Esta es una obra de ficción. Los nombres, personajes, lugares y sucesos son producto de la imaginación del autor o se usan de manera ficticia.',
  },
  de: {
    writtenBy: 'Geschrieben von',
    scriptMore: '(WEITER)',
    scriptContd: '(FORTS.)',
    screenFrom: 'Von',
    screenTo: 'An',
    screenCc: 'Cc',
    screenDate: 'Datum',
    screen_post: 'Beitrag',
    screen_profile: 'Datingprofil',
    screen_email: 'E-Mail',
    screen_search: 'Suchergebnisse',
    screen_news: 'Zeitungsartikel',
    screen_review: 'Rezension',
    screen_notifications: 'Benachrichtigungen',
    screen_thread: 'Kommentarverlauf',
    chapter: 'Kapitel',
    part: 'Teil',
    contents: 'Inhalt',
    notes: 'Anmerkungen',
    bibliography: 'Literatur',
    index: 'Register',
    see: 'siehe',
    seeAlso: 'siehe auch',
    image: 'Abbildung: {text}',
    alsoBy: 'Weitere Bücher von {author}',
    readingOrder: '{series}: Lesereihenfolge',
    teaser: 'Demnächst',
    teaserStore: '{title} bei {store}',
    teaserLink: '{title} gibt es hier',
    about: 'Über den Autor',
    newsletter: 'In Verbindung bleiben',
    newsletterText: 'Von neuen Büchern als Erstes erfahren:',
    copyright: '© {year} {author}',
    rights: 'Alle Rechte vorbehalten.',
    isbn: 'ISBN {isbn}',
    ebookIsbn: 'E-Book-ISBN {isbn}',
    published: 'Erschienen bei {publisher}',
    seriesLine: 'Band {n} von {series}',
    ai_none: 'Dieses Buch wurde ohne generative KI geschrieben.',
    ai_assisted:
      'Der Autor nutzte KI-Werkzeuge für Rückmeldungen und Lektorat; der Text ist sein eigener.',
    ai_generated:
      'Teile dieses Textes wurden mit KI-Werkzeugen entworfen und vom Autor überarbeitet.',
    fiction:
      'Dies ist ein Werk der Fiktion. Namen, Figuren, Orte und Ereignisse entspringen der Fantasie des Autors oder werden fiktiv verwendet.',
  },
  hi: {
    writtenBy: 'लेखक',
    scriptMore: '(आगे जारी)',
    scriptContd: '(जारी)',
    chapter: 'अध्याय',
    part: 'भाग',
    contents: 'विषय-सूची',
    notes: 'टिप्पणियाँ',
    bibliography: 'संदर्भ-ग्रंथ सूची',
    index: 'अनुक्रमणिका',
    see: 'देखें',
    seeAlso: 'यह भी देखें',
    image: 'चित्र: {text}',
    alsoBy: '{author} की अन्य किताबें',
    readingOrder: '{series}: पढ़ने का क्रम',
    teaser: 'अगली किताब',
    teaserStore: '{title} {store} पर पाएँ',
    screenFrom: 'प्रेषक',
    screenTo: 'प्रति',
    screenCc: 'Cc',
    screenDate: 'दिनांक',
    screen_post: 'पोस्ट',
    screen_profile: 'डेटिंग प्रोफ़ाइल',
    screen_email: 'ईमेल',
    screen_search: 'खोज के नतीजे',
    screen_news: 'समाचार लेख',
    screen_review: 'समीक्षा',
    screen_notifications: 'सूचनाएँ',
    screen_thread: 'टिप्पणियों का सिलसिला',
    teaserLink: '{title} यहाँ पाएँ',
    about: 'लेखक के बारे में',
    newsletter: 'संपर्क में रहें',
    newsletterText: 'नई किताबों की ख़बर सबसे पहले पाने के लिए यहाँ साइन अप करें:',
    copyright: 'कॉपीराइट © {year} {author}',
    rights: 'सर्वाधिकार सुरक्षित।',
    isbn: 'ISBN {isbn}',
    ebookIsbn: 'ई-बुक ISBN {isbn}',
    published: 'प्रकाशक: {publisher}',
    seriesLine: '{series}, किताब {n}',
    ai_none: 'यह किताब जनरेटिव AI के बिना लिखी गई है।',
    ai_assisted: 'लेखक ने सुझावों और संपादन के लिए AI टूल का इस्तेमाल किया; पाठ लेखक का अपना है।',
    ai_generated: 'इस पाठ के कुछ हिस्सों का ड्राफ़्ट AI टूल से बना और लेखक ने उनमें संशोधन किया।',
    fiction:
      'यह एक काल्पनिक रचना है। नाम, पात्र, स्थान और घटनाएँ लेखक की कल्पना की उपज हैं या काल्पनिक रूप से इस्तेमाल किए गए हैं।',
  },
  it: {
    chapter: 'Capitolo',
    part: 'Parte',
    contents: 'Indice',
    notes: 'Note',
    bibliography: 'Bibliografia',
    index: 'Indice analitico',
    see: 'vedi',
    seeAlso: 'vedi anche',
    image: 'Immagine: {text}',
    alsoBy: 'Dello stesso autore',
    readingOrder: '{series}: ordine di lettura',
    teaser: 'Prossimamente',
    teaserStore: 'Trova {title} su {store}',
    teaserLink: 'Trova {title} qui',
    about: 'L’autore',
    newsletter: 'Restiamo in contatto',
    newsletterText: 'Scopri per primo i nuovi libri:',
    copyright: '© {year} {author}',
    rights: 'Tutti i diritti riservati.',
    isbn: 'ISBN {isbn}',
    ebookIsbn: 'ISBN ebook {isbn}',
    published: 'Pubblicato da {publisher}',
    seriesLine: 'Libro {n} di {series}',
    ai_none: 'Questo libro è stato scritto senza IA generativa.',
    ai_assisted: 'L’autore ha usato strumenti di IA per commenti e revisione; il testo è suo.',
    ai_generated:
      'Parti di questo testo sono state abbozzate con strumenti di IA e riviste dall’autore.',
    fiction:
      'Questa è un’opera di fantasia. Nomi, personaggi, luoghi e avvenimenti sono frutto dell’immaginazione dell’autore o usati in modo fittizio.',
  },
  pt: {
    chapter: 'Capítulo',
    part: 'Parte',
    contents: 'Índice',
    notes: 'Notas',
    bibliography: 'Bibliografia',
    index: 'Índice remissivo',
    see: 'ver',
    seeAlso: 'ver também',
    image: 'Imagem: {text}',
    alsoBy: 'Do mesmo autor',
    readingOrder: '{series}: ordem de leitura',
    teaser: 'Em breve',
    teaserStore: 'Encontre {title} na {store}',
    teaserLink: 'Encontre {title} aqui',
    about: 'Sobre o autor',
    newsletter: 'Mantenha o contacto',
    newsletterText: 'Saiba primeiro dos novos livros:',
    copyright: '© {year} {author}',
    rights: 'Todos os direitos reservados.',
    isbn: 'ISBN {isbn}',
    ebookIsbn: 'ISBN do e-book {isbn}',
    published: 'Publicado por {publisher}',
    seriesLine: 'Livro {n} de {series}',
    ai_none: 'Este livro foi escrito sem IA generativa.',
    ai_assisted: 'O autor usou ferramentas de IA para comentários e revisão; o texto é dele.',
    ai_generated: 'Partes deste texto foram esboçadas com ferramentas de IA e revistas pelo autor.',
    fiction:
      'Esta é uma obra de ficção. Nomes, personagens, lugares e acontecimentos são fruto da imaginação do autor ou usados de forma fictícia.',
  },
  nl: {
    chapter: 'Hoofdstuk',
    part: 'Deel',
    contents: 'Inhoud',
    notes: 'Noten',
    bibliography: 'Bibliografie',
    index: 'Register',
    see: 'zie',
    seeAlso: 'zie ook',
    image: 'Afbeelding: {text}',
    alsoBy: 'Ook van {author}',
    readingOrder: '{series} op volgorde',
    teaser: 'Binnenkort',
    teaserStore: '{title} bij {store}',
    teaserLink: '{title} vind je hier',
    about: 'Over de auteur',
    newsletter: 'Blijf op de hoogte',
    newsletterText: 'Hoor als eerste over nieuwe boeken:',
    copyright: '© {year} {author}',
    rights: 'Alle rechten voorbehouden.',
    isbn: 'ISBN {isbn}',
    ebookIsbn: 'E-book-ISBN {isbn}',
    published: 'Uitgegeven door {publisher}',
    seriesLine: 'Deel {n} van {series}',
    ai_none: 'Dit boek is geschreven zonder generatieve AI.',
    ai_assisted:
      'De auteur gebruikte AI-hulpmiddelen voor feedback en redactie; de tekst is van de auteur.',
    ai_generated:
      'Delen van deze tekst zijn met AI-hulpmiddelen opgezet en door de auteur herzien.',
    fiction:
      'Dit is fictie. Namen, personages, plaatsen en gebeurtenissen komen voort uit de verbeelding van de auteur of worden fictief gebruikt.',
  },
  pl: {
    chapter: 'Rozdział',
    part: 'Część',
    contents: 'Spis treści',
    notes: 'Przypisy',
    bibliography: 'Bibliografia',
    index: 'Indeks',
    see: 'zob.',
    seeAlso: 'zob. też',
    image: 'Ilustracja: {text}',
    alsoBy: 'Inne książki autora',
    readingOrder: '{series}: kolejność lektury',
    teaser: 'Wkrótce',
    teaserStore: '{title} w {store}',
    teaserLink: '{title} znajdziesz tutaj',
    about: 'O autorze',
    newsletter: 'Bądźmy w kontakcie',
    newsletterText: 'Dowiedz się pierwszy o nowych książkach:',
    copyright: '© {year} {author}',
    rights: 'Wszelkie prawa zastrzeżone.',
    isbn: 'ISBN {isbn}',
    ebookIsbn: 'ISBN e-booka {isbn}',
    published: 'Wydawca: {publisher}',
    seriesLine: 'Tom {n} cyklu {series}',
    ai_none: 'Ta książka powstała bez generatywnej SI.',
    ai_assisted: 'Autor korzystał z narzędzi SI przy uwagach i redakcji; tekst jest jego własny.',
    ai_generated: 'Części tekstu zostały napisane z pomocą narzędzi SI i poprawione przez autora.',
    fiction:
      'To jest fikcja literacka. Imiona, postacie, miejsca i zdarzenia są wytworem wyobraźni autora lub zostały użyte fikcyjnie.',
  },
  sv: {
    chapter: 'Kapitel',
    part: 'Del',
    contents: 'Innehåll',
    notes: 'Noter',
    bibliography: 'Litteratur',
    index: 'Register',
    see: 'se',
    seeAlso: 'se även',
    image: 'Bild: {text}',
    alsoBy: 'Av samma författare',
    readingOrder: '{series} i ordning',
    teaser: 'Kommer snart',
    teaserStore: '{title} hos {store}',
    teaserLink: 'Hitta {title} här',
    about: 'Om författaren',
    newsletter: 'Håll kontakten',
    newsletterText: 'Få veta först om nya böcker:',
    copyright: '© {year} {author}',
    rights: 'Alla rättigheter förbehållna.',
    isbn: 'ISBN {isbn}',
    ebookIsbn: 'E-boks-ISBN {isbn}',
    published: 'Utgiven av {publisher}',
    seriesLine: 'Bok {n} i {series}',
    ai_none: 'Den här boken skrevs utan generativ AI.',
    ai_assisted:
      'Författaren använde AI-verktyg för återkoppling och redigering; texten är författarens egen.',
    ai_generated: 'Delar av texten skissades med AI-verktyg och bearbetades av författaren.',
    fiction:
      'Detta är ett skönlitterärt verk. Namn, personer, platser och händelser är produkter av författarens fantasi eller används fiktivt.',
  },
  ja: {
    writtenBy: '脚本',
    scriptMore: '（続く）',
    scriptContd: '（続き）',
    screenFrom: '差出人',
    screenTo: '宛先',
    screenCc: 'Cc',
    screenDate: '日付',
    screen_post: '投稿',
    screen_profile: 'マッチングアプリのプロフィール',
    screen_email: 'メール',
    screen_search: '検索結果',
    screen_news: 'ニュース記事',
    screen_review: 'レビュー',
    screen_notifications: '通知',
    screen_thread: 'コメントスレッド',
    chapter: '第{n}章',
    part: '第{n}部',
    contents: '目次',
    notes: '注',
    bibliography: '参考文献',
    index: '索引',
    see: '→',
    seeAlso: '→も参照',
    image: '画像：{text}',
    alsoBy: '{author}の既刊',
    readingOrder: '{series}の読む順番',
    teaser: '次巻予告',
    teaserStore: '{title}は{store}で',
    teaserLink: '{title}はこちら',
    about: '著者について',
    newsletter: 'お知らせ',
    newsletterText: '新刊情報をいち早くお届けします：',
    copyright: '© {year} {author}',
    rights: '無断転載を禁じます。',
    isbn: 'ISBN {isbn}',
    ebookIsbn: '電子書籍ISBN {isbn}',
    published: '発行：{publisher}',
    seriesLine: '{series}第{n}巻',
    ai_none: '本書は生成AIを使わずに書かれました。',
    ai_assisted: '著者は助言と校正にAIツールを使いました。本文は著者自身のものです。',
    ai_generated: '本文の一部はAIツールで下書きされ、著者が手を入れました。',
    fiction:
      '本書はフィクションです。登場する人物・団体・地名・出来事は、著者の想像によるもの、または架空のものです。',
  },
  ko: {
    chapter: '제{n}장',
    part: '제{n}부',
    contents: '차례',
    notes: '주',
    bibliography: '참고 문헌',
    index: '찾아보기',
    see: '→',
    seeAlso: '→ 참조',
    image: '이미지: {text}',
    alsoBy: '{author}의 다른 책',
    readingOrder: '{series} 읽는 순서',
    teaser: '다음 권 예고',
    teaserStore: '{store}에서 {title}',
    teaserLink: '{title} 보러 가기',
    about: '지은이 소개',
    newsletter: '소식 받기',
    newsletterText: '새 책 소식을 가장 먼저 받아 보세요:',
    copyright: '© {year} {author}',
    rights: '모든 권리 보유.',
    isbn: 'ISBN {isbn}',
    ebookIsbn: '전자책 ISBN {isbn}',
    published: '펴낸곳: {publisher}',
    seriesLine: '{series} 제{n}권',
    ai_none: '이 책은 생성형 AI 없이 쓰였습니다.',
    ai_assisted: '저자는 의견과 교정에 AI 도구를 사용했으며, 글은 저자의 것입니다.',
    ai_generated: '일부 내용은 AI 도구로 초안을 쓰고 저자가 다듬었습니다.',
    fiction: '이 책은 허구입니다. 이름, 인물, 장소, 사건은 저자의 상상이거나 허구로 쓰였습니다.',
  },
  zh: {
    chapter: '第{n}章',
    part: '第{n}部',
    contents: '目录',
    notes: '注释',
    bibliography: '参考文献',
    index: '索引',
    see: '见',
    seeAlso: '另见',
    image: '图片：{text}',
    alsoBy: '{author}的其他作品',
    readingOrder: '{series}阅读顺序',
    teaser: '下一部预告',
    teaserStore: '在{store}获取{title}',
    teaserLink: '在这里找到{title}',
    about: '关于作者',
    newsletter: '保持联系',
    newsletterText: '第一时间获取新书消息：',
    copyright: '© {year} {author}',
    rights: '版权所有。',
    isbn: 'ISBN {isbn}',
    ebookIsbn: '电子书 ISBN {isbn}',
    published: '{publisher} 出版',
    seriesLine: '{series} 第{n}部',
    ai_none: '本书写作未使用生成式人工智能。',
    ai_assisted: '作者使用人工智能工具获取反馈和校对；正文由作者本人撰写。',
    ai_generated: '本书部分内容由人工智能工具起草，并经作者修订。',
    fiction: '本书为虚构作品。书中人名、人物、地点和事件均出自作者想象或为虚构使用。',
  },
}

export function bookString(
  lang: Lang,
  key: string,
  vars: Record<string, string | number> = {},
  spelling?: Spelling,
) {
  let s = BOOK_STRINGS[lang]?.[key] ?? BOOK_STRINGS.en[key] ?? key
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v))
  // French: narrow no-break space before ; and no-break space before : (spec section 7). Quebec
  // puts none before ; (OQLF).
  if (lang === 'fr') s = s.replace(/ ;/g, spaceBeforeMarks(spelling) ? ' ;' : ';')
  return s
}

function frOrdinal(n: number): string {
  if (n === 1) return 'première'
  const w = numberWord(n, 'fr')
  if (w.endsWith('cinq')) return `${w}uième`
  if (w.endsWith('neuf')) return `${w.slice(0, -1)}vième`
  return `${w.replace(/e$/, '').replace(/s$/, '')}ième`
}

/** Feminine in French: "Première nouvelle", but "Premier essai". */
const FR_FEMININE: readonly ChapterWord[] = ['story']

/**
 * "Chapter One", "Chapitre premier", "Chapter 3", "IV"; with the book's own word for chapters in
 * English and French: "Story One", "Première nouvelle", "Essai 3".
 */
export function chapterLabel(
  n: number,
  style: Numbering,
  lang: Lang,
  chapterWord: ChapterWord = 'chapter',
  /** The writer's own word ("Lesson", "Day {n}"): numbered in figures, spelled as they wrote it. */
  ownWord?: string | null,
): string {
  if (ownWord?.trim()) {
    if (style === 'none') return ''
    if (style === 'roman') return roman(n)
    return numbered(ownWord.trim(), n)
  }
  if (chapterWord !== 'chapter' && isLanguage(lang)) {
    const own = chapterWordIn(lang, chapterWord)
    if (style === 'none') return ''
    if (style === 'roman') return roman(n)
    if (style === 'number') return numbered(own, n)
    // Hindi and Japanese have no number words here: "कहानी 3", "第3話".
    if (lang === 'hi' || lang === 'ja') return numbered(own, n)
    // "Erzählung eins", "Relato uno".
    if (lang === 'de' || lang === 'es') return `${own} ${numberWord(n, lang)}`
    if (lang === 'en')
      return `${own} ${capitalize(numberWord(n, 'en')).replace(/-(\w)/g, (_m, c: string) => `-${c.toUpperCase()}`)}`
    const ordinal =
      n === 1 ? (FR_FEMININE.includes(chapterWord) ? 'première' : 'premier') : frOrdinal(n)
    return `${capitalize(ordinal)} ${own.toLowerCase()}`
  }
  const word = bookString(lang, 'chapter')
  // Languages that write the number inside the word (第3章): no spelled-out numbers.
  if (word.includes('{n}'))
    return style === 'none' ? '' : style === 'roman' ? roman(n) : word.replace('{n}', String(n))
  if (!isLanguage(lang) && style === 'word') return `${word} ${n}`
  switch (style) {
    case 'word':
      // "Chapitre premier", "Kapitel eins", "Capítulo uno", "Chapter One".
      if (lang === 'fr') return `${word} ${n === 1 ? 'premier' : numberWord(n, 'fr')}`
      if (lang === 'de' || lang === 'es') return `${word} ${numberWord(n, lang)}`
      // Hindi: no number words, in figures ("अध्याय 3").
      if (lang === 'hi') return `${word} ${n}`
      return `${word} ${capitalize(numberWord(n, 'en')).replace(/-(\w)/g, (_m, c: string) => `-${c.toUpperCase()}`)}`
    case 'number':
      return `${word} ${n}`
    case 'roman':
      return roman(n)
    default:
      return ''
  }
}

export function partLabel(n: number, style: Numbering, lang: Lang): string {
  if (style === 'none') return ''
  // "Erster Teil", "Primera parte".
  if (style === 'word' && lang === 'de') return `${capitalize(germanOrdinal(n))} Teil`
  const esOrdinal = lang === 'es' && style === 'word' ? spanishOrdinal(n) : null
  if (esOrdinal) return `${capitalize(esOrdinal)} parte`
  if (lang !== 'en' && lang !== 'fr') {
    const word = bookString(lang, 'part')
    const num = style === 'roman' ? roman(n) : String(n)
    return word.includes('{n}') ? word.replace('{n}', num) : `${word} ${num}`
  }
  if (lang === 'fr') {
    if (style === 'word') return capitalize(`${frOrdinal(n)} partie`)
    return `Partie ${style === 'roman' ? roman(n) : n}`
  }
  if (style === 'word') return `Part ${capitalize(numberWord(n, 'en'))}`
  return `Part ${style === 'roman' ? roman(n) : n}`
}

/**
 * A folder named only "Chapter 3", "Chapitre III", "Kapitel 3", "3" or "IV" has no title of its own. A word
 * made of the letters of roman numerals is a title unless it is a number ("Ici", "Civil" and
 * "Lili" are not), and so is "Part" or "Partie" alone.
 */
function genericTitle(title: string): boolean {
  const m =
    /^\s*(chapter|chapitre|kapitel|capítulo|capitulo|अध्याय|part|partie|teil|parte|भाग)?\s*([0-9]+|[ivxlc]+)?\s*$/i.exec(
      title,
    )
  // "第3章", "第2部".
  if (!m) return /^\s*第\s*[0-9０-９]+\s*[章部]\s*$/u.test(title)
  const [, word, number] = m
  if (number && !/^[0-9]+$/.test(number) && !ROMAN.test(number)) return false
  return !!number || !word || /^(?:chap|kap|cap|अध्याय)/i.test(word)
}
/** A roman numeral up to 399, well formed. */
const ROMAN = /^(?=.)c{0,3}(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/i

/** "— Mary Shelley" on the last line, right under the quote, as a paragraph of its own: its attribution. */
function attributed(text: string): string {
  return text.replace(/\n(?=[ \t]*(?:—|–|―|--)[^\n]*$)/, '\n\n')
}

function center(text: string, size?: 'title' | 'subtitle' | 'large' | 'small'): Block {
  return { t: 'center', runs: [{ text }], ...(size ? { size } : {}) }
}

/** Builds the book from the vault and the settings: what every writer works from. */
export function buildBook(input: BuildInput): Book {
  const { vault, settings: s, publish: pub } = input
  // Standard manuscript format has no design of its own.
  const look = s.manuscript ? undefined : input.design
  const design = look && langOf(vault.project.language) === 'hi' ? hindiDesign(look) : look
  // A translation (translations.ts) prints its own words; citations and the author's details
  // follow English conventions outside English and French.
  const lang = vault.project.language as Lang
  /** What the book calls its chapters: "Story One" in a collection of stories. */
  const { chapter: chapterWord, ownWord } = bookNames(vault.project, vault.series)
  const conv: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = langOf(lang)
  const now = input.now ?? new Date()
  const year = pub.year?.trim() || String(now.getFullYear())
  const who = authorOf(pub, conv)
  const author = who.name
  const notesAt = s.format === 'epub' && s.notes === 'footnotes' ? 'chapter' : s.notes
  const ages = typicalAgeRange({ ...vault.project, publish: pub })
  const meta: BookMeta = {
    title: vault.project.title,
    ...(pub.subtitle ? { subtitle: pub.subtitle } : {}),
    author,
    authorSort: who.sortName,
    copyright: who.copyright,
    language: lang,
    tag: isLanguage(lang) ? spellingOf(vault.project) : LANGUAGE_TAGS[lang],
    identifier: isbnDigits(s.format === 'epub' ? pub.ebookIsbn || pub.isbn : pub.isbn)
      ? isbnDigits(s.format === 'epub' ? pub.ebookIsbn || pub.isbn : pub.isbn)!
      : `urn:uuid:${uuidFrom(vault.project.id)}`,
    ...(pub.isbn ? { isbn: pub.isbn } : {}),
    ...(pub.publisher ? { publisher: pub.publisher } : {}),
    year,
    ...(pub.description ? { description: pub.description } : {}),
    ...(pub.keywords?.length ? { keywords: pub.keywords } : {}),
    ...(ages ? { typicalAgeRange: ages } : {}),
    ...(bookOf(vault.project).audience === 'easy-read' ? { easyRead: true } : {}),
    ...(input.series
      ? {
          series: {
            name: input.series.name,
            ...(input.series.number ? { number: input.series.number } : {}),
          },
        }
      : {}),
    modified: now.toISOString().replace(/\.\d+Z$/, 'Z'),
  }

  const excluded = new Set(s.exclude)
  const include = (n: BinderNode) =>
    !leftOut(excluded, n) &&
    (n.kind === 'folder' || (n.kind === 'scene' && n.meta.compile !== false))

  // Citations: note styles become notes, author-date styles print in the line.
  const style = input.citationStyle ?? 'chicago-notes'
  const sources = input.sources ?? new Map<string, CslItem>()
  const lookup = (k: string) => sources.get(k)
  const cited = new Set<string>()
  let seen = new Set<string>()
  let previous: string | null = null
  const cite: CiteRender | undefined = sources.size
    ? (c) => {
        for (const i of c.items) cited.add(i.key)
        if (isNoteStyle(style)) {
          const text = renderNote(c, lookup, seen, previous, conv)
          previous = c.items.length === 1 ? c.items[0]!.key : null
          return { note: true, text }
        }
        return { note: false, text: renderInText(c, style, lookup, conv) }
      }
    : undefined
  // For an editor working in Word: suggestions as tracked changes, notes as comments.
  const track = s.format === 'docx' && s.trackChanges ? { comments: [] as string[] } : undefined
  // Print's index: marked terms, and the entries the text names when the writer asks for them.
  const index = s.format === 'pdf' && s.index && !s.manuscript ? new BookIndex() : null
  if (index && s.indexEntries && input.indexTargets?.length) index.name(input.indexTargets)
  const marks = index
    ? { index: { mark: (t: string) => index.mark(t), linked: (t: string) => index.linked(t) } }
    : {}
  const base = { ...(cite ? { cite } : {}), ...(track ? { track } : {}), ...marks }
  let ctx: ParseContext = { noteCount: 0, notes: [], ...base }
  const scope = () => {
    if (notesAt !== 'book') {
      ctx = { noteCount: 0, notes: [], ...base }
      seen = new Set()
      previous = null
    } else ctx = { ...ctx, notes: [] }
  }

  /**
   * A text of the book's own pages (dedication, epigraph, a part's epigraph, the bio, the next
   * book's description), with the notes it calls: they are numbered and printed as a chapter's
   * are. Read apart from the book, a note's call was left with no note to lead to. With `lines`,
   * its line breaks print as they are written (an epigraph's verse, typed in a field).
   */
  const matter = (text: string | undefined, lines = false): { blocks: Block[]; notes: Note[] } => {
    if (!text?.trim()) return { blocks: [], notes: [] }
    scope()
    ctx.lines = lines
    const blocks = parseBody(text, ctx)
    delete ctx.lines
    return { blocks, notes: ctx.notes }
  }

  const sections: Section[] = []
  let sid = 0
  const add = (kind: SectionKind, role: Section['role'], rest: Partial<Section> = {}): Section => {
    const sec: Section = { id: `s${++sid}`, kind, role, blocks: [], notes: [], ...rest }
    sections.push(sec)
    return sec
  }

  const bookFormat = bookOf(vault.project, vault.series)
  const sceneBlocks = (scenes: BinderNode[]): Block[] => {
    const out: Block[] = []
    for (const sc of scenes) {
      const own = track ? (input.comments ?? []).filter((c) => c.doc === sc.id) : []
      const text = input.texts?.get(sc.id) ?? vault.bodyOf(sc.id)
      const body = own.length ? withComments(text, own) : text
      // A screenplay or stage-play scene is Fountain: one script block in the book's own type.
      const format = sceneFormat(sc.meta, bookFormat)
      if (isScriptFormat(format)) ctx.script = scriptStyle(format, vault.project.language)
      const blocks = parseBody(body, ctx)
      delete ctx.script
      if (!blocks.length) continue
      if (out.length) out.push({ t: 'break' })
      out.push(...blocks)
    }
    return tidy(out)
  }
  const deepScenes = (n: BinderNode): BinderNode[] =>
    n.kind === 'scene' ? (include(n) ? [n] : []) : n.children.filter(include).flatMap(deepScenes)

  let chapterNo = 0
  let partNo = 0
  const chapter = (n: BinderNode) => {
    scope()
    let text = sceneBlocks(deepScenes(n))
    if (index) {
      text = index.mentionsIn(text)
      for (const note of ctx.notes) note.runs = index.mentions(note.runs)
    }
    const { blocks, image: chapterImage } = headImage(text)
    // The style's image heads every chapter that has none of its own.
    const image: SectionImage | undefined =
      chapterImage ?? (design?.headingImage ? { src: design.headingImage, alt: '' } : undefined)
    if (!blocks.length && !chapterImage) return
    chapterNo++
    const label = chapterLabel(chapterNo, s.numbering, lang, chapterWord, ownWord)
    const own = !genericTitle(n.title) ? n.title : ''
    const title = s.chapterTitles || !label ? own : ''
    add('chapter', 'body', {
      n: chapterNo,
      ...(label ? { label } : {}),
      ...(title ? { title } : {}),
      toc: title || label || n.title,
      blocks,
      ...(image ? { image } : {}),
      notes: ctx.notes,
    })
  }

  // Front matter: the title page, then the book's pages (pages.ts) in their order.
  if (s.front.title) {
    const blocks: Block[] = [{ t: 'space', lines: 6 }, center(meta.title, 'title')]
    if (meta.subtitle) blocks.push(center(meta.subtitle, 'subtitle'))
    if (author) blocks.push({ t: 'space', lines: 3 }, center(author, 'large'))
    if (input.series?.number)
      blocks.push(
        { t: 'space', lines: 2 },
        center(
          bookString(lang, 'seriesLine', { n: input.series.number, series: input.series.name }),
          'small',
        ),
      )
    if (pub.publisher) blocks.push({ t: 'space', lines: 8 }, center(pub.publisher, 'small'))
    add('title', 'front', { blocks })
  }
  const copyright = () => {
    if (!s.front.copyright || s.manuscript) return
    const lines: string[] = []
    if (who.copyright)
      lines.push(
        bookString(lang, 'copyright', { year, author: who.copyright }),
        bookString(lang, 'rights'),
      )
    if (typeOf(vault.project) === 'novel' || typeOf(vault.project) === 'short-stories')
      lines.push(bookString(lang, 'fiction'))
    if (s.aiDisclosure && pub.aiUse) lines.push(bookString(lang, `ai_${pub.aiUse}`, {}, meta.tag))
    if (pub.isbn) lines.push(bookString(lang, 'isbn', { isbn: pub.isbn }))
    if (pub.ebookIsbn && s.format === 'epub')
      lines.push(bookString(lang, 'ebookIsbn', { isbn: pub.ebookIsbn }))
    if (pub.publisher) lines.push(bookString(lang, 'published', { publisher: pub.publisher }))
    if (lines.length)
      add('copyright', 'front', {
        blocks: [
          { t: 'space', lines: 10 },
          ...lines.map((l) => ({ t: 'p', runs: [{ text: l }], first: true }) as Block),
        ],
      })
  }
  /** The dedication: its page's text, the same as Details' (Vault mirrors one to the other). */
  const dedication = (text = pub.dedication) => {
    if (!s.front.dedication || !text?.trim()) return
    const { blocks, notes } = matter(text)
    add('dedication', 'front', {
      blocks: [{ t: 'space', lines: 8 }, ...centerAll(blocks)],
      notes,
    })
  }
  const epigraph = (text = pub.epigraph) => {
    if (!s.front.epigraph || !text?.trim()) return
    const { blocks, notes } = matter(attributed(text.trim()), true)
    add('epigraph', 'front', {
      blocks: [
        { t: 'space', lines: 8 },
        // "— Mary Shelley" on the last line, right under the quote, is its attribution.
        withAttribution(blocks),
      ],
      notes,
    })
  }
  let tocFront: Section | null = null
  const contents = () => {
    if (s.front.toc && !s.tocAtEnd && !s.manuscript && !tocFront)
      tocFront = add('toc', 'front', { title: bookString(lang, 'contents') })
  }

  // Back matter, built when its page's turn comes (below).
  const notesPage = () => {
    if (notesAt === 'book' && sections.some((x) => x.notes.length) && !has('notes'))
      add('notes', 'back', { title: bookString(lang, 'notes'), toc: bookString(lang, 'notes') })
  }
  const bibliography = () => {
    if (!s.bibliography || !cited.size || has('bibliography')) return
    const items = [...cited].map((k) => sources.get(k)).filter((x): x is CslItem => !!x)
    items.sort((a, b) => referenceSortKey(a).localeCompare(referenceSortKey(b)))
    const title = bookString(lang, 'bibliography')
    add('bibliography', 'back', {
      title,
      toc: title,
      blocks: items.map(
        (i) =>
          ({ t: 'p', runs: inlineMarkdown(renderReference(i, style, conv)), first: true }) as Block,
      ),
    })
  }
  const indexPage = () => {
    if (!index || has('index')) return
    const used = new Set<string>()
    for (const x of sections) {
      indexKeys(x.blocks, used)
      for (const note of x.notes) for (const r of note.runs) if (r.index) used.add(r.index)
    }
    const groups = index.groups(used, meta.tag)
    const title = bookString(lang, 'index')
    if (groups.length) add('index', 'back', { title, toc: title, index: groups })
  }
  const store = s.format === 'epub' ? input.store : undefined
  const linkOf = (title: string) =>
    store !== undefined || s.format === 'epub'
      ? storeLink(input.series?.books.find((b) => b.title === title)?.links, store)
      : undefined
  const titled = (title: string, em = true): Run[] => {
    const href = linkOf(title)
    return [{ text: title, ...(em ? { em: true } : {}), ...(href ? { href } : {}) }]
  }
  const others = [
    ...(input.series?.books.filter((b) => !b.current).map((b) => b.title) ?? []),
    ...who.alsoBy,
  ].filter((t, i, a) => t.trim() && a.indexOf(t) === i)
  /** The series' reading order, or else the author's other books: one list or the other. */
  const readingOrder = () => {
    if (!s.back.readingOrder || !input.series || input.series.books.length < 2) return
    if (has('reading-order')) return
    const title = bookString(lang, 'readingOrder', { series: input.series.name })
    add('reading-order', 'back', {
      title,
      toc: title,
      blocks: [
        {
          t: 'list',
          ordered: true,
          items: input.series.books.map((b) => [
            { t: 'p', runs: b.current ? [{ text: b.title, em: true }] : titled(b.title) } as Block,
          ]),
        },
      ],
    })
  }
  const alsoBy = () => {
    if (has('reading-order') || has('also-by')) return
    if (s.back.readingOrder && input.series && input.series.books.length > 1) return readingOrder()
    if (!s.back.alsoBy || !others.length || !author) return
    const title = bookString(lang, 'alsoBy', { author })
    add('also-by', 'back', {
      title,
      toc: title,
      blocks: others.map((t) => ({ t: 'center', runs: titled(t) }) as Block),
    })
  }
  // The next book of the series, to keep reading.
  const at = input.series?.books.findIndex((b) => b.current) ?? -1
  const next = at >= 0 ? input.series!.books[at + 1] : undefined
  const teaser = () => {
    if (!s.back.teaser || !next || has('teaser')) return
    const title = bookString(lang, 'teaser')
    const href = s.format === 'epub' ? storeLink(next.links, store) : undefined
    // "Get it at Kobo" only for the store's own link; a universal link just says where.
    const where =
      store && store !== 'other' && next.links?.[store]?.trim() ? STORE_NAMES[store] : ''
    const blocks: Block[] = [{ t: 'center', runs: [{ text: next.title, em: true }], size: 'large' }]
    if (next.number && input.series)
      blocks.push(
        center(
          bookString(lang, 'seriesLine', { n: next.number, series: input.series.name }),
          'small',
        ),
      )
    const described = matter(next.description)
    if (described.blocks.length)
      blocks.push({ t: 'space', lines: 1 }, ...firstAfterHeading(described.blocks))
    if (href)
      blocks.push(
        { t: 'space', lines: 1 },
        {
          t: 'center',
          runs: [
            {
              text: where
                ? bookString(lang, 'teaserStore', { title: next.title, store: where })
                : bookString(lang, 'teaserLink', { title: next.title }),
              href,
            },
          ],
        },
      )
    add('teaser', 'back', { title, toc: title, blocks, notes: described.notes })
  }
  const about = () => {
    if (!s.back.about || !(who.bio || who.photo) || has('about')) return
    const title = bookString(lang, 'about')
    const blocks: Block[] = []
    // The photo, then the bio, then where readers find the author.
    if (who.photo)
      blocks.push({ t: 'image', src: who.photo.path, alt: author, caption: [], width: 40 })
    const bio = matter(who.bio)
    blocks.push(...bio.blocks)
    if (who.links.length)
      blocks.push({
        t: 'p',
        runs: who.links.flatMap((l, i) => [
          ...(i ? [{ text: ' · ' }] : []),
          { text: addressText(l.url), href: l.url },
        ]),
      })
    add('about', 'back', {
      title,
      toc: title,
      blocks: firstAfterHeading(blocks),
      notes: bio.notes,
    })
  }
  const newsletter = () => {
    if (!s.back.newsletter || !who.newsletter?.url || has('newsletter')) return
    const title = bookString(lang, 'newsletter')
    const text = who.newsletter.text?.trim() || bookString(lang, 'newsletterText')
    add('newsletter', 'back', {
      title,
      toc: title,
      blocks: [
        { t: 'p', runs: inlineMarkdown(text), first: true },
        {
          t: 'p',
          runs: [{ text: addressText(who.newsletter.url), href: who.newsletter.url }],
          first: true,
        },
      ],
    })
  }
  const contentsAtEnd = () => {
    if (s.front.toc && !s.manuscript && !tocFront && !has('toc'))
      add('toc', 'back', { title: bookString(lang, 'contents') })
  }

  // The book's pages (pages.ts), in their order on each side of the story. Those Shiro makes that
  // the book doesn't list go where they always have: the copyright after the title page, the
  // dedication and epigraph from Details, the contents last before the story; after it, the rest
  // follows what the writer listed.
  const has = (kind: SectionKind) => sections.some((x) => x.kind === kind)
  const pages = bookPages(vault)
  const skipped = new Set(s.skipPages ?? [])
  const listed = (side: PageSide) =>
    pages[side].filter((x) => !x.off && !skipped.has(x.node.id) && !leftOut(excluded, x.node))
  const lists = (kind: PageKind) =>
    pages.front.some((x) => x.kind === kind) || pages.back.some((x) => x.kind === kind)
  const made: Record<MadePage, () => void> = {
    copyright,
    contents,
    notes: notesPage,
    bibliography,
    index: indexPage,
    'reading-order': readingOrder,
    'also-by': alsoBy,
    teaser,
    about,
    newsletter,
  }
  /** A page the writer wrote, titled, on a page of its own; a folder of theirs, its scenes as one. */
  const written = (p: BookPage, role: 'front' | 'back') => {
    const own = (n: BinderNode) => (input.texts?.get(n.id) ?? vault.bodyOf(n.id)).trim()
    if (p.kind === 'dedication') return dedication(own(p.node) || pub.dedication)
    if (p.kind === 'epigraph') return epigraph(own(p.node) || pub.epigraph)
    scope()
    const blocks = sceneBlocks(deepScenes(p.node))
    if (!blocks.length) return
    const title = p.node.title
    add(p.kind === 'glossary' ? 'glossary' : 'page', role, {
      title,
      toc: title,
      page: p.kind,
      blocks: firstAfterHeading(blocks),
      notes: ctx.notes,
    })
  }
  const run = (p: BookPage, role: 'front' | 'back') =>
    p.made ? made[p.kind as MadePage]() : written(p, role)

  if (!lists('copyright')) copyright()
  for (const p of listed('front')) run(p, 'front')
  if (!lists('dedication')) dedication()
  if (!lists('epigraph')) epigraph()
  if (!lists('contents')) contents()

  // The manuscript: its parts (Vault.isPart), each with its chapters, and the chapters outside them.
  // Chapters number on through the book, or from 1 in each part as the book says (chapterNumbers).
  const perPart = vault.project.chapterNumbers === 'part'
  for (const n of vault.manuscript.children.filter(include)) {
    if (
      n.kind === 'folder' &&
      (n.children.some((c) => c.kind === 'folder' && include(c)) ||
        (vault.isPart(n) && n.children.some(include)))
    ) {
      const outside = chapterNo
      if (perPart) chapterNo = 0
      partNo++
      const label = partLabel(partNo, s.numbering, lang)
      const title = genericTitle(n.title) ? '' : n.title
      // The part's epigraph (Vault.updateFolder) under its title, attributed as the book's is.
      const epigraph = typeof n.meta.epigraph === 'string' ? n.meta.epigraph.trim() : ''
      const quoted = epigraph ? matter(attributed(epigraph), true) : null
      add('part', 'body', {
        ...(label ? { label } : {}),
        ...(title ? { title } : {}),
        toc: [label, title].filter(Boolean).join(s.numbering === 'none' ? '' : ' · ') || n.title,
        ...(quoted ? { blocks: [withAttribution(quoted.blocks)], notes: quoted.notes } : {}),
      })
      const loose: BinderNode[] = []
      for (const c of n.children.filter(include)) {
        if (c.kind === 'folder') {
          if (loose.length) chapter({ ...n, children: loose.splice(0) })
          chapter(c)
        } else loose.push(c)
      }
      if (loose.length) chapter({ ...n, children: loose })
      if (perPart) chapterNo = outside
    } else if (n.kind === 'folder' || n.kind === 'scene') chapter(n)
  }

  for (const p of listed('back')) run(p, 'back')
  const rest: MadePage[] = [
    'notes',
    'bibliography',
    'index',
    'also-by',
    'teaser',
    'about',
    'newsletter',
  ]
  for (const kind of rest)
    if (!lists(kind) && !(kind === 'also-by' && lists('reading-order'))) made[kind]()
  contentsAtEnd()
  const toc = sections.find((x) => x.kind === 'toc')
  if (toc)
    toc.blocks = sections
      .filter((x) => x.toc && x !== toc)
      .map((x) => ({ t: 'p', runs: [{ text: x.toc! }], first: true }) as Block)

  const book: Book = {
    meta,
    sections,
    notes: notesAt,
    ...(track ? { comments: track.comments } : {}),
    ...(design ? { design } : {}),
    // Kindle shows boxes and borders but asks for no fills or fixed colours on text.
    ...(input.store === 'kindle' ? { screens: 'plain' as const } : {}),
    ...(conv === 'ja' && s.vertical ? { vertical: true } : {}),
  }
  return conv === 'ja' && s.format !== 'md' ? indentJapanese(book) : book
}

/**
 * The chapter's heading image: the first image meant for the head of the chapter, wherever its
 * scenes put it. Others print in the text.
 */
function headImage(blocks: Block[]): { blocks: Block[]; image?: SectionImage } {
  const i = blocks.findIndex((b) => b.t === 'image' && b.chapter)
  if (i < 0) return { blocks }
  const b = blocks[i] as Extract<Block, { t: 'image' }>
  const image: SectionImage = { src: b.src, alt: b.alt, ...(b.width ? { width: b.width } : {}) }
  return { blocks: tidy([...blocks.slice(0, i), ...blocks.slice(i + 1)]), image }
}

/** No break at the start or end of a chapter, no two breaks in a row, and no indent after one. */
function tidy(blocks: Block[]): Block[] {
  const out: Block[] = []
  for (const b of blocks) {
    if (b.t === 'break' && (!out.length || out[out.length - 1]!.t === 'break')) continue
    out.push(b)
  }
  while (out.length && out[out.length - 1]!.t === 'break') out.pop()
  return firstAfterHeading(out)
}

function firstAfterHeading(blocks: Block[]): Block[] {
  let first = true
  return blocks.map((b) => {
    if (b.t === 'p') {
      const r = first ? { ...b, first: true } : b
      first = false
      return r
    }
    // After a displayed block (a callout, verse, a letter, messages, a table, an image), flush left too.
    first = [
      'break',
      'h',
      'callout',
      'verse',
      'letter',
      'texts',
      'screen',
      'table',
      'image',
    ].includes(b.t)
    return b
  })
}

function centerAll(blocks: Block[]): Block[] {
  return blocks.map((b) =>
    b.t === 'p' ? { t: 'center', runs: b.runs.map((r) => ({ ...r, em: true })) } : b,
  )
}

export function isbnDigits(isbn: string | undefined): string | null {
  const d = (isbn ?? '').replace(/[^0-9Xx]/g, '').toUpperCase()
  return d.length === 13 || d.length === 10 ? d : null
}

/** Checks an ISBN-13 or ISBN-10 checksum. */
export function validIsbn(isbn: string): boolean {
  const d = isbnDigits(isbn)
  if (!d) return false
  if (d.length === 13) {
    const sum = [...d].reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0)
    return sum % 10 === 0
  }
  const sum = [...d].reduce((s, c, i) => s + (c === 'X' ? 10 : Number(c)) * (10 - i), 0)
  return sum % 11 === 0
}

/** A stable UUID from a project id, so an ebook keeps its identifier across compiles. */
export function uuidFrom(id: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  const hex: string[] = []
  for (let round = 0; round < 4; round++) {
    for (const c of `${id}:${round}`) {
      h1 = Math.imul(h1 ^ c.charCodeAt(0), 0x01000193) >>> 0
      h2 = Math.imul(h2 + c.charCodeAt(0), 0x5bd1e995) >>> 0
    }
    hex.push(((h1 ^ h2) >>> 0).toString(16).padStart(8, '0'))
  }
  const s = hex.join('')
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-4${s.slice(13, 16)}-${'89ab'[parseInt(s[16]!, 16) % 4]}${s.slice(17, 20)}-${s.slice(20, 32)}`
}
