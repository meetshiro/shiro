import { parseWikiLinks } from '@shiro/core'
import { Extension } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { touchedBlocks } from './touched'

/**
 * Mentions of World entries and citations of Research sources, shown in the text without changing
 * it. Mentions get a quiet underline and open their entry with Cmd-click (Ctrl-click elsewhere).
 * Citations keep their Pandoc text (`[@ekirch2005, p. 301]`) and show the rendered form after it.
 * Wikilinks (`[[The Harbour]]`, `[[Mara Vey|she]]`) keep their text too: the brackets fade, the
 * words read as a link, and Cmd-click opens the scene, note or entry; a link to nothing yet is
 * drawn as one.
 */
export interface MentionHit {
  id: string
  from: number
  to: number
}

export interface CitationView {
  from: number
  to: number
  /** "(Ekirch 2005, 301)" for author-date styles, or the note number. */
  label: string
  /** The full reference, for the tooltip. */
  title: string
  note: boolean
  missing: boolean
}

export interface ReferencesOptions {
  /** Mentions in a text block's plain text, offsets relative to the text. */
  mentions: ((text: string) => MentionHit[]) | null
  /** A short description of an entry for the tooltip, e.g. "Mara Vey. Character." */
  describe: (id: string) => string
  /** Citations in the whole document, in reading order; offsets are document positions. */
  citations: ((blocks: { pos: number; text: string }[]) => CitationView[]) | null
  /** What a wikilink's target is: its id and a description for the tooltip, or null. */
  link: ((target: string) => { id: string; title: string } | null) | null
  /** The tooltip of a link to nothing yet. */
  missingLink?: (target: string) => string
  /** Opens an entry, scene or note by id. */
  onOpen: (id: string) => void
  /**
   * A Cmd or Ctrl click (a tap) on a link to nothing yet: what the link names, as written. Without
   * it, such a link does nothing.
   */
  onMissing?: (target: string) => void
  /** A plain click (a tap on a touch screen) opens the entry too. */
  tapOpens?: () => boolean
}

export const referencesKey = new PluginKey<DecorationSet>('shiroReferences')

/** What a citation's two decorations carry: its words as drawn, and its label's mark. */
const cited = (spec: unknown) => (spec ?? {}) as { cite?: string; citeLabel?: boolean }
const isCite = (spec: unknown) => cited(spec).cite !== undefined || !!cited(spec).citeLabel

function blocks(state: EditorState) {
  const out: { pos: number; text: string }[] = []
  state.doc.descendants((node, pos) => {
    if (!node.isTextblock) return true
    // Inline nodes count as one character, so text offsets map to positions.
    out.push({ pos: pos + 1, text: node.textBetween(0, node.content.size, undefined, '￼') })
    return false
  })
  return out
}

export const References = Extension.create<ReferencesOptions>({
  name: 'shiroReferences',
  addOptions() {
    return {
      mentions: null,
      describe: () => '',
      citations: null,
      link: null,
      missingLink: undefined,
      onOpen: () => {},
      tapOpens: undefined,
    }
  },
  addProseMirrorPlugins() {
    const opts = this.options
    const linkDecos = (
      b: { pos: number; text: string },
      links: ReturnType<typeof parseWikiLinks>,
    ) => {
      const out: Decoration[] = []
      for (const l of links) {
        const hit = opts.link!(l.target)
        const from = b.pos + l.from
        const to = b.pos + l.to
        const title = hit ? hit.title : (opts.missingLink?.(l.target) ?? '')
        out.push(
          Decoration.inline(
            from,
            to,
            {
              class: hit ? 'wikilink' : 'wikilink missing',
              ...(hit ? { 'data-link': hit.id } : { 'data-target': l.target }),
              title,
              'aria-description': title,
            },
            { link: hit?.id ?? null },
          ),
        )
        // The brackets, and the target when other words are shown, fade.
        const words = l.alias !== null ? b.text.indexOf('|', l.from) : -1
        const head = words >= 0 ? b.pos + words + 1 : from + 2
        out.push(Decoration.inline(from, head, { class: 'wikilink-syntax' }))
        out.push(Decoration.inline(to - 2, to, { class: 'wikilink-syntax' }))
      }
      return out
    }
    /** An entry's tooltip, worked out once per pass: a name comes up thousands of times in a book. */
    const describer = () => {
      const known = new Map<string, string>()
      return (id: string) => {
        let d = known.get(id)
        if (d === undefined) known.set(id, (d = opts.describe(id)))
        return d
      }
    }
    const blockDecos = (b: { pos: number; text: string }, describe = describer()) => {
      const links = opts.link ? parseWikiLinks(b.text) : []
      const out = links.length ? linkDecos(b, links) : []
      for (const m of opts.mentions?.(b.text) ?? []) {
        // A name inside a link is the link's.
        if (links.some((l) => m.from < l.to && m.to > l.from)) continue
        const title = describe(m.id)
        out.push(
          Decoration.inline(
            b.pos + m.from,
            b.pos + m.to,
            {
              class: 'mention',
              'data-entry': m.id,
              title,
              'aria-description': title,
            },
            { entry: m.id },
          ),
        )
      }
      return out
    }
    /** Every citation of the document: its words underlined, its rendered form after them. */
    const citeDecos = (state: EditorState, bs = blocks(state)) => {
      const decos: Decoration[] = []
      for (const c of opts.citations?.(bs) ?? []) {
        decos.push(
          Decoration.inline(
            c.from,
            c.to,
            { class: c.missing ? 'citation missing' : 'citation', title: c.title },
            // The words as they stood: a change inside them is a citation to render again.
            { cite: state.doc.textBetween(c.from, c.to, undefined, '￼') },
          ),
        )
        decos.push(
          Decoration.widget(
            c.to,
            () => {
              const el = document.createElement(c.note ? 'sup' : 'span')
              el.className = c.note ? 'citation-note' : 'citation-label'
              el.textContent = c.label
              el.title = c.title
              el.setAttribute('aria-hidden', 'true')
              el.contentEditable = 'false'
              return el
            },
            { side: 1, key: `cite-${c.from}-${c.label}`, citeLabel: true },
          ),
        )
      }
      return decos
    }
    /**
     * Whether a changed paragraph's citations are no longer the ones drawn: one added, removed or
     * reworded, or its label left behind. Words typed around a citation leave it as it is, and
     * so does all typing in a book that cites nothing.
     */
    const citesChanged = (
      set: DecorationSet,
      doc: PMNode,
      b: { pos: number; end: number; text: string },
    ) => {
      const drawn = set.find(b.pos, b.end - 1, isCite)
      // A citation is written `[@key]`: a paragraph with none, drawn or typed, is not asked about.
      if (!drawn.length && !b.text.includes('@')) return false
      const now = opts.citations!([{ pos: b.pos, text: b.text }])
      if (!now.length && !drawn.length) return false
      const words = drawn.filter((d) => cited(d.spec).cite !== undefined)
      const labels = new Set(drawn.filter((d) => cited(d.spec).citeLabel).map((d) => d.from))
      if (words.length !== now.length || labels.size !== now.length) return true
      return now.some((c, i) => {
        const d = words[i]!
        return (
          d.from !== c.from ||
          d.to !== c.to ||
          !labels.has(c.to) ||
          cited(d.spec).cite !== doc.textBetween(c.from, c.to, undefined, '￼')
        )
      })
    }
    const build = (state: EditorState) => {
      const decos: Decoration[] = []
      const bs = blocks(state)
      const describe = describer()
      if (opts.mentions || opts.link) for (const b of bs) decos.push(...blockDecos(b, describe))
      if (opts.citations) decos.push(...citeDecos(state, bs))
      return DecorationSet.create(state.doc, decos)
    }
    return [
      new Plugin<DecorationSet>({
        key: referencesKey,
        state: {
          init: (_, state) => build(state),
          apply: (tr, old, _prev, state) => {
            if (tr.getMeta(referencesKey)) return build(state)
            if (!tr.docChanged) return old
            // Only the paragraphs a change touched are looked at again; the rest follows the text.
            let gone = false
            let set = old.map(tr.mapping, tr.doc, {
              onRemove: (spec) => {
                if (isCite(spec)) gone = true
              },
            })
            const touched = touchedBlocks(tr).map(({ node, pos }) => ({
              pos: pos + 1,
              end: pos + node.nodeSize,
              text: node.textBetween(0, node.content.size, undefined, '￼'),
            }))
            const describe = describer()
            for (const b of touched)
              set = set
                .remove(set.find(b.pos - 1, b.end, (spec) => !isCite(spec)))
                .add(state.doc, blockDecos(b, describe))
            // Citations number and shorten each other, so one that changes renders them all again.
            if (opts.citations && (gone || touched.some((b) => citesChanged(set, state.doc, b))))
              set = set
                .remove(set.find(undefined, undefined, isCite))
                .add(state.doc, citeDecos(state))
            return set
          },
        },
        props: {
          decorations: (state) => referencesKey.getState(state),
          handleClick(view: EditorView, _pos: number, event: MouseEvent) {
            // Cmd or Ctrl and a click; on a touch screen, a tap.
            if (!(event.metaKey || event.ctrlKey || opts.tapOpens?.())) return false
            const el = (event.target as HTMLElement | null)?.closest?.('.mention, .wikilink')
            const id = el?.getAttribute('data-entry') ?? el?.getAttribute('data-link')
            const missing = el?.getAttribute('data-target')
            if (!id && missing && opts.onMissing) {
              opts.onMissing(missing)
              return true
            }
            if (!id) return false
            opts.onOpen(id)
            return true
          },
        },
      }),
    ]
  },
})

/** Recomputes mentions, links and citations, after the World, the binder or the sources change. */
export function refreshReferences(view: EditorView) {
  view.dispatch(view.state.tr.setMeta(referencesKey, true))
}

/** The World entry mentioned at a position, if a mention is there. */
export function mentionAt(state: EditorState, pos: number): string | null {
  const d = referencesKey
    .getState(state)
    ?.find(pos, pos, (spec) => typeof (spec as { entry?: string }).entry === 'string')
    .find((x) => x.from <= pos && x.to >= pos)
  return (d?.spec as { entry?: string } | undefined)?.entry ?? null
}

/** The scene, note or entry a wikilink at a position points to, if there is one. */
export function linkAt(state: EditorState, pos: number): string | null {
  const d = referencesKey
    .getState(state)
    ?.find(pos, pos, (spec) => typeof (spec as { link?: string }).link === 'string')
    .find((x) => x.from <= pos && x.to >= pos)
  return (d?.spec as { link?: string } | undefined)?.link ?? null
}
