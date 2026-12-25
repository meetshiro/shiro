// Fetches the public sample of the writing benchmark's voice texts from Wikisource and writes
// them to bench/texts: ~2,000 words from the middle of a public-domain novel, then the author's
// own next ~400 words, which the model never sees.
//   pnpm --filter @shiro/ai exec node scripts/bench-texts.mjs
// The scored set is meant to be unpublished texts written for the benchmark, kept out of this
// repository and given with --texts; these are the sample anyone can run.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'bench', 'texts')
const CONTEXT_WORDS = 2000
const REAL_WORDS = 400

const SOURCES = [
  {
    id: 'romance-en',
    genre: 'romance',
    lang: 'en',
    title: 'Persuasion',
    author: 'Jane Austen',
    host: 'en',
    pages: ['Persuasion/Chapter XIX', 'Persuasion/Chapter XX'],
  },
  {
    id: 'fantasy-en',
    genre: 'fantasy',
    lang: 'en',
    title: 'Phantastes',
    author: 'George MacDonald',
    host: 'en',
    pages: ['Phantastes/Chapter 10', 'Phantastes/Chapter XIII'],
  },
  {
    id: 'sf-en',
    genre: 'sf',
    lang: 'en',
    title: 'The First Men in the Moon',
    author: 'H. G. Wells',
    host: 'en',
    pages: [
      'The First Men in the Moon (1901)/Chapter 13',
      'The First Men in the Moon (1901)/Chapter 14',
    ],
  },
  {
    id: 'romance-fr',
    genre: 'romance',
    lang: 'fr',
    title: 'La Petite Fadette',
    author: 'George Sand',
    host: 'fr',
    pages: ['La Petite Fadette/20', 'La Petite Fadette/21', 'La Petite Fadette/22'],
  },
  {
    id: 'fantasy-fr',
    genre: 'fantasy',
    lang: 'fr',
    title: 'La Morte amoureuse',
    author: 'Théophile Gautier',
    host: 'fr',
    pages: ['La Morte amoureuse'],
    skipWords: 4500,
  },
  {
    id: 'sf-fr',
    genre: 'sf',
    lang: 'fr',
    title: 'De la Terre à la Lune',
    author: 'Jules Verne',
    host: 'fr',
    pages: ['De la Terre à la Lune/Chapitre 19', 'De la Terre à la Lune/Chapitre 20'],
  },
]

const ENTITIES = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const unescape = (s) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&(\w+);/g, (m, n) => ENTITIES[n] ?? m)

/** The page's paragraphs of prose: no headers, page numbers, notes or headings. */
function paragraphs(html) {
  const clean = html
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<sup[^>]*class="[^"]*reference[\s\S]*?<\/sup>/g, '')
    .replace(/<span[^>]*class="[^"]*pagenum[^"]*"[^>]*>[\s\S]*?<\/span>/g, '')
  const out = []
  for (const m of clean.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)) {
    // Verse (epigraphs, songs) is set in lines: the benchmark continues prose.
    if (/<br\s*\/?>/.test(m[1]) || /(?:&#160;|&nbsp;|\u00a0){3}/.test(m[1])) continue
    const t = unescape(m[1].replace(/<[^>]+>/g, ''))
      .replace(/[ \t\r\n]+/g, ' ')
      .trim()
    if (!t || /Wikisource|◄|►/.test(t)) continue
    if (/^(chapter|chapitre)\b/i.test(t) || /^[IVXLC\d .—-]+$/.test(t)) continue
    // A heading in capitals ("MR. CAVOR MAKES SOME SUGGESTIONS").
    if (t === t.toUpperCase() && /\p{Lu}/u.test(t)) continue
    out.push(t)
  }
  return out
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms))

/** One page, slowly: Wikimedia refuses bursts, so a refusal waits and asks again. */
async function page(host, title) {
  const url = `https://${host}.wikisource.org/w/api.php?action=parse&format=json&prop=text&redirects=1&maxlag=5&page=${encodeURIComponent(title)}`
  for (let attempt = 0; attempt < 6; attempt++) {
    await pause(attempt ? 30000 * attempt : 3000)
    const res = await fetch(url, { headers: { 'user-agent': 'writing-bench/0.1' } })
    const body = await res.text()
    if (!body.startsWith('{')) continue
    const json = JSON.parse(body)
    if (json.error?.code === 'maxlag') continue
    if (json.error) throw new Error(`${title}: ${json.error.info}`)
    return paragraphs(json.parse.text['*'])
  }
  throw new Error(`${title}: Wikisource kept refusing`)
}

const words = (s) => s.split(/\s+/).filter(Boolean).length

mkdirSync(OUT, { recursive: true })
for (const s of SOURCES) {
  const all = []
  for (const p of s.pages) all.push(...(await page(s.host, p)))
  let i = 0
  for (let skipped = 0; skipped < (s.skipWords ?? 0) && i < all.length; i++)
    skipped += words(all[i])
  const take = (min) => {
    const got = []
    let n = 0
    while (n < min && i < all.length) {
      got.push(all[i])
      n += words(all[i++])
    }
    return { got, n }
  }
  const context = take(CONTEXT_WORDS)
  const real = take(REAL_WORDS)
  if (real.n < REAL_WORDS * 0.75) throw new Error(`${s.id}: only ${real.n} words after the context`)
  const source = `https://${s.host}.wikisource.org/wiki/${encodeURIComponent(s.pages[0].replaceAll(' ', '_'))}`
  const file = [
    '---',
    `id: ${s.id}`,
    `genre: ${s.genre}`,
    `lang: ${s.lang}`,
    `title: ${JSON.stringify(s.title)}`,
    `author: ${JSON.stringify(s.author)}`,
    `source: ${source}`,
    'licence: public domain',
    '---',
    '',
    context.got.join('\n\n'),
    '',
    '---8<---',
    '',
    real.got.join('\n\n'),
    '',
  ].join('\n')
  writeFileSync(join(OUT, `${s.id}.md`), file)
  console.log(`${s.id}: ${context.n} + ${real.n} words`)
}
