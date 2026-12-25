import { LANGUAGES } from './language'
import {
  authorPageGroups,
  type AuthorPageBook,
  type AuthorPageNew,
  type AuthorPageTheme,
} from './authorpage'
import type { StoreId } from './compile/editions'
import { addressText, type PenNameLinkKind } from './pennames'
import { signupText } from './readers'

/**
 * The author page as readers see it (docs/reader-delivery, step 1): the server renders it at
 * `/a/{address}`, and the app renders the same page to preview it before anything is sent.
 * Everything the writer typed is escaped here.
 */

const h = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )

type Lang = 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'

const NB = ' '
const T = {
  en: {
    inOrder: (s: string) => `${s}, in order`,
    book: (n: number) => `Book ${n}`,
    books: 'Books',
    progress: 'In progress',
    newsletter: 'Get the newsletter',
    email: 'Your email',
    signup: 'Sign up',
    also: (n: string) => `Also by ${n}:`,
    made: 'Made with Shiro',
    gone: 'This page is not here any more.',
    stores: {
      kindle: 'Kindle',
      kobo: 'Kobo',
      apple: 'Apple Books',
      google: 'Google Play',
      bn: 'Barnes & Noble',
      other: 'Elsewhere',
    } as Record<StoreId, string>,
    kinds: {
      website: 'Website',
      bookbub: 'BookBub',
      goodreads: 'Goodreads',
      amazon: 'Amazon',
      instagram: 'Instagram',
      tiktok: 'TikTok',
      facebook: 'Facebook',
      bluesky: 'Bluesky',
      threads: 'Threads',
      x: 'X',
      youtube: 'YouTube',
      other: 'Elsewhere',
    } as Record<PenNameLinkKind, string>,
  },
  fr: {
    inOrder: (s: string) => `${s}, dans l’ordre`,
    book: (n: number) => `Tome ${n}`,
    books: 'Livres',
    progress: 'En cours',
    newsletter: 'Recevoir la newsletter',
    email: 'Votre e-mail',
    signup: 'S’inscrire',
    also: (n: string) => `Également de ${n}${NB}:`,
    made: 'Fait avec Shiro',
    gone: 'Cette page n’existe plus.',
    stores: {
      kindle: 'Kindle',
      kobo: 'Kobo',
      apple: 'Apple Books',
      google: 'Google Play',
      bn: 'Barnes & Noble',
      other: 'Ailleurs',
    } as Record<StoreId, string>,
    kinds: {
      website: 'Site web',
      bookbub: 'BookBub',
      goodreads: 'Goodreads',
      amazon: 'Amazon',
      instagram: 'Instagram',
      tiktok: 'TikTok',
      facebook: 'Facebook',
      bluesky: 'Bluesky',
      threads: 'Threads',
      x: 'X',
      youtube: 'YouTube',
      other: 'Ailleurs',
    } as Record<PenNameLinkKind, string>,
  },
  de: {
    inOrder: (s: string) => `${s}, in Reihenfolge`,
    book: (n: number) => `Band ${n}`,
    books: 'Bücher',
    progress: 'In Arbeit',
    newsletter: 'Newsletter abonnieren',
    email: 'Deine E-Mail-Adresse',
    signup: 'Anmelden',
    also: (n: string) => `Ebenfalls von ${n}:`,
    made: 'Gemacht mit Shiro',
    gone: 'Diese Seite gibt es nicht mehr.',
    stores: {
      kindle: 'Kindle',
      kobo: 'Kobo',
      apple: 'Apple Books',
      google: 'Google Play',
      bn: 'Barnes & Noble',
      other: 'Anderswo',
    } as Record<StoreId, string>,
    kinds: {
      website: 'Website',
      bookbub: 'BookBub',
      goodreads: 'Goodreads',
      amazon: 'Amazon',
      instagram: 'Instagram',
      tiktok: 'TikTok',
      facebook: 'Facebook',
      bluesky: 'Bluesky',
      threads: 'Threads',
      x: 'X',
      youtube: 'YouTube',
      other: 'Anderswo',
    } as Record<PenNameLinkKind, string>,
  },
  es: {
    inOrder: (s: string) => `${s}, en orden`,
    book: (n: number) => `Libro ${n}`,
    books: 'Libros',
    progress: 'En curso',
    newsletter: 'Recibir el boletín',
    email: 'Tu correo electrónico',
    signup: 'Suscribirme',
    also: (n: string) => `También de ${n}:`,
    made: 'Hecho con Shiro',
    gone: 'Esta página ya no existe.',
    stores: {
      kindle: 'Kindle',
      kobo: 'Kobo',
      apple: 'Apple Books',
      google: 'Google Play',
      bn: 'Barnes & Noble',
      other: 'En otras tiendas',
    } as Record<StoreId, string>,
    kinds: {
      website: 'Sitio web',
      bookbub: 'BookBub',
      goodreads: 'Goodreads',
      amazon: 'Amazon',
      instagram: 'Instagram',
      tiktok: 'TikTok',
      facebook: 'Facebook',
      bluesky: 'Bluesky',
      threads: 'Threads',
      x: 'X',
      youtube: 'YouTube',
      other: 'En otros sitios',
    } as Record<PenNameLinkKind, string>,
  },
  hi: {
    inOrder: (s: string) => `${s}, क्रम से`,
    book: (n: number) => `किताब ${n}`,
    books: 'किताबें',
    progress: 'जारी है',
    newsletter: 'न्यूज़लेटर पाएँ',
    email: 'आपका ईमेल',
    signup: 'साइन अप करें',
    also: (n: string) => `${n} की और किताबें:`,
    made: 'Shiro से बनाया गया',
    gone: 'यह पेज अब मौजूद नहीं है।',
    stores: {
      kindle: 'Kindle',
      kobo: 'Kobo',
      apple: 'Apple Books',
      google: 'Google Play',
      bn: 'Barnes & Noble',
      other: 'कहीं और',
    } as Record<StoreId, string>,
    kinds: {
      website: 'वेबसाइट',
      bookbub: 'BookBub',
      goodreads: 'Goodreads',
      amazon: 'Amazon',
      instagram: 'Instagram',
      tiktok: 'TikTok',
      facebook: 'Facebook',
      bluesky: 'Bluesky',
      threads: 'Threads',
      x: 'X',
      youtube: 'YouTube',
      other: 'कहीं और',
    } as Record<PenNameLinkKind, string>,
  },
  ja: {
    inOrder: (s: string) => `${s}（読む順）`,
    book: (n: number) => `第${n}巻`,
    books: '作品',
    progress: '執筆中',
    newsletter: 'ニュースレターを受け取る',
    email: 'メールアドレス',
    signup: '登録する',
    also: (n: string) => `${n}のその他の作品：`,
    made: 'Shiroで作成',
    gone: 'このページはもうありません。',
    stores: {
      kindle: 'Kindle',
      kobo: 'Kobo',
      apple: 'Apple Books',
      google: 'Google Play',
      bn: 'Barnes & Noble',
      other: 'その他のストア',
    } as Record<StoreId, string>,
    kinds: {
      website: 'ウェブサイト',
      bookbub: 'BookBub',
      goodreads: 'Goodreads',
      amazon: 'Amazon',
      instagram: 'Instagram',
      tiktok: 'TikTok',
      facebook: 'Facebook',
      bluesky: 'Bluesky',
      threads: 'Threads',
      x: 'X',
      youtube: 'YouTube',
      other: 'その他',
    } as Record<PenNameLinkKind, string>,
  },
}

/** Paper, ink, muted, line and accent, in light then dark. Each pair passes AA for body text. */
const THEMES: Record<AuthorPageTheme, [string[], string[]]> = {
  paper: [
    ['#f6f2ea', '#22201c', '#625c52', '#e3dccd', '#2c3a5c'],
    ['#1c1a17', '#ece6da', '#a49c8d', '#36322b', '#9fb0d8'],
  ],
  sand: [
    ['#f4ecdf', '#2a2118', '#6a5a46', '#e2d5c0', '#8a4b1f'],
    ['#1d1813', '#efe5d6', '#b09e86', '#3a3127', '#e3a06c'],
  ],
  sea: [
    ['#eef3f3', '#14232a', '#4e6067', '#d5e1e2', '#1f5d6b'],
    ['#11191c', '#e2ecee', '#93a7ad', '#26353a', '#7fc3d1'],
  ],
  forest: [
    ['#f0f2ea', '#1c2418', '#56604d', '#dbe0cf', '#3d6a35'],
    ['#151a12', '#e5eadc', '#9daa92', '#2c3426', '#9ccb8d'],
  ],
  ink: [
    ['#f4f4f2', '#141416', '#5a5a60', '#e0e0dc', '#141416'],
    ['#121214', '#ececea', '#a2a2a8', '#2c2c30', '#ececea'],
  ],
  rose: [
    ['#f7efee', '#2b1b1d', '#6d5457', '#ead9d8', '#8c2f43'],
    ['#1d1415', '#f0e2e3', '#b39a9d', '#3a2a2c', '#e894a6'],
  ],
}

/** A theme's paper and accent, light or dark, for the swatches in the app. */
export function authorPageSwatch(
  theme: AuthorPageTheme,
  dark = false,
): { paper: string; accent: string } {
  const c = (THEMES[theme] ?? THEMES.paper)[dark ? 1 : 0]
  return { paper: c[0]!, accent: c[4]! }
}

const vars = (c: string[]) =>
  `--bg:${c[0]};--ink:${c[1]};--muted:${c[2]};--line:${c[3]};--accent:${c[4]}`

/** French puts a non-breaking space before : ; ! ? */
const fr = (lang: Lang, s: string) => (lang === 'fr' ? s.replace(/ ([:;!?])/g, `${NB}$1`) : s)

/** The language a reader sees: theirs when the page has a bio in it, else the page's first. */
export function pageLang(page: AuthorPageNew, wanted: Lang): Lang {
  if (page.bio[wanted]) return wanted
  if (page.bio.en) return 'en'
  const first = LANGUAGES.find((l) => page.bio[l])
  if (first) return first
  return page.books[0]?.language ?? wanted
}

/** Markdown bios, as plain paragraphs: emphasis marks go, links keep their words. */
function paragraphs(md: string): string[] {
  return md
    .split(/\n\s*\n/)
    .map((p) =>
      p
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/^\s*(#{1,6}|>)\s*/gm, '')
        .replace(/\*\*|__|[*`]/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean)
}

function firstSentence(md: string): string {
  const p = paragraphs(md)[0] ?? ''
  // Hindi ends a sentence with the danda, Japanese with 。！？ and no space after them.
  const m = /^(.{20,200}?(?:[.!?।](?=\s|$)|[。！？]))/.exec(p)
  return (m ? m[1]! : p).slice(0, 200)
}

/** Where the page's images are read from: the server's address, or data URLs in a preview. */
export type AuthorPageImageUrl = (hash: string) => string

function bookHtml(b: AuthorPageBook, lang: Lang, img: AuthorPageImageUrl, author: string): string {
  const t = T[lang]
  const stores = (Object.keys(b.stores) as StoreId[])
    .filter((s) => b.stores[s])
    .map(
      (s) =>
        `<a class="store" href="${h(b.stores[s]!)}" rel="noopener" target="_blank">${h(t.stores[s])}</a>`,
    )
    .join('')
  const out = !stores
  return `<article class="book">
${
  b.cover
    ? `<img class="cover" src="${h(img(b.cover))}" alt="${h(b.title)}" loading="lazy" width="96" height="144">`
    : `<div class="cover none" aria-hidden="true"><span>${h(b.title)}</span><span>${h(author)}</span></div>`
}
<div class="info">
${b.series ? `<span class="no">${h(t.book(b.series.index))}${out ? ` · ${h(t.progress)}` : ''}</span>` : out ? `<span class="no">${h(t.progress)}</span>` : ''}
<h3>${h(b.title)}</h3>
${
  b.description
    ? paragraphs(b.description)
        .map((p) => `<p>${h(p)}</p>`)
        .join('')
    : ''
}
${stores ? `<div class="stores">${stores}</div>` : ''}
</div>
</article>`
}

/** The public page at `/a/{address}`: all of it rendered here, readable with no script. */
export function authorPageHtml(
  page: AuthorPageNew,
  wanted: Lang,
  url: string,
  img: AuthorPageImageUrl = (hash) => `${url}/images/${hash}`,
): string {
  const lang = pageLang(page, wanted)
  const t = T[lang]
  const [light, dark] = THEMES[page.theme] ?? THEMES.paper
  const bio = page.bio[lang] ?? page.bio.en ?? LANGUAGES.map((l) => page.bio[l]).find(Boolean) ?? ''
  const groups = authorPageGroups(page.books)
  const links = page.links
    .map(
      (l) =>
        `<a href="${h(l.url)}" rel="noopener me" target="_blank" title="${h(addressText(l.url))}">${h(t.kinds[l.kind])}</a>`,
    )
    .join('')
  const desc = bio ? firstSentence(bio) : page.name
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${h(page.name)}</title>
<meta name="description" content="${h(desc)}">
<link rel="canonical" href="${h(url)}">
<meta property="og:type" content="profile">
<meta property="og:title" content="${h(page.name)}">
<meta property="og:description" content="${h(desc)}">
<meta property="og:url" content="${h(url)}">
${page.photo ? `<meta property="og:image" content="${h(img(page.photo))}">` : ''}
<meta name="twitter:card" content="summary">
<style>
:root{${vars(light)};color-scheme:light}
@media (prefers-color-scheme:dark){:root{${vars(dark)};color-scheme:dark}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:18px/1.5 "EB Garamond","Iowan Old Style",Garamond,Georgia,"Noto Serif Devanagari","Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif}
main{max-width:720px;margin:0 auto;padding:56px max(20px,env(safe-area-inset-left)) 64px;display:flex;flex-direction:column;gap:32px}
.sans{font-family:-apple-system,"Segoe UI",Helvetica,Arial,sans-serif}
header{display:grid;grid-template-columns:112px minmax(0,1fr);gap:22px;align-items:center}
header.nophoto{grid-template-columns:minmax(0,1fr)}
.photo{width:112px;height:112px;border-radius:50%;object-fit:cover;background:var(--line)}
h1{font-weight:500;font-size:clamp(34px,7vw,46px);line-height:1.05;margin:0 0 8px}
.bio p{margin:0 0 8px;color:var(--muted)}
@media (max-width:520px){header{grid-template-columns:minmax(0,1fr)}.photo{width:96px;height:96px}}
.links{display:flex;flex-wrap:wrap;gap:6px}
.links a{font:13px/1 -apple-system,"Segoe UI",sans-serif;color:var(--muted);text-decoration:none;border:1px solid var(--line);border-radius:999px;padding:6px 11px}
.links a:hover,.store:hover{border-color:var(--ink);color:var(--ink)}
.signup{display:flex;flex-direction:column;gap:10px;margin:28px 0;border:1px solid var(--line);border-radius:12px;padding:16px}.signup .field{display:flex;flex-direction:column;gap:4px;font-size:13px;color:var(--muted)}.signup input[type=email]{height:38px;padding:0 10px;border:1px solid var(--line);border-radius:8px;background:transparent;color:inherit;font:inherit}.signup .consent{display:flex;gap:8px;align-items:flex-start;font-size:14px}.signup .btn{align-self:flex-start;border:0;cursor:pointer;font:inherit;font-weight:600}
.news{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;border:1px solid var(--line);border-radius:12px;padding:14px 16px;font:15px/1.4 -apple-system,"Segoe UI",sans-serif}
.btn{background:var(--accent);color:var(--bg);text-decoration:none;font-weight:600;border-radius:8px;padding:9px 14px;white-space:nowrap}
h2{font:600 12px/1 -apple-system,"Segoe UI",sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin:8px 0 4px}
.book{display:grid;grid-template-columns:96px minmax(0,1fr);gap:18px;padding:16px 0;border-bottom:1px solid var(--line)}
section .book:last-child{border-bottom:0}
.cover{width:96px;height:auto;aspect-ratio:2/3;object-fit:cover;border-radius:3px;box-shadow:0 2px 8px rgba(0,0,0,.18);background:var(--line)}
.cover.none{display:flex;flex-direction:column;justify-content:space-between;padding:10px 8px;font-size:12px;line-height:1.2;color:var(--muted);box-shadow:none;border:1px solid var(--line);background:repeating-linear-gradient(45deg,transparent 0 6px,var(--line) 6px 7px)}
.no{font:12.5px/1 -apple-system,"Segoe UI",sans-serif;color:var(--muted)}
.book h3{font-weight:500;font-size:23px;line-height:1.2;margin:4px 0 6px}
.book p{margin:0 0 6px;color:var(--muted);font-size:17px}
.stores{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.store{font:13px/1 -apple-system,"Segoe UI",sans-serif;color:var(--ink);text-decoration:none;border:1px solid var(--line);border-radius:7px;padding:7px 10px}
.also{color:var(--muted);font-size:17px;margin:0}
footer{font:12px/1 -apple-system,"Segoe UI",sans-serif;color:var(--muted);text-align:center}
footer a{color:inherit}
a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
</style></head><body><main>
<header class="${page.photo ? '' : 'nophoto'}">
${page.photo ? `<img class="photo" src="${h(img(page.photo))}" alt="" width="112" height="112">` : ''}
<div><h1>${h(page.name)}</h1>
${
  bio
    ? `<div class="bio">${paragraphs(bio)
        .map((p) => `<p>${h(p)}</p>`)
        .join('')}</div>`
    : ''
}
</div></header>
${links ? `<nav class="links" aria-label="Links">${links}</nav>` : ''}
${
  page.newsletter
    ? `<div class="news sans">${page.newsletter.text ? `<span>${h(fr(lang, page.newsletter.text))}</span>` : '<span></span>'}<a class="btn" href="${h(page.newsletter.url)}" rel="noopener" target="_blank">${h(t.newsletter)}</a></div>`
    : ''
}
${groups
  .map(
    (g) =>
      `<section><h2>${h(fr(lang, g.series ? t.inOrder(g.series) : t.books))}</h2>${g.books.map((b) => bookHtml(b, lang, img, page.name)).join('')}</section>`,
  )
  .join('')}
${
  page.signups
    ? `<form class="signup sans" method="post" action="/v1/public/signup"><input type="hidden" name="page" value="${h(page.address)}"><input type="hidden" name="lang" value="${lang}"><label class="field">${h(t.email)}<input type="email" name="email" required autocomplete="email"></label><label class="consent"><input type="checkbox" name="consent" value="yes" required> ${h(signupText(page.name, lang))}</label><button class="btn" type="submit">${h(t.signup)}</button></form>`
    : ''
}
${page.alsoBy.length ? `<p class="also">${h(t.also(page.name))}${lang === 'ja' ? '' : ' '}${h(page.alsoBy.join(lang === 'ja' ? '、' : ', '))}</p>` : ''}
<footer><a href="https://meetshiro.com" rel="noopener">${h(t.made)}</a></footer>
</main></body></html>`
}

/** The page a taken-down or unknown address answers with. */
export function authorPageGone(lang: Lang): string {
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Shiro</title><style>body{margin:0;display:grid;place-items:center;min-height:100vh;background:#f6f2ea;color:#22201c;font:18px/1.5 Georgia,serif}@media (prefers-color-scheme:dark){body{background:#1c1a17;color:#ece6da}}</style>
</head><body><p>${h(T[lang].gone)}</p></body></html>`
}
