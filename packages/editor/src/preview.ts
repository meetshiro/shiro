// Markdown shown read-only, as on a canvas card: HTML in the text is shown as text, never run, and
// links open in a new window. Wikilinks show as their text (or, given a way to find what they
// point to, as links into the book), CriticMarkup as the text it proposes.
import MarkdownIt from 'markdown-it'

/** Built on first use, so opening the app does not pay for it. */
type Renderer = InstanceType<typeof MarkdownIt>
let md: Renderer | null = null

export interface PreviewOptions {
  /** What a `[[link]]` points to: an id, or null when nothing has that name. */
  link?: (target: string) => string | null
}

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function renderer(): Renderer {
  if (md) return md
  md = new MarkdownIt('default', { html: false, linkify: true, breaks: true, typographer: false })
  const open = md.renderer.rules.link_open
  md.renderer.rules.link_open = (tokens, i, options, env, self) => {
    tokens[i]!.attrSet('target', '_blank')
    tokens[i]!.attrSet('rel', 'noopener noreferrer')
    return open ? open(tokens, i, options, env, self) : self.renderToken(tokens, i, options)
  }
  // "1998. She keeps the watch" is a sentence, not a list starting at 1998: a number of three digits
  // or more does not start a numbered list (its marker would also be too wide for the list's margin
  // and be cut off). A list that started lower still counts on past 99.
  type BlockRule = Parameters<Renderer['block']['ruler']['at']>[1]
  const rules = (
    md.block.ruler as unknown as { __rules__: { name: string; fn: BlockRule; alt: string[] }[] }
  ).__rules__
  const list = rules.find((r) => r.name === 'list')
  if (list) {
    const fn = list.fn
    md.block.ruler.at(
      'list',
      (state, start, end, silent) => {
        const pos = state.bMarks[start]! + state.tShift[start]!
        if (/^\d{3,}[.)]/.test(state.src.slice(pos, pos + 12))) return false
        return fn(state, start, end, silent)
      },
      { alt: list.alt },
    )
  }
  // [[Target]], [[Target|shown]], [[Target#Heading]] and ![[embeds]], read before Markdown links.
  md.inline.ruler.before('link', 'wikilink', (state, silent) => {
    const src = state.src.slice(state.pos)
    const m = /^!?\[\[([^\]\n|]+)(?:\|([^\]\n]+))?\]\]/.exec(src)
    if (!m) return false
    if (!silent) {
      const t = state.push('wikilink', '', 0)
      t.meta = { target: m[1]!.trim(), shown: m[2]?.trim() }
    }
    state.pos += m[0].length
    return true
  })
  md.renderer.rules.wikilink = (tokens, i, _options, env) => {
    const { target, shown } = tokens[i]!.meta as { target: string; shown?: string }
    const text = escape(shown ?? target.replace(/#\^?/, ' › '))
    const link = (env as PreviewOptions | undefined)?.link
    if (!link) return text
    const id = link(target)
    return id
      ? `<a class="wikilink" href="#" data-link="${escape(id)}">${text}</a>`
      : `<span class="wikilink missing">${text}</span>`
  }
  return md
}

/** Safe HTML for a Markdown text. */
export function previewHtml(text: string, opts: PreviewOptions = {}): string {
  const plain = text
    // CriticMarkup: what the change proposes.
    .replace(/\{\+\+([\s\S]*?)\+\+\}/g, '$1')
    .replace(/\{--[\s\S]*?--\}/g, '')
    .replace(/\{~~[\s\S]*?~>([\s\S]*?)~~\}/g, '$1')
    .replace(/\{>>[\s\S]*?<<\}/g, '')
    .replace(/\{==([\s\S]*?)==\}/g, '$1')
    // %%Private notes%% are not shown.
    .replace(/%%[\s\S]*?%%/g, '')
  return renderer().render(plain, { ...opts })
}
