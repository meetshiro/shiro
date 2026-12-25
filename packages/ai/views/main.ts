// Shiro's view in a client that shows MCP Apps, such as Claude (docs/agents/mcp.md section 8.1).
// One page draws the book at a glance (`overview`) and the changes waiting for the writer
// (`review`), from the tool result the host hands it. It follows the host's theme and type, fits
// its content inline, and opens full screen for the whole outline or a change-by-change review.
// The MCP Apps SDK comes in a script of its own before this one (`sdk.ts`), as `ShiroApps`.

import type { App as AppType, McpUiHostContext } from '@modelcontextprotocol/ext-apps'
import type {
  ChangeRow,
  OverviewData,
  Piece,
  ProposalRow,
  ReadingData,
  ReadingScene,
  ReviewData,
  SceneRow,
} from '../src/mcp/views/data'
import { wordsFor, type Words } from './i18n'

type Sdk = typeof import('@modelcontextprotocol/ext-apps')
const sdk = (globalThis as unknown as { ShiroApps: Sdk }).ShiroApps

type Data = OverviewData | ReadingData | ReviewData
type View = Data['view']
interface Result {
  structuredContent?: Record<string, unknown>
  content?: { type: string; text?: string }[]
  isError?: boolean
  _meta?: Record<string, unknown>
}

/**
 * The server's ticket for Apply and Reject, in the `_meta` of its results (never the model's): only
 * this view's buttons send it back (src/mcp/views/tools.ts `TICKET_KEY`).
 */
const TICKET_KEY = 'meetshiro.com/view-ticket'
let ticket = ''
function keepTicket(r: Result) {
  const t = r._meta?.[TICKET_KEY]
  if (typeof t === 'string' && t) ticket = t
}

// ---------------------------------------------------------------- state

const app: AppType = new sdk.App(
  { name: 'Shiro', version: '1.0.0' },
  { availableDisplayModes: ['inline', 'fullscreen'] },
)
let ctx: McpUiHostContext = {}
let data: Data | null = null
let status: { text: string; bad?: boolean } | null = null
let busy = false
/** Chapters folded in the outline, and the scene opened. */
const folded = new Set<string>()
let openScene: string | null = null
let filter: string | null | undefined = undefined
/** What the writer did here, told to Claude for its next turn. */
const decisions: string[] = []
/** Changes applied and found out of date, over the writer's last click (Apply all counts all). */
let tally = { applied: 0, stale: 0 }

let words: Words = wordsFor(undefined).t
let locale = 'en'
const root = document.getElementById('root')!

// ---------------------------------------------------------------- small helpers

type Child = Node | string | null | undefined | false
function h(tag: string, attrs: Record<string, unknown> = {}, ...kids: Child[]): HTMLElement {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue
    if (k === 'class') el.className = String(v)
    else if (k.startsWith('on') && typeof v === 'function')
      el.addEventListener(k.slice(2), v as EventListener)
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v)
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  for (const c of kids) if (c !== null && c !== undefined && c !== false) el.append(c)
  return el
}
const num = (n: number) => new Intl.NumberFormat(locale).format(n)
const date = (iso: string) => {
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00` : iso)
  return Number.isNaN(d.getTime())
    ? iso
    : new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(d)
}
const ago = (iso: string) => {
  const s = (new Date(iso).getTime() - Date.now()) / 1000
  if (!Number.isFinite(s)) return iso
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  if (s > -60) return rtf.format(0, 'second')
  if (s > -3600) return rtf.format(Math.round(s / 60), 'minute')
  if (s > -86400) return rtf.format(Math.round(s / 3600), 'hour')
  return date(iso)
}
const full = () => ctx.displayMode === 'fullscreen'
const canFull = () => (ctx.availableDisplayModes ?? ['inline', 'fullscreen']).includes('fullscreen')

function button(
  label: string,
  onclick: () => void,
  o: { primary?: boolean; quiet?: boolean; small?: boolean; disabled?: boolean } = {},
) {
  return h(
    'button',
    {
      type: 'button',
      class: ['btn', o.primary && 'primary', o.quiet && 'quiet', o.small && 'small']
        .filter(Boolean)
        .join(' '),
      disabled: o.disabled || busy,
      onclick,
    },
    label,
  )
}

/** Asks the host to show the view full screen: only from the writer's own click. */
async function expand() {
  try {
    await app.requestDisplayMode({ mode: 'fullscreen' })
  } catch {
    // The host keeps the view where it is.
  }
}

function bar(parts: { value: number; cls: string; title?: string }[], total: number) {
  return h(
    'div',
    { class: 'bar', role: 'presentation' },
    ...parts
      .filter((p) => p.value > 0)
      .map((p) =>
        h('span', {
          class: p.cls,
          title: p.title,
          style: { width: `${Math.min(100, (p.value / Math.max(1, total)) * 100)}%` },
        }),
      ),
  )
}

// ---------------------------------------------------------------- the overview

/** Statuses in the book, most scenes first, each with its own shade of the accent. */
function statusShade(o: OverviewData, s: string | null) {
  const i = o.statuses.findIndex((x) => x.status === s)
  return s === null ? 'tone-none' : `tone-${Math.min(4, Math.max(0, i))}`
}

function overview(o: OverviewData): HTMLElement {
  const g = o.goals
  const head = h(
    'header',
    { class: 'head' },
    h('h1', { class: 'book' }, o.title || words.untitled),
    h(
      'p',
      { class: 'meta' },
      [words.words(num(o.words)), words.chapters(o.chapters.length), words.scenes(o.scenes)].join(
        ' · ',
      ),
    ),
  )
  const stats = h('div', { class: 'stats' })
  if (g.target) {
    const pct = Math.min(100, Math.round((o.words / g.target) * 100))
    stats.append(
      h(
        'div',
        { class: 'stat wide' },
        h(
          'div',
          { class: 'stat-row' },
          h('span', { class: 'label' }, words.ofTarget(num(o.words), num(g.target))),
          h(
            'span',
            { class: 'value' },
            new Intl.NumberFormat(locale, { style: 'percent' }).format(pct / 100),
          ),
        ),
        bar([{ value: o.words, cls: 'fill' }], g.target),
        g.deadline ? h('span', { class: 'caption' }, words.by(date(g.deadline))) : null,
      ),
    )
  }
  if (g.daily || g.today)
    stats.append(
      h(
        'div',
        { class: 'stat' },
        h('span', { class: 'label' }, words.today),
        h(
          'span',
          { class: 'value' },
          g.daily ? words.todayOf(num(g.today), num(g.daily)) : words.todayWords(num(g.today)),
        ),
        g.daily ? bar([{ value: g.today, cls: 'fill' }], g.daily) : null,
      ),
    )
  if (g.run.n)
    stats.append(
      h(
        'div',
        { class: 'stat' },
        h('span', { class: 'label' }, words.streak),
        h(
          'span',
          { class: 'value' },
          g.run.unit === 'weeks' ? words.weeks(g.run.n) : words.days(g.run.n),
        ),
      ),
    )

  const shown = o.statuses.slice(0, 5)
  const mix =
    o.scenes > 0
      ? h(
          'div',
          { class: 'mix' },
          bar(
            shown.map((s) => ({
              value: s.scenes,
              cls: statusShade(o, s.status),
              title: `${s.status ?? words.noStatus}: ${s.scenes}`,
            })),
            o.scenes,
          ),
          h(
            'ul',
            { class: 'legend' },
            ...shown.map((s) =>
              h(
                'li',
                {},
                h('span', { class: `dot ${statusShade(o, s.status)}` }),
                `${s.status ?? words.noStatus} `,
                h('b', {}, String(s.scenes)),
              ),
            ),
          ),
        )
      : null

  const waiting = o.waiting
    ? h(
        'div',
        { class: 'notice' },
        h('span', { class: 'pulse', 'aria-hidden': 'true' }),
        words.waiting(o.waiting),
      )
    : null

  if (!full())
    return h(
      'section',
      { class: 'card' },
      head,
      stats.childElementCount ? stats : null,
      mix,
      waiting,
      h(
        'div',
        { class: 'actions' },
        canFull() ? button(words.openOutline, () => void expand(), { primary: true }) : null,
        o.waiting ? button(words.review, () => void show('review')) : null,
      ),
    )

  // Full screen: the whole outline, folded by chapter, filtered by status.
  const filters = h(
    'div',
    { class: 'segmented', role: 'group' },
    ...[undefined, ...o.statuses.map((s) => s.status)].map((s) =>
      h(
        'button',
        {
          type: 'button',
          class: filter === s ? 'on' : '',
          'aria-pressed': filter === s ? 'true' : 'false',
          onclick: () => {
            filter = s
            render()
          },
        },
        s === undefined ? words.all : (s ?? words.noStatus),
      ),
    ),
  )
  const most = Math.max(1, ...o.chapters.map((c) => c.words))
  const list = h('ol', { class: 'outline' })
  for (const c of o.chapters) {
    const scenes = c.scenes.filter(
      (s) => filter === undefined || (s.hidden ? null : s.status) === filter,
    )
    if (!scenes.length) continue
    const closed = folded.has(c.id)
    list.append(
      h(
        'li',
        { class: 'chapter' },
        h(
          'div',
          { class: 'chapter-row' },
          h(
            'button',
            {
              type: 'button',
              class: 'chapter-head',
              'aria-expanded': closed ? 'false' : 'true',
              onclick: () => {
                if (closed) folded.delete(c.id)
                else folded.add(c.id)
                render()
              },
            },
            h('span', { class: `chev${closed ? '' : ' open'}`, 'aria-hidden': 'true' }),
            h(
              'span',
              { class: 'grow' },
              c.part && c.part !== c.title ? h('span', { class: 'part' }, `${c.part} › `) : null,
              c.title || words.untitled,
            ),
            h('span', { class: 'num' }, num(c.words)),
            h('span', { class: 'mini' }, bar([{ value: c.words, cls: 'fill' }], most)),
          ),
          c.words > 0
            ? button(words.read, () => void read({ chapter: c.id }), { quiet: true, small: true })
            : null,
        ),
        closed ? null : h('ol', { class: 'scenes' }, ...scenes.map((s) => sceneRow(o, s))),
      ),
    )
  }
  return h(
    'section',
    { class: 'page' },
    head,
    stats.childElementCount ? stats : null,
    mix,
    waiting
      ? h(
          'div',
          { class: 'row' },
          waiting,
          button(words.review, () => void show('review')),
        )
      : null,
    o.statuses.length > 1 ? filters : null,
    list,
  )
}

function sceneRow(o: OverviewData, s: SceneRow) {
  const open = openScene === s.id
  return h(
    'li',
    { class: `scene${open ? ' open' : ''}${s.leftOut ? ' out' : ''}` },
    h(
      'button',
      {
        type: 'button',
        class: 'scene-head',
        disabled: s.hidden,
        'aria-expanded': open ? 'true' : 'false',
        onclick: () => {
          openScene = open ? null : s.id
          render()
          if (!open) tellFocus(s)
        },
      },
      h('span', { class: 'n' }, String(s.n)),
      h('span', { class: 'grow scene-title' }, s.hidden ? words.hidden : s.title),
      s.status && !s.hidden
        ? h('span', { class: `chip ${statusShade(o, s.status)}` }, s.status)
        : null,
      h('span', { class: 'num' }, num(s.words)),
    ),
    open
      ? h(
          'div',
          { class: 'scene-body' },
          s.synopsis ? h('p', { class: 'synopsis' }, s.synopsis) : null,
          h(
            'p',
            { class: 'caption' },
            [s.pov ? words.pov(s.pov) : '', s.leftOut ? words.leftOut : '']
              .filter(Boolean)
              .join(' · '),
          ),
          h(
            'div',
            { class: 'actions' },
            s.words > 0
              ? button(words.readScene, () => void read({ scene: s.id }), {
                  small: true,
                  primary: true,
                })
              : null,
            button(words.workOn, () => void workOn(s), { small: true }),
          ),
        )
      : null,
  )
}

/** Claude sees which scene the writer opened, for its next turn. */
function tellFocus(s: SceneRow) {
  void app
    .updateModelContext({
      content: [
        {
          type: 'text',
          text: `In Shiro’s outline, the writer opened the scene “${s.title}” (${s.id}).`,
        },
      ],
    })
    .catch(() => undefined)
}

async function workOn(s: Pick<SceneRow, 'id' | 'title'>) {
  try {
    const r = await app.sendMessage({
      role: 'user',
      content: [{ type: 'text', text: words.workOnMessage(s.title, s.id) }],
    })
    status = r.isError ? { text: words.notSent, bad: true } : null
  } catch {
    status = null
  }
  render()
}

// ---------------------------------------------------------------- the reader

/**
 * One paragraph of the writer's Markdown as the reader shows it: emphasis, strong and struck
 * words, built as nodes (never as HTML, since the text is the book's).
 */
function prose(text: string): Node[] {
  const out: Node[] = []
  const re =
    /(\*\*|__)(?=\S)([\s\S]+?)(?<=\S)\1|(\*|_)(?=\S)([\s\S]+?)(?<=\S)\3|~~(?=\S)([\s\S]+?)(?<=\S)~~/g
  let last = 0
  for (const m of text.matchAll(re)) {
    if (m.index > last) out.push(document.createTextNode(text.slice(last, m.index)))
    if (m[2] !== undefined) out.push(h('strong', {}, ...prose(m[2])))
    else if (m[4] !== undefined) out.push(h('em', {}, ...prose(m[4])))
    else out.push(h('s', {}, ...prose(m[5]!)))
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(document.createTextNode(text.slice(last)))
  return out
}

/** A block of the scene: a heading, a break, a quote, a list or a paragraph. */
function block(p: string): HTMLElement {
  if (/^(\*\s*){3,}$|^(-\s*){3,}$|^(_\s*){3,}$|^#$/.test(p)) return h('p', { class: 'break' }, '⁂')
  const head = /^(#{1,6})\s+(.*)$/s.exec(p)
  if (head) return h('h4', { class: 'in-scene' }, ...prose(head[2]!))
  if (/^>\s?/.test(p))
    return h(
      'blockquote',
      {},
      ...prose(
        p
          .split('\n')
          .map((l) => l.replace(/^>\s?/, '').replace(/^\[![a-z-]+\]\s*/i, ''))
          .join('\n'),
      ),
    )
  if (/^([-*+]|\d+[.)])\s/.test(p))
    return h(
      'ul',
      {},
      ...p.split('\n').map((l) => h('li', {}, ...prose(l.replace(/^\s*([-*+]|\d+[.)])\s+/, '')))),
    )
  return h('p', {}, ...prose(p.replace(/<br\s*\/?>/gi, '\n')))
}

function readingScene(s: ReadingScene, inline: boolean) {
  const caption = [
    words.words(num(s.words)),
    s.pov ? words.pov(s.pov) : '',
    s.leftOut ? words.leftOut : '',
  ]
    .filter(Boolean)
    .join(' · ')
  const text = inline ? s.paragraphs.slice(0, 3) : s.paragraphs
  return h(
    'article',
    { class: 'read-scene', id: `scene-${s.id}` },
    h(
      'header',
      { class: 'read-scene-head' },
      h('h3', {}, h('span', { class: 'n' }, String(s.n)), s.hidden ? words.hidden : s.title),
      h('span', { class: 'caption' }, caption),
      inline || s.hidden
        ? null
        : button(words.workOn, () => void workOn({ id: s.id, title: s.title }), {
            quiet: true,
            small: true,
          }),
    ),
    s.hidden
      ? h('p', { class: 'caption' }, words.hiddenText)
      : text.length
        ? h('div', { class: 'prose' }, ...text.map(block))
        : h('p', { class: 'caption' }, words.empty),
  )
}

function reading(r: ReadingData): HTMLElement {
  const c = r.chapter
  const head = h(
    'header',
    { class: 'head' },
    h('p', { class: 'meta' }, r.title || words.untitled),
    h(
      'h1',
      { class: 'heading' },
      c.part && c.part !== c.title ? h('span', { class: 'part' }, `${c.part} › `) : null,
      c.title || words.untitled,
    ),
    h('p', { class: 'meta' }, [words.words(num(c.words)), words.scenes(c.scenes)].join(' · ')),
  )
  if (!full()) {
    const first = r.scenes.find((s) => s.id === r.focus) ?? r.scenes[0]
    return h(
      'section',
      { class: 'card' },
      head,
      first ? h('div', { class: 'excerpt' }, readingScene(first, true)) : null,
      h(
        'div',
        { class: 'actions' },
        canFull() ? button(words.readFull, () => void expand(), { primary: true }) : null,
      ),
    )
  }
  const nav = h(
    'nav',
    { class: 'read-nav' },
    r.prev
      ? button(`← ${r.prev.title || words.untitled}`, () => void read({ chapter: r.prev!.id }), {
          quiet: true,
        })
      : h('span'),
    r.next
      ? button(`${r.next.title || words.untitled} →`, () => void read({ chapter: r.next!.id }))
      : h('span'),
  )
  return h(
    'section',
    { class: 'page reader' },
    h(
      'div',
      { class: 'actions' },
      button(`← ${words.outline}`, () => void show('overview'), { quiet: true, small: true }),
    ),
    head,
    ...r.scenes.map((s) => readingScene(s, false)),
    r.more
      ? h(
          'div',
          { class: 'actions' },
          button(words.goOn, () => void read({ chapter: c.id, from: r.more! }), { primary: true }),
        )
      : null,
    nav,
  )
}

/** Opens a chapter in the reader, full screen, and tells Claude what the writer reads. */
async function read(args: { chapter?: string; scene?: string; from?: number }) {
  if (!full()) void expand()
  await show('reading', args)
  const r = data?.view === 'reading' ? data : null
  if (!r) return
  if (!r.focus) window.scrollTo({ top: 0 })
  void app
    .updateModelContext({
      content: [
        {
          type: 'text',
          text: `In Shiro’s reader, the writer is reading ${r.chapter.title || 'a chapter'} (${r.chapter.id})${r.focus ? `, from the scene ${r.focus}` : ''}.`,
        },
      ],
    })
    .catch(() => undefined)
}

// ---------------------------------------------------------------- the review

/** At most this many proposals, and changes of each, inline; full screen shows them all. */
const INLINE_PROPOSALS = 4
const INLINE_CHANGES = 5

function pieces(ps: Piece[]) {
  return h(
    'p',
    { class: 'diff' },
    ...ps.map((p) => (p.t === 'same' ? p.s : h(p.t === 'del' ? 'del' : 'ins', {}, p.s))),
  )
}

function stateTag(state: string) {
  if (state === 'applied') return h('span', { class: 'tag ok' }, words.applied)
  if (state === 'rejected') return h('span', { class: 'tag' }, words.rejected)
  if (state === 'stale') return h('span', { class: 'tag warn' }, words.stale)
  if (state === 'gone') return h('span', { class: 'tag' }, words.settledElsewhere)
  return null
}

/** `lone`: the only change waiting in the view, whose Apply is the view's one primary button. */
function changeRow(r: ReviewData, p: ProposalRow, c: ChangeRow, lone: boolean) {
  const waits = c.state === 'waiting'
  return h(
    'li',
    { class: `change${waits ? '' : ' settled'}`, 'data-op': String(c.op) },
    h(
      'div',
      { class: 'change-head' },
      h('span', { class: 'what' }, words.what[c.what] ?? words.what.other!),
      c.target ? h('span', { class: 'target grow' }, c.target) : h('span', { class: 'grow' }),
      stateTag(c.state),
    ),
    c.fields?.length
      ? h(
          'dl',
          { class: 'fields' },
          ...c.fields.flatMap((f) => [
            h('dt', {}, words.field[f.name] ?? f.name),
            h(
              'dd',
              {},
              f.before ? h('del', {}, f.before) : null,
              f.before && f.after ? ' → ' : null,
              f.after ? h('ins', {}, f.after) : null,
            ),
          ]),
        )
      : null,
    c.diff?.length ? pieces(c.diff) : null,
    c.note ? h('p', { class: 'note' }, c.note) : null,
    c.why ? h('p', { class: 'why' }, c.why) : null,
    r.canApply && waits
      ? h(
          'div',
          { class: 'actions end' },
          button(words.reject, () => void decide('reject', p, c.op), { quiet: true, small: true }),
          button(words.apply, () => void decide('apply', p, c.op), { small: true, primary: lone }),
        )
      : null,
  )
}

function proposalCard(r: ReviewData, p: ProposalRow, inline: boolean, lone: boolean) {
  const changes = inline ? p.changes.slice(0, INLINE_CHANGES) : p.changes
  const open = p.changes.some((c) => c.state === 'waiting')
  return h(
    'article',
    { class: `proposal${open ? '' : ' done'}`, 'data-proposal': p.id },
    h(
      'header',
      { class: 'proposal-head' },
      h('h2', {}, p.title),
      h('span', { class: 'caption' }, words.from(p.from, ago(p.at))),
    ),
    h('ol', { class: 'changes' }, ...changes.map((c) => changeRow(r, p, c, lone))),
    inline && p.changes.length > changes.length
      ? h('p', { class: 'caption' }, words.moreChanges(p.changes.length - changes.length))
      : null,
  )
}

/** Changes still waiting in what the view shows. */
const waitingIn = (ps: ProposalRow[]) =>
  ps.reduce((k, p) => k + p.changes.filter((c) => c.state === 'waiting').length, 0)

function review(r: ReviewData): HTMLElement {
  const inline = !full()
  // The proposals waiting, and those settled since the view showed them, in place: newest first.
  const all = [...known.values()].sort((x, y) => y.at.localeCompare(x.at))
  const n = waitingIn(all)
  const shown = inline ? all.slice(0, INLINE_PROPOSALS) : all
  const cut =
    all.length - shown.length + r.more ||
    shown.some((p) => p.changes.length > INLINE_CHANGES && inline)
  const hidden = all.length - shown.length + r.more
  return h(
    'section',
    { class: inline ? 'card' : 'page' },
    h(
      'header',
      { class: 'head' },
      h(
        'h1',
        { class: 'heading' },
        n ? words.waiting(n) : all.length ? words.nothingElse : words.nothingWaits,
      ),
      !all.length
        ? h('p', { class: 'meta' }, words.nothingWaitsHint)
        : r.canApply
          ? n
            ? h('p', { class: 'meta' }, words.decideHere)
            : null
          : h('p', { class: 'meta' }, words.inShiro),
    ),
    ...shown.map((p) => proposalCard(r, p, inline, n === 1)),
    hidden > 0 ? h('p', { class: 'caption' }, words.moreProposals(hidden)) : null,
    (r.canApply && n > 1) || (inline && cut && canFull())
      ? h(
          'div',
          { class: 'actions' },
          r.canApply && n > 1
            ? button(words.applyAll, () => void decideAll('apply'), { primary: true })
            : null,
          r.canApply && n > 1
            ? button(words.rejectAll, () => void decideAll('reject'), { quiet: true })
            : null,
          inline && cut && canFull() ? button(words.seeAll, () => void expand()) : null,
        )
      : null,
    backToOverview(),
  )
}

/** In full screen, a view opened from the overview goes back to it. */
function backToOverview() {
  if (!cameFromOverview) return null
  return h(
    'div',
    { class: 'actions' },
    button('←', () => void show('overview'), { quiet: true, small: true }),
  )
}
let cameFromOverview = false

/**
 * The proposals this view has shown, by id, with each change's latest state: one the writer
 * settles (here or in Shiro) stays in its place, marked, instead of leaving the list.
 */
const known = new Map<string, ProposalRow>()
/** Decisions this view made, so a refresh does not report them as made in Shiro. */
const mine = new Set<string>()
/** Bumped by each decision here, so a refresh that started before it is not drawn over it. */
let generation = 0

/**
 * Takes in what the server says waits: new proposals join, known ones take their changes' state,
 * and one gone from the list takes what became of it (`settled`). Returns what the writer decided
 * elsewhere (in Shiro) since the view last looked.
 */
function merge(r: ReviewData): { how: string; p: ProposalRow; op?: number }[] {
  const elsewhere: { how: string; p: ProposalRow; op?: number }[] = []
  const note = (p: ProposalRow, before: ChangeRow[], after: ChangeRow[]) => {
    const moved = after.filter(
      (c, i) =>
        before[i]?.state === 'waiting' && c.state !== 'waiting' && !mine.has(`${p.id}:${c.op}`),
    )
    if (!moved.length) return
    // The whole proposal, one way: one line; else a line a change.
    const states = new Set(moved.map((c) => c.state))
    if (moved.length === before.filter((c) => c.state === 'waiting').length && states.size === 1)
      elsewhere.push({ how: moved[0]!.state, p })
    else for (const c of moved) elsewhere.push({ how: c.state, p, op: c.op })
  }
  const live = new Set(r.proposals.map((p) => p.id))
  for (const p of r.proposals) {
    const before = known.get(p.id)
    if (before) note(p, before.changes, p.changes)
    known.set(p.id, p)
  }
  for (const [id, p] of known) {
    if (live.has(id) || !p.changes.some((c) => c.state === 'waiting')) continue
    const s = r.settled.find((x) => x.id === id)
    const changes = p.changes.map((c) =>
      c.state === 'waiting' ? { ...c, state: s?.ops[c.op] ?? 'gone' } : c,
    )
    note(p, p.changes, changes)
    known.set(id, { ...p, changes })
  }
  return elsewhere
}

/** Tells Claude, for its next turn, what the writer did in this view and in Shiro. */
function tellClaude() {
  void app
    .updateModelContext({ content: [{ type: 'text', text: words.context(decisions) }] })
    .catch(() => undefined)
}

/** What the writer did in Shiro, for Claude and on the view's status line. */
function heard(elsewhere: { how: string; p: ProposalRow; op?: number }[]) {
  const told = elsewhere.filter((e) => e.how === 'applied' || e.how === 'rejected')
  if (!told.length) return
  for (const e of told) decisions.push(words.ctxInShiro(e.how, e.p.title, e.p.id, e.op))
  tellClaude()
  const applied = told.filter((e) => e.how === 'applied').length
  status = { text: words.didInShiro(applied, told.length - applied) }
}

async function decide(how: 'apply' | 'reject', p: ProposalRow, op?: number, many = false) {
  busy = true
  generation++
  if (!many) tally = { applied: 0, stale: 0 }
  status = null
  render()
  try {
    const r = (await app.callServerTool({
      name: how === 'apply' ? 'review_apply' : 'review_reject',
      arguments: op === undefined ? { id: p.id, ticket } : { id: p.id, op, ticket },
    })) as Result
    keepTicket(r)
    if (r.isError) throw new Error(r.content?.map((c) => c.text ?? '').join(' ') || 'error')
    const sc = r.structuredContent as unknown as ReviewData & {
      applied?: { applied: number; stale: number; locked?: string[] }
    }
    const was = known.get(p.id)
    for (const c of was?.changes ?? [])
      if (c.state === 'waiting' && (op === undefined || c.op === op)) mine.add(`${p.id}:${c.op}`)
    data = sc
    merge(sc)
    tally.applied += sc.applied?.applied ?? 0
    tally.stale += sc.applied?.stale ?? 0
    const locked = sc.applied?.locked ?? []
    status = locked.length
      ? { text: words.locked(locked), bad: true }
      : { text: how === 'apply' ? words.didApply(tally.applied, tally.stale) : words.didReject }
    if (!locked.length) {
      decisions.push(
        how === 'apply'
          ? op === undefined
            ? words.ctxApplied(p.title, p.id)
            : words.ctxAppliedOne(p.title, p.id, op)
          : op === undefined
            ? words.ctxRejected(p.title, p.id)
            : words.ctxRejectedOne(p.title, p.id, op),
      )
      tellClaude()
    }
    channel?.postMessage({ decided: [...mine] })
  } catch (e) {
    status = { text: words.failed(e instanceof Error ? e.message : String(e)), bad: true }
  }
  busy = false
  render()
  schedule()
}

async function decideAll(how: 'apply' | 'reject') {
  tally = { applied: 0, stale: 0 }
  for (const p of [...known.values()])
    if (p.changes.some((c) => c.state === 'waiting')) await decide(how, p, undefined, true)
}

// The review follows what the writer does in Shiro: it reads again every few seconds while it is
// on screen and changes wait, and whenever it comes back into view.
const POLL_MS = 4000
const POLL_IDLE_MS = 15_000
/** After this long without a change, it stops reading on its own; coming back into view restarts. */
const POLL_FOR_MS = 20 * 60_000
let timer: ReturnType<typeof setTimeout> | undefined
let lastSeen = Date.now()

function schedule() {
  clearTimeout(timer)
  if (data?.view !== 'review' || document.hidden || Date.now() - lastSeen > POLL_FOR_MS) return
  timer = setTimeout(() => void refresh(), waitingIn([...known.values()]) ? POLL_MS : POLL_IDLE_MS)
}

async function refresh() {
  if (data?.view !== 'review' || busy) return schedule()
  const gen = generation
  try {
    const r = (await app.callServerTool({ name: 'review', arguments: {} })) as Result
    if (gen !== generation || busy || data?.view !== 'review') return schedule()
    keepTicket(r)
    const sc = r.structuredContent as unknown as ReviewData | undefined
    if (!r.isError && sc?.view === 'review') {
      const before = JSON.stringify([...known.values()])
      data = sc
      heard(merge(sc))
      if (JSON.stringify([...known.values()]) !== before) {
        lastSeen = Date.now()
        render()
      }
    }
  } catch {
    // The next look tries again.
  }
  schedule()
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) return clearTimeout(timer)
  lastSeen = Date.now()
  void refresh()
})
window.addEventListener('focus', () => {
  lastSeen = Date.now()
  void refresh()
})

// ---------------------------------------------------------------- drawing

function skeleton() {
  return h(
    'section',
    { class: 'card', 'aria-busy': 'true' },
    h('div', { class: 'sk sk-title' }),
    h('div', { class: 'sk sk-line' }),
    h('div', { class: 'sk sk-bar' }),
    h('div', { class: 'sk sk-line short' }),
  )
}

function render() {
  const view = !data
    ? skeleton()
    : data.view === 'overview'
      ? overview(data)
      : data.view === 'reading'
        ? reading(data)
        : review(data)
  const live = status
    ? h('p', { class: `status${status.bad ? ' bad' : ''}`, role: 'status' }, status.text)
    : null
  root.replaceChildren(view, ...(live ? [live] : []))
  root.classList.toggle('full', full())
  // A reading that opens on a scene: there once it shows full screen.
  if (focusPending && full() && data?.view === 'reading') {
    document.getElementById(`scene-${focusPending}`)?.scrollIntoView({ block: 'start' })
    focusPending = null
  }
}
/** The scene a reading opens on, scrolled to once the reader shows full screen. */
let focusPending: string | null = null

/** What the view last drew, to draw it again when another copy changed the book. */
let shownArgs: Record<string, unknown> = {}

/** Draws another view from the server: the review or a chapter from the overview, and back. */
async function show(view: View, args: Record<string, unknown> = {}) {
  busy = true
  render()
  try {
    const r = (await app.callServerTool({ name: view, arguments: args })) as Result
    keepTicket(r)
    if (!r.isError && r.structuredContent) {
      if (view === 'review' && data?.view === 'overview') cameFromOverview = true
      if (view === 'overview') cameFromOverview = false
      data = r.structuredContent as unknown as Data
      shownArgs = args
      if (data.view === 'reading') focusPending = data.focus
      if (data.view === 'review') heard(merge(data))
    } else if (r.isError)
      status = {
        text: words.failed(r.content?.map((c) => c.text ?? '').join(' ') || 'error'),
        bad: true,
      }
  } catch (e) {
    status = { text: words.failed(e instanceof Error ? e.message : String(e)), bad: true }
  }
  busy = false
  render()
  schedule()
}

function take(r: Result) {
  keepTicket(r)
  const sc = r.structuredContent as Partial<Data> | undefined
  if (sc && (sc.view === 'overview' || sc.view === 'review' || sc.view === 'reading')) {
    data = sc as Data
    shownArgs = sc.view === 'reading' ? { chapter: (sc as ReadingData).chapter.id } : {}
    if (sc.view === 'reading') focusPending = (sc as ReadingData).focus
    if (sc.view === 'review') merge(sc as ReviewData)
  }
  render()
  schedule()
}

function applyHost(c: Partial<McpUiHostContext>) {
  ctx = { ...ctx, ...c }
  if (c.theme) sdk.applyDocumentTheme(c.theme)
  if (c.styles?.variables) sdk.applyHostStyleVariables(c.styles.variables)
  if (c.styles?.css?.fonts) sdk.applyHostFonts(c.styles.css.fonts)
  if (c.locale) ({ t: words, locale } = wordsFor(c.locale))
  const inset = ctx.safeAreaInsets
  if (inset)
    Object.assign(document.documentElement.style, {
      '--inset-top': `${inset.top}px`,
      '--inset-right': `${inset.right}px`,
      '--inset-bottom': `${inset.bottom}px`,
      '--inset-left': `${inset.left}px`,
    })
}

// Another copy of the view in this conversation applied or rejected: this one reads again, and
// knows those decisions were made here, not in Shiro.
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('shiro-view')
if (channel)
  channel.onmessage = (e: MessageEvent<{ decided?: string[] }>) => {
    for (const k of e.data?.decided ?? []) mine.add(k)
    if (data && !busy) void show(data.view, shownArgs)
  }

app.ontoolresult = (r) => take(r as Result)
app.onhostcontextchanged = (c) => {
  applyHost(c)
  render()
}
render()
await app.connect()
applyHost(app.getHostContext() ?? {})
render()
