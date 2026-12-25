// Markdown, HTML and plain text outputs: one file holding the whole book.
import type { Block, Book, Run, Section } from './ast'
import { japaneseCss, japaneseHtml } from '../japanese/book'
import { escapeRuby, writeRuby } from '../japanese/ruby'
import { langOf } from '../language'
import { bookString } from './book'
import { breakHtml, designCss, headingInner } from './design'
import type { FontFiles } from './fonts'
import { base64, dataUrl, imageMarkdown, type BookImages } from './images'
import type { CompileSettings } from './presets'
import { htmlTable, lines } from './runs'
import { SCRIPT_CSS, scriptFountain, scriptHtml, scriptText } from './script'
import { screenParts, screenPlainLines } from './screens'
import {
  hasScreens,
  screenCss,
  TEXTS_CSS,
  screenHtml,
  screenMarkdown,
  screenName,
  screenWords,
} from './screens-html'

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Runs as inline Markdown; in a table cell, pipes are escaped and line breaks are `<br>`. */
function mdRuns(rs: Run[], cell = false): string {
  return rs
    .map((r) => {
      if (r.br) return cell ? '<br>' : '\\\n'
      if (r.note) return `[^${r.note}]`
      const words = r.ruby || r.dots ? writeRuby(r) : escapeRuby(r.text)
      let t = r.code ? `\`${r.text}\`` : words.replace(/([*_`[\]\\])/g, '\\$1')
      if (cell) t = t.replace(/\|/g, '\\|')
      if (!t) return ''
      if (r.em) t = `*${t}*`
      if (r.strong) t = `**${t}**`
      if (r.u) t = `<u>${t}</u>`
      if (r.s) t = `<s>${t}</s>`
      if (r.href) t = `[${t}](${r.href})`
      return t
    })
    .join('')
}

/** A block quote around Markdown blocks, with a first line naming its kind if it has one. */
function quoted(head: string | null, inner: string[]): string {
  return [...(head ? [head] : []), inner.join('\n\n')]
    .join('\n')
    .split('\n')
    .map((l) => (l ? `> ${l}` : '>'))
    .join('\n')
}

function mdBlocks(bs: Block[], s: CompileSettings): string[] {
  return bs.flatMap((b): string[] => {
    switch (b.t) {
      case 'p':
      case 'center':
        return [mdRuns(b.runs)]
      case 'h':
        return [`${'#'.repeat(Math.min(6, b.level + 1))} ${mdRuns(b.runs)}`]
      case 'break':
        return [s.sceneBreak.trim() ? '***' : '']
      case 'quote':
        return [
          quoted(b.by ? '[!quote]' : null, [
            ...mdBlocks(b.blocks, s),
            ...(b.by ? [`— ${mdRuns(b.by)}`] : []),
          ]),
        ]
      case 'callout':
        return [
          quoted(`[!${b.kind}]${b.title ? ` ${mdRuns(b.title)}` : ''}`, mdBlocks(b.blocks, s)),
        ]
      case 'script':
        return [quoted(b.style ? '[!play]' : '[!script]', [scriptFountain(b.els, mdRuns)])]
      case 'verse':
      case 'letter':
        return [quoted(`[!${b.t}]`, mdBlocks(b.blocks, s))]
      case 'screen':
        return [screenMarkdown(b, (rs) => mdRuns(rs))]
      case 'texts': {
        const owner = b.messages.find((m) => m.me && m.from)?.from
        return [
          quoted(
            `[!texts${b.style ? `|${b.style}` : ''}]${owner ? ` ${owner}` : ''}`,
            b.messages.map((m) => `${m.head && m.from ? `**${m.from}:** ` : ''}${mdRuns(m.runs)}`),
          ),
        ]
      }
      case 'table': {
        const row = (cells: Run[][]) => `| ${cells.map((c) => mdRuns(c, true)).join(' | ')} |`
        const cols = Math.max(b.head.length, ...b.rows.map((r) => r.length))
        const head = b.head.length ? b.head : Array.from({ length: cols }, () => [])
        const rule = head.map((_c, i) => {
          const a = b.align[i]
          return a === 'center' ? ':---:' : a === 'right' ? '---:' : a === 'left' ? ':---' : '---'
        })
        return [[row(head), `| ${rule.join(' | ')} |`, ...b.rows.map(row)].join('\n')]
      }
      case 'list':
        return [
          b.items
            .map(
              (i, n) => `${b.ordered ? `${n + (b.start ?? 1)}.` : '-'} ${mdBlocks(i, s).join(' ')}`,
            )
            .join('\n'),
        ]
      case 'space':
        return []
      case 'image':
        return [
          imageMarkdown({
            src: b.src,
            alt: b.alt,
            caption: mdRuns(b.caption),
            width: b.width ?? 100,
            placement: b.spread ? 'spread' : b.page ? 'page' : 'inline',
          }),
        ]
    }
  })
}

function heading(sec: Section): string {
  return [sec.label, sec.title].filter(Boolean).join(': ')
}

/** The book as one Markdown file, notes as Markdown footnotes. */
export function toMarkdown(book: Book, s: CompileSettings): string {
  const out: string[] = []
  const notes: string[] = []
  // Notes restart per chapter in the book; Markdown footnotes need unique labels.
  for (const sec of book.sections) {
    if (sec.kind === 'toc' || sec.kind === 'notes') continue
    if (sec.kind === 'title') {
      out.push(`# ${book.meta.title}`)
      if (book.meta.subtitle) out.push(`*${book.meta.subtitle}*`)
      if (book.meta.author) out.push(book.meta.author)
      continue
    }
    const h = heading(sec)
    if (sec.image)
      out.push(
        imageMarkdown({
          ...sec.image,
          caption: '',
          width: sec.image.width ?? 100,
          placement: 'chapter',
        }),
      )
    if (h) out.push(`${sec.kind === 'part' ? '#' : '##'} ${h}`)
    const body = mdBlocks(sec.blocks, s).join('\n\n')
    const tag = (n: number) => (book.notes === 'book' ? `${n}` : `${sec.id}-${n}`)
    out.push(body.replace(/\[\^(\d+)\]/g, (_m, n: string) => `[^${tag(Number(n))}]`))
    for (const n of sec.notes) notes.push(`[^${tag(n.n)}]: ${mdRuns(n.runs)}`)
  }
  return `${[...out.filter((x) => x !== ''), ...(notes.length ? [notes.join('\n')] : [])].join('\n\n')}\n`
}

/** The book as plain text: no markup, notes at the end of each chapter. */
export function toPlainText(book: Book, s: CompileSettings): string {
  const text = (rs: Run[]) =>
    rs.map((r) => (r.br ? '\n' : r.note ? `[${r.note}]` : r.ruby ? writeRuby(r) : r.text)).join('')
  const indent = (ls: string[]) => ls.map((l) => l.replace(/^(?=.)/gm, '    '))
  const blocks = (bs: Block[]): string[] =>
    bs.flatMap((b): string[] => {
      switch (b.t) {
        case 'p':
        case 'h':
        case 'center':
          return [text(b.runs)]
        case 'break':
          return [s.sceneBreak.trim() || '']
        case 'quote':
          return indent([...blocks(b.blocks), ...(b.by ? [`— ${text(b.by)}`] : [])])
        case 'callout':
          return indent([...(b.title ? [text(b.title)] : []), ...blocks(b.blocks)])
        case 'script':
          return scriptText(b.els, text)
        case 'verse':
        case 'letter':
          return indent(blocks(b.blocks))
        case 'screen':
          return indent([
            [
              `[${screenName(b, book.meta.language)}]`,
              ...screenPlainLines(
                screenParts(b.kind, b.app, b.fields, screenWords(book.meta.language)),
              ),
            ].join('\n'),
          ])
        case 'texts':
          return [
            b.messages
              .map((m) => `${m.me ? '    ' : ''}${m.from ? `${m.from}: ` : ''}${text(m.runs)}`)
              .join('\n'),
          ]
        case 'table':
          return [
            [...(b.head.length ? [b.head] : []), ...b.rows]
              .map((r) => r.map((c) => text(c).replace(/\n/g, ' ')).join(' | '))
              .join('\n'),
          ]
        case 'list':
          return b.items.map(
            (i, n) => `${b.ordered ? `${n + (b.start ?? 1)}.` : '-'} ${blocks(i).join(' ')}`,
          )
        case 'space':
          return []
        case 'image': {
          const said = [b.alt.trim(), text(b.caption).trim()].filter(Boolean).join(' · ')
          const label = bookString(book.meta.language, 'image', { text: said })
          return [`[${said ? label : label.replace(/\s*:\s*$/, '')}]`]
        }
      }
    })
  const out: string[] = []
  for (const sec of book.sections) {
    if (sec.kind === 'toc') continue
    if (sec.kind === 'title') {
      out.push([book.meta.title, book.meta.subtitle, book.meta.author].filter(Boolean).join('\n'))
      continue
    }
    if (sec.kind === 'notes') {
      out.push(
        sec.title ?? '',
        ...book.sections.flatMap((x) => x.notes.map((n) => `${n.n}. ${text(n.runs)}`)),
      )
      continue
    }
    const h = heading(sec)
    if (h) out.push(h.toLocaleUpperCase())
    out.push(...blocks(sec.blocks))
    if (book.notes !== 'book') out.push(...sec.notes.map((n) => `${n.n}. ${text(n.runs)}`))
  }
  return `${out.join('\n\n').replace(/\n{3,}/g, '\n\n')}\n`
}

/** The book as one HTML page, its images carried inside it. */
export function toHtml(
  book: Book,
  s: CompileSettings,
  images: BookImages = new Map(),
  fonts: Map<string, FontFiles> = new Map(),
): string {
  const design = book.design
  const src = (path: string) => {
    const img = images.get(path)
    return img ? dataUrl(img) : path
  }
  const runs = (sec: Section, rs: Run[]) =>
    rs
      .map((r) => {
        if (r.br) return '<br>'
        if (r.note)
          return `<sup><a href="#${noteId(sec, r.note)}" id="ref-${noteId(sec, r.note)}">${r.note}</a></sup>`
        let h =
          r.ruby || r.dots || book.vertical ? japaneseHtml(r, esc, !!book.vertical) : esc(r.text)
        if (r.code) h = `<code>${h}</code>`
        if (r.em) h = `<em>${h}</em>`
        if (r.strong) h = `<strong>${h}</strong>`
        if (r.u) h = `<u>${h}</u>`
        if (r.s) h = `<s>${h}</s>`
        if (r.href) h = `<a href="${esc(r.href)}">${h}</a>`
        return h
      })
      .join('')
  const noteId = (sec: Section, n: number) => (book.notes === 'book' ? `n${n}` : `${sec.id}-n${n}`)
  const blocks = (sec: Section, bs: Block[]): string =>
    bs
      .map((b) => {
        switch (b.t) {
          case 'p':
            return `<p${b.first ? ' class="first"' : ''}>${runs(sec, b.runs)}</p>`
          case 'center':
            return `<p class="center${b.size ? ` ${b.size}` : ''}">${runs(sec, b.runs)}</p>`
          case 'h':
            return `<h${Math.min(6, b.level + 1)}>${runs(sec, b.runs)}</h${Math.min(6, b.level + 1)}>`
          case 'break': {
            if (design) {
              const o = design.ornament
              const img = o && 'src' in o ? images.get(o.src) : undefined
              return (
                breakHtml(design, s.sceneBreak, img ? dataUrl(img) : undefined) ||
                '<hr class="space">'
              )
            }
            return s.sceneBreak.trim()
              ? `<p class="break" role="separator">${esc(s.sceneBreak)}</p>`
              : '<hr class="space">'
          }
          case 'quote':
            return `<blockquote>${blocks(sec, b.blocks)}${b.by ? `<p class="by">— ${runs(sec, b.by)}</p>` : ''}</blockquote>`
          case 'callout':
            return `<div class="callout ${esc(b.kind)}" role="note">${b.title ? `<p class="callout-title">${runs(sec, b.title)}</p>` : ''}${blocks(sec, b.blocks)}</div>`
          case 'script':
            return scriptHtml(b.els, (r) => runs(sec, r), b.style)
          case 'verse':
            return `<div class="verse">${b.blocks
              .map((x) =>
                x.t === 'p'
                  ? `<p>${lines(x.runs)
                      .map((l) => `<span class="line">${runs(sec, l)}</span>`)
                      .join('')}</p>`
                  : blocks(sec, [x]),
              )
              .join('')}</div>`
          case 'letter':
            return `<div class="letter">${blocks(sec, b.blocks)}</div>`
          case 'screen':
            return screenHtml(b, {
              runs: (rs) => runs(sec, rs),
              img: (p) => {
                const img = images.get(p)
                return img ? dataUrl(img) : null
              },
              lang: book.meta.language,
            })
          case 'texts':
            return `<div class="texts t-${b.style ?? 'bubbles'}">${b.messages
              .map(
                (m) =>
                  `${m.head && m.from && !m.me ? `<p class="sender">${esc(m.from)}</p>` : ''}<p class="msg${m.me ? ' me' : ''}">${runs(sec, m.runs)}</p>`,
              )
              .join('')}</div>`
          case 'table':
            return htmlTable(b, (rs) => runs(sec, rs))
          case 'list': {
            const tag = b.ordered ? 'ol' : 'ul'
            const from = b.ordered && b.start !== undefined ? ` start="${b.start}"` : ''
            return `<${tag}${from}>${b.items.map((i) => `<li>${blocks(sec, i)}</li>`).join('')}</${tag}>`
          }
          case 'space':
            return ''
          case 'image': {
            const whole = b.page || b.spread
            const cls = whole ? ' class="full-page"' : ''
            const w = b.width && b.width < 100 && !whole ? ` style="width:${b.width}%"` : ''
            const caption = b.caption.length
              ? `<figcaption>${runs(sec, b.caption)}</figcaption>`
              : ''
            return `<figure${cls}${w}><img src="${esc(src(b.src))}" alt="${esc(b.alt)}">${caption}</figure>`
          }
        }
      })
      .join('\n')
  const notes = (sec: Section, list: { sec: Section; n: number; runs: Run[] }[]) =>
    `<ol class="notes">${list.map((n) => `<li id="${noteId(n.sec, n.n)}" value="${n.n}">${runs(sec, n.runs)} <a href="#ref-${noteId(n.sec, n.n)}">↩</a></li>`).join('')}</ol>`
  const body = book.sections
    .map((sec) => {
      if (sec.kind === 'title')
        return `<header class="title-page"><h1>${esc(book.meta.title)}</h1>${book.meta.subtitle ? `<p class="subtitle">${esc(book.meta.subtitle)}</p>` : ''}${book.meta.author ? `<p class="author">${esc(book.meta.author)}</p>` : ''}</header>`
      if (sec.kind === 'toc')
        return `<nav class="toc"><h2>${esc(sec.title ?? '')}</h2><ol>${book.sections
          .filter((x) => x.toc && x !== sec)
          .map((x) => `<li><a href="#${x.id}">${esc(x.toc!)}</a></li>`)
          .join('')}</ol></nav>`
      if (sec.kind === 'notes')
        return `<section id="${sec.id}"><h2>${esc(sec.title ?? '')}</h2>${notes(
          sec,
          book.sections.flatMap((x) => x.notes.map((n) => ({ sec: x, ...n }))),
        )}</section>`
      const h =
        design && (sec.kind === 'chapter' || sec.kind === 'part')
          ? `<h2 class="heading">${headingInner(sec, design)}</h2>`
          : sec.label || sec.title
            ? `<h2>${sec.label ? `<span class="label">${esc(sec.label)}</span>` : ''}${sec.title ? `<span class="title">${esc(sec.title)}</span>` : ''}</h2>`
            : ''
      const n =
        book.notes !== 'book' && sec.notes.length
          ? notes(
              sec,
              sec.notes.map((x) => ({ sec, ...x })),
            )
          : ''
      const art = sec.image
        ? `<div class="chapter-image${design?.opening.band ? ' band' : ''}"${sec.image.width && sec.image.width < 100 ? ` style="width:${sec.image.width}%"` : ''}><img src="${esc(src(sec.image.src))}" alt="${esc(sec.image.alt)}"></div>`
        : ''
      return `<section id="${sec.id}" class="${sec.kind}">${art}${h}\n${blocks(sec, sec.blocks)}${n}</section>`
    })
    .join('\n')
  return `<!doctype html>
<html lang="${book.meta.tag}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(book.meta.title)}</title>
<style>
body { max-width: 34em; margin: 3em auto; padding: 0 1em; font: 1.15em/1.55 Georgia, serif; }
p { margin: 0; text-indent: 1.2em; }
p.first, p.center { text-indent: 0; }
.center, .title-page, h1, h2 { text-align: center; font-weight: normal; }
h2 { margin: 3em 0 1.5em; }
h2 .label { display: block; font-size: 0.75em; }
.break { text-align: center; text-indent: 0; margin: 1em 0; }
.notes { font-size: 0.9em; margin-top: 2em; }
blockquote p { text-indent: 0; }
.by { margin-top: 0.4em; text-align: right; font-style: italic; }
.callout { margin: 1em 0; padding: 0.6em 0.9em; border: 1px solid; border-left-width: 4px; border-radius: 4px; }
.callout p { text-indent: 0; margin: 0 0 0.5em; }
.callout-title { font-weight: bold; }
${SCRIPT_CSS}.verse { margin: 1em 0 1em 2em; }
.verse p { text-indent: 0; margin: 0 0 1em; }
.verse .line { display: block; padding-left: 1.5em; text-indent: -1.5em; }
.letter { margin: 1em 1.5em; }
.letter p { text-indent: 0; margin: 0 0 0.75em; }
.texts { display: flex; flex-direction: column; align-items: flex-start; gap: 0.25em; margin: 1em 0; font-family: system-ui, sans-serif; font-size: 0.85em; }
.texts p { text-indent: 0; }
.texts .sender { margin-top: 0.5em; font-size: 0.8em; opacity: 0.7; }
.texts .msg { max-width: 75%; padding: 0.4em 0.8em; border-radius: 1.1em; background: #e9e9eb; }
.texts .msg.me { align-self: flex-end; background: #2a6df4; color: #fff; }
table { margin: 1em auto; border-collapse: collapse; }
th, td { padding: 0.3em 0.6em; border: 1px solid #999; vertical-align: top; text-align: left; }
figure, .chapter-image { margin: 1.5em auto; text-align: center; }
figure img { max-width: 100%; height: auto; }
figure[style] img, .chapter-image img { width: 100%; }
figcaption { margin-top: 0.5em; font-size: 0.85em; font-style: italic; }
.chapter-image { margin-top: 3em; }
${design ? designCss(design, fonts, (family, face) => fontDataUrl(fonts.get(family)?.[face]), langOf(book.meta.language) === 'ja') : ''}
${hasScreens(book) ? screenCss(false) : ''}${TEXTS_CSS}
${langOf(book.meta.language) === 'ja' ? japaneseCss(!!book.vertical, false, !design) : ''}
</style>
</head>
<body>
${body}
</body>
</html>
`
}

/** A font file as a data address, for a page that carries its fonts. */
export function fontDataUrl(f: { data: Uint8Array; format: 'ttf' | 'otf' } | undefined): string {
  return f ? `data:font/${f.format};base64,${base64(f.data)}` : '""'
}
