import type { BookLanguage } from '../translations'
import type { Spelling } from '../spelling'
import type { ScreenField, ScreenKind } from './screens'
import type { TextStyle } from './special'
import type { Design } from './styles'

/**
 * The compiled book: what every output format (EPUB, print PDF, DOCX, Markdown, HTML, text)
 * is written from. Markdown is parsed once into these blocks; private notes, CriticMarkup
 * deletions and comments are already gone, citations are rendered and notes are numbered.
 */

export interface Run {
  text: string
  em?: boolean
  strong?: boolean
  u?: boolean
  s?: boolean
  code?: boolean
  href?: string
  /** A note call: the note's number in its scope. The run's text is empty. */
  note?: number
  /** A Japanese reading printed over the words (ruby), or dots beside each character. */
  ruby?: string
  dots?: boolean
  /** A line break inside a paragraph. The run's text is empty. */
  br?: boolean
  /** Word's tracked changes, from CriticMarkup: text suggested in, or out. */
  ins?: boolean
  del?: boolean
  /** A comment's range starts (or ends) here; its number in `Book.comments`. Text is empty. */
  commentStart?: number
  commentEnd?: number
  /** An index mark: the key of the term whose page this is (print). The run's text is empty. */
  index?: string
}

/** One printed element of a script: a scene heading, an action paragraph, a cue, a speech. */
export interface ScriptEl {
  role:
    | 'heading'
    | 'action'
    | 'character'
    | 'parenthetical'
    | 'dialogue'
    | 'transition'
    | 'centered'
    | 'lyric'
    | 'break'
  runs: Run[]
  /** Dual dialogue: the speech's side. */
  dual?: 'left' | 'right'
  /** A scene heading's number. */
  number?: string
}

export type Block =
  | {
      t: 'p'
      runs: Run[]
      /** First paragraph after a heading or a break: no indent. */ first?: boolean
    }
  | { t: 'h'; level: number; runs: Run[] }
  | { t: 'break' }
  /** A block quote; `by` is its attribution, printed under it ("Mary Shelley"). */
  | { t: 'quote'; blocks: Block[]; by?: Run[] }
  /** `start`: the number a numbered list starts at, when it is not 1. */
  | { t: 'list'; ordered: boolean; items: Block[][]; start?: number }
  /** A boxed note beside the text (non-fiction): note, tip, warning, or another kind. */
  | { t: 'callout'; kind: string; title?: Run[]; blocks: Block[] }
  /** Verse: each paragraph a stanza, its lines kept as written. */
  | { t: 'verse'; blocks: Block[] }
  /**
   * A script: a screenplay or stage-play scene, or a script passage in prose (`> [!script]`). Its
   * elements in order, each with its lines as runs (a line break is a `br` run).
   */
  | { t: 'script'; els: ScriptEl[]; style?: 'stage' | 'theatre' }
  /** A letter or a written note, set apart from the text, its lines kept as written. */
  | { t: 'letter'; blocks: Block[] }
  /** A text-message conversation. */
  | { t: 'texts'; messages: Message[]; style?: TextStyle }
  /**
   * A story screen (screens.ts): a post, a dating profile, an email, search results, a news
   * article, a review, notifications, a comment thread. `app` is the invented app's name.
   */
  | { t: 'screen'; kind: ScreenKind; app: string; fields: ScreenField[] }
  | { t: 'table'; align: CellAlign[]; head: Run[][]; rows: Run[][][] }
  /** A centred line (title pages, dedications). */
  | { t: 'center'; runs: Run[]; size?: 'title' | 'subtitle' | 'large' | 'small' }
  /** Vertical space, in lines. */
  | { t: 'space'; lines: number }
  /**
   * An image: in the text, or on a page of its own. `src` is its path in the project; `width` a
   * share of the text column (the full column when absent). `chapter`: meant for the head of its
   * chapter, where the book moves the first one.
   */
  | {
      t: 'image'
      src: string
      alt: string
      caption: Run[]
      width?: number
      page?: boolean
      /** Across two facing pages in print; a page of its own elsewhere. */
      spread?: boolean
      chapter?: boolean
    }

/** An image at the head of a chapter, above its heading. */
export interface SectionImage {
  src: string
  alt: string
  width?: number
}

/** One text message: who sent it, and whether it sits on the phone owner's side. */
export interface Message {
  from?: string
  /** The phone owner's message, on the right. */
  me: boolean
  /** The first message in a row from one sender: its name is printed above it. */
  head: boolean
  runs: Run[]
}

export type CellAlign = 'left' | 'center' | 'right' | null

export type SectionKind =
  | 'title'
  | 'copyright'
  | 'dedication'
  | 'epigraph'
  | 'toc'
  | 'part'
  | 'chapter'
  | 'also-by'
  | 'reading-order'
  | 'teaser'
  /** A series bible's dossier or cards. */
  | 'entry'
  | 'about'
  | 'newsletter'
  | 'notes'
  | 'bibliography'
  | 'glossary'
  | 'index'
  /** A page the writer wrote before or after the story (pages.ts): acknowledgements, a foreword. */
  | 'page'

export type SectionRole = 'front' | 'body' | 'back'

export interface Note {
  n: number
  runs: Run[]
}

export interface Section {
  id: string
  kind: SectionKind
  role: SectionRole
  /** A chapter's number in the book, from 1. */
  n?: number
  /** The heading as printed ("Chapter One"), and the title under it, if any. */
  label?: string
  title?: string
  /** What the table of contents shows. Absent: left out of the contents. */
  toc?: string
  blocks: Block[]
  /** An image above the heading. */
  image?: SectionImage
  /** What a page before or after the story is (pages.ts `PageKind`), for a `page` section. */
  page?: string
  /** Notes called in this section, in order. */
  notes: Note[]
  /** The index: its terms by letter, each with the key its marks carry in the text. */
  index?: IndexGroup[]
}

/** One heading of the index: a term, its subentries and its cross-references. */
export interface IndexEntry {
  term: Run[]
  /** The key the term's marks carry in the text; absent when only its subentries have pages. */
  key?: string
  /** "See" (or, with pages, "see also"): the terms to look under. */
  see: Run[][]
  subs: { term: Run[]; key: string }[]
}

/** The entries under one letter. `letter` is empty for terms that start with a digit or a sign. */
export interface IndexGroup {
  letter: string
  entries: IndexEntry[]
}

export interface BookMeta {
  title: string
  subtitle?: string
  /** The pen name, empty when the book has none. */
  author: string
  /** "Vell, Mara": the ebook's file-as, the manuscript running head. */
  authorSort: string
  /** Who holds the copyright: the pen name's copyright holder, or the name. */
  copyright: string
  /** The language the book prints its own words in: a translation's, or the original's. */
  language: BookLanguage
  /** The precise language tag the book is written in (`en-GB`): its language and spelling. */
  tag: Spelling
  /** ISBN of this edition, digits only, or a stable `urn:uuid:` when there is none. */
  identifier: string
  isbn?: string
  publisher?: string
  year: string
  description?: string
  keywords?: string[]
  /** The readers' reading age range ("8-12"), for children's and teen books (audience.ts). */
  typicalAgeRange?: string
  /** The text follows the Easy Read rules (FALC in French): the readers are easy read. */
  easyRead?: boolean
  series?: { name: string; number?: number }
  /** ISO time of this compile. */
  modified: string
}

export interface Book {
  meta: BookMeta
  sections: Section[]
  /** Where notes go: under each page (print, Word) or at the end of the chapter or the book. */
  notes: 'footnotes' | 'chapter' | 'book'
  /** Word: the comments the tracked changes carry, by number (`Run.commentStart`). */
  comments?: string[]
  /** How the book looks, from its export style; absent for Shiro's Classic style. */
  design?: Design
  /**
   * How story screens look: drawn like the app (absent), or as plain boxes with no fills for
   * readers that cannot show more, such as Kindle (docs/write/screens.md).
   */
  screens?: 'plain'
  /** Japanese set in vertical lines, pages turning from right to left. */
  vertical?: boolean
}

export function plain(runs: Run[]): string {
  return runs.map((r) => (r.br ? ' ' : r.text)).join('')
}
