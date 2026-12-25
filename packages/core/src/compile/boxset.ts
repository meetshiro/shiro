/**
 * A box set (docs/export-styles): several books of a series in one, read live from their projects,
 * so a fix in book 2 is in the box set too. It has its own title and copyright pages and contents,
 * a title page before each book, each book's chapters numbered as in the book, and one back matter
 * at the end.
 */
import type { Vault } from '../vault/vault'
import type { Block, Book, Section } from './ast'
import { bookString, buildBook, uuidFrom, type PublishInfo, type SeriesContext } from './book'
import type { BoxSetOptions, StoreId } from './editions'
import type { CompileSettings } from './presets'
import type { Design } from './styles'

export interface BoxSetBook {
  vault: Vault
  publish: PublishInfo
  /** Its number in the series. */
  number?: number
}

export interface BoxSetInput {
  books: BoxSetBook[]
  settings: CompileSettings
  options: BoxSetOptions
  series: SeriesContext
  /** The edition's id, for a stable identifier. */
  id: string
  design?: Design
  store?: StoreId
  now?: Date
  /** Texts in place of scenes' own, by scene id, for every book. */
  texts?: ReadonlyMap<string, string>
}

/** The prefix a book's image paths get in the box set (`readBookImages` reads them from it). */
export const boxSetKey = (i: number) => `b${i + 1}`

function prefixImages(bs: Block[], key: string): Block[] {
  return bs.map((b) => {
    if (b.t === 'image') return { ...b, src: `${key}:${b.src}` }
    if (b.t === 'quote' || b.t === 'callout' || b.t === 'verse' || b.t === 'letter')
      return { ...b, blocks: prefixImages(b.blocks, key) }
    if (b.t === 'list') return { ...b, items: b.items.map((i) => prefixImages(i, key)) }
    return b
  })
}

/** What a box set calls each book: "Book 2", "Tome 2", "Band 2", "Libro 2", "किताब 2", "第2巻". */
const VOLUME: Record<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', { one: string; many: string }> = {
  en: { one: 'Book {n}', many: 'Books {lo}–{hi}' },
  fr: { one: 'Tome {n}', many: 'Tomes {lo} à {hi}' },
  de: { one: 'Band {n}', many: 'Bände {lo}–{hi}' },
  es: { one: 'Libro {n}', many: 'Libros {lo} a {hi}' },
  hi: { one: 'किताब {n}', many: 'किताबें {lo}–{hi}' },
  ja: { one: '第{n}巻', many: '第{lo}～{hi}巻' },
}
const volumeLabel = (lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', n: number) =>
  VOLUME[lang].one.replace('{n}', String(n))

/** "Books 1–3", "Tomes 1 à 3". */
function rangeLine(lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', nums: number[]): string {
  if (!nums.length) return ''
  const lo = Math.min(...nums)
  const hi = Math.max(...nums)
  if (lo === hi) return volumeLabel(lang, lo)
  return VOLUME[lang].many.replace('{lo}', String(lo)).replace('{hi}', String(hi))
}

export function buildBoxSet(input: BoxSetInput): Book {
  const { books, options: o, series } = input
  if (!books.length) throw new Error('A box set needs at least one book.')
  const first = books[0]!
  const lang = first.vault.project.language
  const s: CompileSettings = {
    ...input.settings,
    // Notes stay with their chapter: note numbers start again in every book.
    notes: input.settings.notes === 'book' ? 'chapter' : input.settings.notes,
    index: false,
  }
  const numbers = books.map((b, i) => b.number ?? i + 1)
  // Japanese runs the series and the volumes together: 「{series}第1～3巻」.
  const title =
    o.title.trim() || `${series.name}${lang === 'ja' ? '' : ', '}${rangeLine(lang, numbers)}`
  const sections: Section[] = []
  let sid = 0
  const add = (sec: Omit<Section, 'id'>) => {
    const x = { ...sec, id: `s${++sid}` } as Section
    sections.push(x)
    return x
  }

  // The box set's own front matter, from the first book's: its author, publisher and year.
  const front = buildBook({
    vault: first.vault,
    settings: {
      ...s,
      front: { ...s.front, dedication: false, epigraph: false, toc: false },
      back: { alsoBy: false, readingOrder: false, about: false, newsletter: false, teaser: false },
      exclude: first.vault.manuscript.children.map((c) => c.id),
    },
    publish: { ...first.publish, subtitle: o.subtitle, isbn: undefined, ebookIsbn: undefined },
    series: null,
    ...(input.design ? { design: input.design } : {}),
    ...(input.now ? { now: input.now } : {}),
  })
  for (const sec of front.sections)
    if (sec.role === 'front' && sec.kind !== 'toc') {
      if (sec.kind === 'title') {
        // The box set's title, and which books it holds.
        const blocks = sec.blocks.map((b) =>
          b.t === 'center' && b.size === 'title' ? { ...b, runs: [{ text: title }] } : b,
        )
        blocks.push(
          { t: 'space', lines: 2 },
          { t: 'center', runs: [{ text: rangeLine(lang, numbers) }], size: 'small' },
        )
        add({ ...sec, blocks })
      } else add(sec)
    }
  const toc =
    s.front.toc && !s.tocAtEnd
      ? add({
          kind: 'toc',
          role: 'front',
          title: bookString(lang, 'contents'),
          blocks: [],
          notes: [],
        })
      : null

  // Each book: its title page, then its chapters.
  books.forEach((b, i) => {
    const key = boxSetKey(i)
    const built = buildBook({
      vault: b.vault,
      settings: {
        ...s,
        front: {
          title: false,
          copyright: false,
          dedication: o.bookFront && s.front.dedication,
          epigraph: o.bookFront && s.front.epigraph,
          toc: false,
        },
        back: {
          alsoBy: false,
          readingOrder: false,
          about: false,
          newsletter: false,
          teaser: false,
        },
        exclude: [],
      },
      publish: b.publish,
      series: null,
      ...(input.design ? { design: input.design } : {}),
      ...(input.texts ? { texts: input.texts } : {}),
    })
    const label = volumeLabel(lang, numbers[i]!)
    add({
      kind: 'part',
      role: 'body',
      label,
      title: b.vault.project.title,
      toc: `${label} · ${b.vault.project.title}`,
      blocks: [],
      notes: [],
    })
    for (const sec of built.sections) {
      if (sec.kind === 'toc') continue
      const image =
        sec.image && sec.image.src !== input.design?.headingImage
          ? { ...sec.image, src: `${key}:${sec.image.src}` }
          : sec.image
      add({
        ...sec,
        // A book's dedication and epigraph sit in the body, after its title page.
        role: sec.role === 'front' ? 'body' : sec.role,
        blocks: prefixImages(sec.blocks, key),
        ...(image ? { image } : {}),
        ...(o.contents === 'books' || sec.role !== 'body' ? { toc: undefined } : {}),
      })
    }
  })

  // One back matter, as the last book's: the series in order, the next book, the author.
  const last = books[books.length - 1]!
  const back = buildBook({
    vault: last.vault,
    settings: {
      ...s,
      front: { title: false, copyright: false, dedication: false, epigraph: false, toc: false },
      exclude: last.vault.manuscript.children.map((c) => c.id),
    },
    publish: first.publish,
    series: {
      ...series,
      books: series.books.map((x) => ({ ...x, current: x.title === last.vault.project.title })),
    },
    ...(input.design ? { design: input.design } : {}),
    ...(input.store ? { store: input.store } : {}),
  })
  for (const sec of back.sections)
    if (sec.role === 'back' && !['toc', 'notes', 'bibliography', 'index'].includes(sec.kind))
      add(sec)

  const tocAt =
    toc ??
    (s.front.toc
      ? add({
          kind: 'toc',
          role: 'back',
          title: bookString(lang, 'contents'),
          blocks: [],
          notes: [],
        })
      : null)
  if (tocAt)
    tocAt.blocks = sections
      .filter((x) => x.toc && x !== tocAt)
      .map((x) => ({ t: 'p', runs: [{ text: x.toc! }], first: true }) as Block)

  return {
    meta: {
      ...front.meta,
      title,
      ...(o.subtitle ? { subtitle: o.subtitle } : {}),
      identifier: `urn:uuid:${uuidFrom(`${series.name}:${input.id}`)}`,
      series: { name: series.name },
    },
    sections,
    notes: s.notes === 'book' ? 'chapter' : s.notes,
    ...(input.design ? { design: input.design } : {}),
  }
}
