// Story screens (screens.ts) as HTML, for the EPUB and the web page. The markup is the same for
// every reader; the style sheet picks the look: drawn like the app, or plain boxes for readers
// that ask for no fills and no fixed colours (Kindle). Both are real text: a screen reflows with
// the reader's font and size, reads aloud, and shows in night mode.
import type { Block, Run } from './ast'
import { bookString } from './book'
import type { BookLanguage } from '../translations'
import { SCREEN_SPECS, screenParts, type ScreenPart, type ScreenWords } from './screens'

type Screen = Extract<Block, { t: 'screen' }>

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The words a screen prints around its fields, in the book's language. */
export function screenWords(lang: BookLanguage): ScreenWords {
  return {
    from: bookString(lang, 'screenFrom'),
    to: bookString(lang, 'screenTo'),
    cc: bookString(lang, 'screenCc'),
    date: bookString(lang, 'screenDate'),
  }
}

/** What a screen is, for screen readers and the manuscript: "Post, Pinwheel". */
export function screenName(b: Screen, lang: BookLanguage): string {
  const kind = bookString(lang, `screen_${b.kind}`)
  return b.app ? `${kind}, ${b.app}` : kind
}

export interface ScreenHtmlContext {
  runs: (rs: Run[]) => string
  /** The address of a picture in the output, or null when it is not there. */
  img: (src: string, alt: string) => string | null
  lang: BookLanguage
}

/** One screen as an `aside` named for screen readers. XHTML: void tags are closed. */
export function screenHtml(b: Screen, c: ScreenHtmlContext): string {
  const parts = screenParts(b.kind, b.app, b.fields, screenWords(c.lang))
  const part = (p: ScreenPart): string => {
    switch (p.p) {
      case 'head':
        return `<div class="scr-head">${p.initial ? `<span class="scr-av" aria-hidden="true">${esc(p.initial)}</span>` : ''}${p.app ? `<span class="scr-app">${esc(p.app)}</span>` : ''}<p class="scr-who"><strong>${c.runs(p.title)}</strong>${p.sub ? `<br/><span class="scr-sub">${c.runs(p.sub)}</span>` : ''}</p></div>`
      case 'photo': {
        const src = p.src ? c.img(p.src, p.alt) : null
        const over = p.over
          ? `<p class="scr-over"><strong>${c.runs(p.over.title)}</strong>${p.over.sub ? `<br/><span>${c.runs(p.over.sub)}</span>` : ''}</p>`
          : ''
        return src
          ? `<div class="scr-photo${over ? ' scr-tall' : ''}"><img src="${esc(src)}" alt="${esc(p.alt)}"/>${over}</div>`
          : `<div class="scr-photo scr-frame${over ? ' scr-tall' : ''}"><p class="scr-alt">${esc(p.alt)}</p>${over}</div>`
      }
      case 'text':
        return `<p class="scr-t${p.cls ? ` scr-${p.cls}` : ''}">${c.runs(p.runs)}</p>`
      case 'meta':
        return `<p class="scr-meta">${p.items.map((i) => `<span>${c.runs(i)}</span>`).join(' · ')}</p>`
      case 'rows':
        return `<table class="scr-rows">${p.rows.map((r) => `<tr><th>${esc(r.label)}</th><td>${c.runs(r.runs)}</td></tr>`).join('')}</table>`
      case 'chips':
        return `<p class="scr-chips">${p.items.map((i) => `<span>${esc(i)}</span>`).join(' ')}</p>`
      case 'stars':
        return `<p class="scr-stars" role="img" aria-label="${p.n}/5">${'★'.repeat(p.n)}<span>${'☆'.repeat(5 - p.n)}</span></p>`
      case 'rule':
        return '<hr class="scr-rule"/>'
      case 'item':
        return `<div class="scr-item scr-${p.cls}${p.depth ? ` scr-d${p.depth}` : ''}">${p.parts.map(part).join('')}</div>`
    }
  }
  return `<aside class="scr scr-${b.kind}" aria-label="${esc(screenName(b, c.lang))}">${parts.map(part).join('')}</aside>`
}

/**
 * What every look shares: the screen keeps together, its lines flush left and unindented. Plain
 * is all a Kindle gets: hairline borders, no fills, no colours, nothing side by side.
 */
const SCREEN_BASE = `
aside.scr { display: block; margin: 1.2em 0; padding: 0.7em 0.9em; border: 1px solid; border-radius: 0.6em; text-align: left; text-indent: 0; page-break-inside: avoid; break-inside: avoid; font-size: 0.9em; line-height: 1.35; }
aside.scr p { text-indent: 0; margin: 0 0 0.35em; }
aside.scr .scr-head { margin-bottom: 0.5em; overflow: hidden; }
aside.scr .scr-av { float: left; width: 2em; height: 2em; line-height: 2em; margin-right: 0.5em; border: 1px solid; border-radius: 1em; text-align: center; font-size: 0.9em; }
aside.scr .scr-app { float: right; font-size: 0.7em; letter-spacing: 0.08em; text-transform: uppercase; }
aside.scr .scr-who { margin: 0; }
aside.scr .scr-sub, aside.scr .scr-small, aside.scr .scr-meta, aside.scr .scr-kicker, aside.scr .scr-app { font-size: 0.8em; }
aside.scr .scr-kicker { letter-spacing: 0.06em; text-transform: uppercase; }
aside.scr .scr-photo { margin: 0.5em 0; text-align: center; }
aside.scr .scr-photo img { max-width: 100%; height: auto; }
aside.scr .scr-frame { padding: 1.4em 0.8em; border: 1px dashed; border-radius: 0.4em; }
aside.scr .scr-alt { font-style: italic; margin: 0; }
aside.scr .scr-over { margin: 0.4em 0 0; text-align: left; }
aside.scr .scr-over strong { font-size: 1.3em; }
aside.scr .scr-title { font-weight: bold; font-size: 1.1em; }
aside.scr .scr-headline { font-weight: bold; font-size: 1.35em; line-height: 1.15; }
aside.scr .scr-lead { font-style: italic; }
aside.scr .scr-big { font-size: 1.2em; }
aside.scr .scr-name { font-weight: bold; margin: 0; }
aside.scr .scr-link { text-decoration: underline; }
aside.scr .scr-query { padding: 0.3em 0.8em; border: 1px solid; border-radius: 1em; }
aside.scr .scr-clock { font-size: 2.4em; text-align: center; margin: 0; line-height: 1.1; }
aside.scr.scr-notifications > .scr-small { text-align: center; }
aside.scr .scr-rows { border-collapse: collapse; margin: 0 0 0.3em; }
aside.scr .scr-rows th, aside.scr .scr-rows td { border: 0; padding: 0 0.6em 0.15em 0; text-align: left; font-size: 0.85em; vertical-align: top; }
aside.scr .scr-rows th { font-weight: normal; }
aside.scr .scr-rule { border: 0; border-top: 1px solid; margin: 0.4em 0 0.6em; }
aside.scr .scr-chips span { display: inline-block; margin: 0 0.2em 0.3em 0; padding: 0 0.6em; border: 1px solid; border-radius: 1em; font-size: 0.85em; }
aside.scr .scr-stars { letter-spacing: 0.1em; font-size: 1.1em; }
aside.scr .scr-item { margin: 0.5em 0 0; }
aside.scr .scr-note { padding: 0.45em 0.7em; border: 1px solid; border-radius: 0.6em; }
aside.scr .scr-prompt { padding: 0.5em 0.7em; border: 1px solid; border-radius: 0.6em; }
aside.scr .scr-result { margin-top: 0.7em; }
aside.scr .scr-post { padding-left: 0.7em; border-left: 1px solid; }
aside.scr .scr-d1 { margin-left: 1.2em; }
aside.scr .scr-d2 { margin-left: 2.4em; }
`

/** Drawn like the app, for readers that show fills and colours (Apple Books, Kobo, web). */
const SCREEN_FULL = `
aside.scr { border-color: rgba(128, 128, 128, 0.35); background: rgba(128, 128, 128, 0.07); font-family: -apple-system, "Helvetica Neue", Roboto, Arial, sans-serif; }
aside.scr .scr-app { color: #c2410c; font-weight: bold; letter-spacing: 0.04em; }
aside.scr .scr-av { border: 0; color: #fff; background: #d9467a; background: linear-gradient(135deg, #f59e0b, #d9467a 55%, #8b5cf6); font-weight: bold; }
aside.scr .scr-sub, aside.scr .scr-small, aside.scr .scr-meta, aside.scr .scr-kicker { opacity: 0.7; }
aside.scr .scr-frame { border-color: rgba(128, 128, 128, 0.5); background: rgba(128, 128, 128, 0.08); }
aside.scr .scr-photo img { border-radius: 0.4em; }
aside.scr .scr-comment strong { font-weight: bold; }
aside.scr-profile { padding: 0; overflow: hidden; border-radius: 1em; }
aside.scr-profile > p, aside.scr-profile > .scr-item { margin-left: 0.9em; margin-right: 0.9em; }
aside.scr-profile > .scr-app { color: #f0445a; padding-top: 0.6em; text-align: center; }
aside.scr-profile .scr-photo { margin: 0; position: relative; }
aside.scr-profile .scr-photo img { border-radius: 0; width: 100%; }
aside.scr-profile .scr-tall.scr-frame { padding: 7em 1em 1em; border: 0; border-radius: 0; background: rgba(128, 128, 128, 0.18); }
aside.scr-profile .scr-tall .scr-over { position: absolute; left: 0; right: 0; bottom: 0; margin: 0; padding: 2.5em 0.9em 0.8em; color: #fff; background: linear-gradient(transparent, rgba(0, 0, 0, 0.75)); }
aside.scr-profile .scr-tall.scr-frame .scr-alt { margin-bottom: 3.5em; }
aside.scr-profile .scr-chips span { border-color: #f0445a; color: #f0445a; }
aside.scr-profile .scr-prompt { border: 0; background: rgba(128, 128, 128, 0.1); }
aside.scr-profile .scr-prompt .scr-kicker { color: #f0445a; opacity: 1; font-weight: bold; }
aside.scr-profile > :last-child { margin-bottom: 0.9em; }
aside.scr-email .scr-app { color: #2563eb; }
aside.scr-email .scr-rows th { opacity: 0.6; }
aside.scr-search .scr-query { border-color: rgba(128, 128, 128, 0.5); }
aside.scr-search .scr-link { color: #2563eb; text-decoration: none; font-size: 1.1em; }
aside.scr-search .scr-app { color: #2563eb; }
aside.scr-news { font-family: Georgia, "Times New Roman", serif; background: transparent; border-width: 3px 0 1px; border-radius: 0; }
aside.scr-news .scr-kicker { color: #b91c1c; opacity: 1; font-weight: bold; }
aside.scr-review .scr-stars { color: #f59e0b; }
aside.scr-review .scr-stars span { color: rgba(128, 128, 128, 0.6); }
aside.scr-review .scr-av { background: #0f766e; }
aside.scr-notifications { border-radius: 1.4em; background: rgba(40, 60, 90, 0.12); }
aside.scr-notifications .scr-clock { font-weight: 300; }
aside.scr-notifications .scr-note { border: 0; background: rgba(128, 128, 128, 0.16); border-radius: 0.9em; }
aside.scr-thread .scr-app { color: #ea580c; }
aside.scr-thread .scr-post { border-left-color: rgba(128, 128, 128, 0.4); }
`

/** The style sheet for screens: drawn like the app, or plain (`book.screens`). */
export const screenCss = (plain: boolean) => SCREEN_BASE + (plain ? '' : SCREEN_FULL)

/** The screen as Markdown, as its file keeps it: `> [!post] Pinwheel`, then its fields. */
export function screenMarkdown(b: Screen, md: (rs: Run[]) => string): string {
  const g = SCREEN_SPECS[b.kind].group
  const starts = g?.start ?? []
  const groupKeys = g ? [...g.start, ...g.rest] : []
  let inPart = false
  const chunks: string[][] = [[]]
  for (const f of b.fields) {
    const text = md(f.runs)
    if (f.key === 'text') {
      if (!text.trim()) continue
      chunks.push([text], [])
      inPart = false
      continue
    }
    if (!text.trim() && !f.src) continue
    // Each comment, prompt or result is a paragraph of its own.
    const grouped = groupKeys.includes(f.key)
    if (grouped && (starts.includes(f.key) || !inPart) && chunks[chunks.length - 1]!.length)
      chunks.push([])
    inPart = grouped
    const cur = chunks[chunks.length - 1]!
    cur.push(`${f.key}: ${text}`)
    if (f.src) cur.push(`picture: ${f.src}`)
  }
  const body = chunks.filter((c) => c.length).map((c) => c.join('\n'))
  return [`[!${b.kind}]${b.app ? ` ${b.app}` : ''}`, body.join('\n\n')]
    .filter(Boolean)
    .join('\n')
    .split('\n')
    .map((l) => (l ? `> ${l}` : '>'))
    .join('\n')
}

/** Whether a book holds a screen anywhere, so its style sheet needs the screens' rules. */
export function hasScreens(book: { sections: { blocks: Block[] }[] }): boolean {
  const any = (bs: Block[]): boolean =>
    bs.some(
      (b) =>
        b.t === 'screen' ||
        (b.t === 'list'
          ? b.items.some(any)
          : 'blocks' in b && Array.isArray(b.blocks) && any(b.blocks)),
    )
  return book.sections.some((s) => any(s.blocks))
}

/**
 * Text messages in each conversation look (special.ts TEXT_STYLES), for the EPUB and the web page.
 * The Kindle copy keeps the plain outlined bubbles: it leaves out fills and colours.
 */
export const TEXTS_CSS = `.texts.t-bubbles .msg, .texts.t-cards .msg, .texts.t-gradient .msg, .texts.t-green .msg { border-color: transparent; }
.texts.t-bubbles .msg { background: rgba(120, 120, 128, 0.16); border-radius: 1.1em; }
.texts.t-bubbles .msg.me { background: #0a84ff; color: #fff; }
.texts.t-cards .msg { background: rgba(120, 128, 150, 0.16); border-radius: 1.2em 1.2em 1.2em 0.3em; }
.texts.t-cards .msg.me { background: rgba(26, 115, 232, 0.22); border-radius: 1.2em 1.2em 0.3em 1.2em; }
.texts.t-gradient .msg { background: rgba(120, 120, 128, 0.14); border-radius: 1.2em; }
.texts.t-gradient .msg.me { background: #7b3fe4; background: linear-gradient(135deg, #0a7cff, #a334fa 60%, #ff5c87); color: #fff; }
.texts.t-green { padding: 0.6em; background: rgba(214, 200, 180, 0.3); border-radius: 0.6em; }
.texts.t-green .msg { background: #fff; color: #111; border-radius: 0.5em; }
.texts.t-green .msg.me { background: #d9fdd3; }
`

/** Whether the book has text messages. */
export function hasTexts(book: { sections: { blocks: Block[] }[] }): boolean {
  const any = (bs: Block[]): boolean =>
    bs.some(
      (b) =>
        b.t === 'texts' ||
        (b.t === 'list'
          ? b.items.some(any)
          : 'blocks' in b && Array.isArray(b.blocks) && any(b.blocks)),
    )
  return book.sections.some((s) => any(s.blocks))
}
