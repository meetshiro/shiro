import { Node } from '@tiptap/core'
import { Fragment, Slice, type Node as PMNodeType } from '@tiptap/pm/model'
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { contentMarkdown, markdownToDoc, type PMNode } from './markdown'
import { docToScript, isScript, scriptNodes } from './script'
import { titleFade } from './title-fade'

/**
 * Several scenes in one editor (Write's continuous view): each scene is a section of the
 * document, headed by its title as one scene alone shows it (it renames the scene). Sections never
 * merge, split or move, so every edit belongs to exactly one scene and saves back to that scene's
 * file.
 */
export interface SceneSource {
  id: string
  title: string
  /**
   * The title is a name Shiro gave (docs/specs/2026-11-22-scene-names.md): its header shows it
   * faint, as the field's placeholder, so typing there names the scene.
   */
  auto?: boolean
  markdown: string
  /** The scene's format when it isn't prose: a screenplay or stage play is Fountain. */
  format?: string
  /** The part and chapter headings the scene opens, in reading order (the whole book). */
  breaks?: SectionBreak[]
  /**
   * A page before or after the story (core pages.ts), by kind: it opens a page of its own, its
   * title centred; a dedication or epigraph is set as the book prints it.
   */
  page?: string
  /**
   * An alternative of the scene shown in its place, not the one in the book (docs/alternatives):
   * its name and the name of the one in the book, for the line above its title.
   */
  alternative?: { name: string; book: string } | null
}

/**
 * A heading a scene opens in the whole book: the part or chapter it is the first scene of. A part
 * is a page of its own; a chapter opens lower on the page, as a printed book starts one.
 */
export interface SectionBreak {
  kind: 'part' | 'chapter'
  /** The part's or chapter's folder. */
  id: string
  title: string
  /** Its number, as Shiro would name it ("Chapter 28"), when the title doesn't already say it. */
  label?: string
}

export interface SceneSectionOptions {
  /** The title was changed in the header: rename the scene. */
  onRename: (id: string, title: string) => void
  /** What the title field is, for a screen reader. */
  titleLabel: string
  untitled: string
  /** An edit that would cross from one scene into the next was refused. */
  onBlocked: () => void
  /**
   * Scenes shown but not to be changed here (locked, or the writer's role reads only): the rest
   * of the view stays editable around them.
   */
  readOnly: (id: string) => boolean
  /** An edit in a read-only scene was refused. */
  onReadOnly: (id: string) => void
  /** The name of a scene's own format, shown under its title ("Screenplay"); '' for none. */
  formatLabel: (format: string) => string
  /** A part's or chapter's heading was changed in the text: rename its folder. */
  onRenameBreak: (id: string, title: string) => void
  /** Whether the writer may rename that part or chapter here. */
  mayRenameBreak: (id: string) => boolean
  /** What a part's or chapter's title field is, for a screen reader. */
  breakLabel: (kind: 'part' | 'chapter') => string
  /** The line above a scene showing an alternative ("Third POV is not in the book."). */
  alternativeLine: (name: string, book: string) => string
  /** Its way back to the one in the book ("Back to Original"). */
  alternativeBack: (book: string) => string
  /** The writer went back to the one in the book. */
  onAlternativeBack: (id: string) => void
}

export const scenesKey = new PluginKey('shiroScenes')

/**
 * A click in the blank of a scene's section can leave the browser's caret beside its text, where
 * the section keeps nothing: the words typed there would show and never reach the document. The
 * caret goes back in the text: where the editor has it, or at the start of the scene clicked.
 */
export function caretIntoText(view: EditorView) {
  const sel = view.dom.ownerDocument.getSelection()
  const at = sel?.anchorNode
  if (!sel?.isCollapsed || !at || !view.editable || !view.dom.contains(at) || !view.hasFocus())
    return
  const section = (at instanceof Element ? at : at.parentElement)?.closest<HTMLElement>(
    '.scene-section',
  )
  const text = section?.querySelector(':scope > .scene-text')
  if (!section || !text || text.contains(at)) return
  // A scene just come near the screen may not be laid out yet (content-visibility: auto), and the
  // browser would type in the next one that is.
  section.style.contentVisibility = 'visible'
  const { state } = view
  const from = view.posAtDOM(text, 0)
  const $from = state.doc.resolve(from)
  const { head, empty } = state.selection
  if (!empty || head < from || head > $from.end())
    view.dispatch(state.tr.setSelection(TextSelection.near($from)))
  const to = view.domAtPos(view.state.selection.head)
  if (text.contains(to.node)) sel.collapse(to.node, to.offset)
}

/** The document of a continuous view: only scene sections at the top. */
export const ScenesDocument = Node.create({
  name: 'doc',
  topNode: true,
  content: 'sceneSection+',
})

/** A sectioned document from scenes, in order. */
export function scenesToDoc(scenes: SceneSource[]): PMNode {
  return {
    type: 'doc',
    content: scenes.map((s) => ({
      type: 'sceneSection',
      attrs: {
        id: s.id,
        title: s.title,
        auto: !!s.auto,
        format: s.format ?? '',
        breaks: s.breaks ?? [],
        page: s.page ?? '',
        alternative: s.alternative ?? null,
      },
      content: isScript(s.format)
        ? scriptNodes(s.markdown)
        : (markdownToDoc(s.markdown).content ?? [{ type: 'paragraph' }]),
    })),
  }
}

/** One section's text as the scene's Markdown. */
export function sectionMarkdown(section: PMNodeType): string {
  if (isScript(section.attrs.format))
    return docToScript({ type: 'doc', content: (section.toJSON() as PMNode).content ?? [] })
  return contentMarkdown(section)
}

/** The scene holding the caret, in a continuous view. */
export function sceneAt(state: EditorState): string | null {
  const { $head } = state.selection
  const section = $head.depth >= 1 ? $head.node(1) : null
  return section?.type.name === 'sceneSection' ? String(section.attrs.id) : null
}

/** Where a scene's text starts and ends in a continuous view. */
export function sceneRange(state: EditorState, id: string): { from: number; to: number } | null {
  let out: { from: number; to: number } | null = null
  state.doc.forEach((node, pos) => {
    if (!out && node.type.name === 'sceneSection' && node.attrs.id === id)
      out = { from: pos + 1, to: pos + node.nodeSize - 1 }
  })
  return out
}

const sameBreaks = (a: unknown, b: unknown) => JSON.stringify(a ?? []) === JSON.stringify(b ?? [])

/**
 * Puts each scene's part and chapter headings as they are now (a chapter renamed, renumbered or
 * moved), without an edit to undo or a save: the text is not touched.
 */
export function setSectionBreaks(
  view: { state: EditorState; dispatch: (tr: EditorState['tr']) => void },
  breaksOf: (id: string) => SectionBreak[],
): void {
  const { state } = view
  const tr = state.tr
  state.doc.forEach((node, pos) => {
    if (node.type.name !== 'sceneSection') return
    const next = breaksOf(String(node.attrs.id))
    if (!sameBreaks(node.attrs.breaks, next)) tr.setNodeAttribute(pos, 'breaks', next)
  })
  if (!tr.docChanged) return
  view.dispatch(tr.setMeta(scenesKey, true).setMeta('addToHistory', false))
}

/** True when the selection runs from one scene into another. */
export function crossesScenes(state: EditorState): boolean {
  const { $from, $to } = state.selection
  if (state.doc.firstChild?.type.name !== 'sceneSection') return false
  return $from.depth < 1 || $to.depth < 1 || $from.index(0) !== $to.index(0)
}

const sectionIds = (doc: PMNodeType) => {
  const ids: string[] = []
  doc.forEach((n) => ids.push(String(n.attrs.id ?? '')))
  return ids.join('\n')
}

/** Pasted sections give up their wrapper: their paragraphs land in the scene being written. */
function unwrapSections(slice: Slice): Slice {
  let found = false
  const blocks: PMNodeType[] = []
  slice.content.forEach((n) => {
    if (n.type.name === 'sceneSection') {
      found = true
      n.content.forEach((b) => blocks.push(b))
    } else blocks.push(n)
  })
  if (!found) return slice
  return new Slice(
    Fragment.fromArray(blocks),
    Math.max(0, slice.openStart - 1),
    Math.max(0, slice.openEnd - 1),
  )
}

/**
 * A part's or chapter's heading in the whole book: its number when the title doesn't say it, and
 * its title, which renames it as on its own page. Enter or Down goes on to the scene's title.
 */
function breakHead(b: SectionBreak, opts: SceneSectionOptions, next: () => void): HTMLElement {
  const el = document.createElement('header')
  el.className = `book-break ${b.kind}-break`
  el.dataset.break = b.id
  el.dataset.kind = b.kind
  if (b.label) {
    const label = document.createElement('p')
    label.className = 'break-label'
    label.textContent = b.label
    el.append(label)
  }
  const input = document.createElement('input')
  input.className = 'break-title'
  input.type = 'text'
  input.spellcheck = true
  input.value = b.title
  input.readOnly = !opts.mayRenameBreak(b.id)
  input.setAttribute('aria-label', opts.breakLabel(b.kind))
  input.dataset.testid = `${b.kind}-heading`
  let shown = b.title
  const commit = () => {
    const title = input.value.trim()
    if (!title) input.value = shown
    else if (title !== shown) {
      shown = title
      opts.onRenameBreak(b.id, title)
    }
  }
  input.addEventListener('blur', commit)
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      input.value = shown
      input.blur()
    }
    if (e.key !== 'Enter' && e.key !== 'ArrowDown') return
    e.preventDefault()
    commit()
    next()
  })
  el.append(input)
  return el
}

export const SceneSection = Node.create<SceneSectionOptions>({
  name: 'sceneSection',
  content: 'block+',
  isolating: true,
  defining: true,
  selectable: false,

  addOptions() {
    return {
      onRename: () => {},
      titleLabel: 'Title',
      untitled: 'Untitled',
      onBlocked: () => {},
      readOnly: () => false,
      onReadOnly: () => {},
      formatLabel: () => '',
      onRenameBreak: () => {},
      mayRenameBreak: () => false,
      breakLabel: (kind) => (kind === 'part' ? 'Part title' : 'Chapter title'),
      alternativeLine: (name) => `${name} is not in the book.`,
      alternativeBack: (book) => `Back to ${book}`,
      onAlternativeBack: () => {},
    }
  },

  addAttributes() {
    return {
      id: { default: '' },
      title: { default: '' },
      /** Its title is a name Shiro gave (`SceneSource.auto`). */
      auto: { default: false },
      /** The scene's own format when it is a script (`screenplay`, `stage-play`), else ''. */
      format: { default: '' },
      /** The part and chapter headings the scene opens (`SectionBreak`), in reading order. */
      breaks: { default: [] },
      /** A page before or after the story, by kind (`SceneSource.page`), else ''. */
      page: { default: '' },
      /** An alternative shown in the scene's place (`SceneSource.alternative`), else null. */
      alternative: { default: null },
    }
  },

  parseHTML() {
    return [{ tag: 'section[data-scene]' }]
  },

  renderHTML({ node }) {
    return ['section', { class: 'scene-section', 'data-scene': node.attrs.id }, 0]
  },

  addNodeView() {
    const opts = this.options
    return ({ node, getPos, editor }) => {
      const id = String(node.attrs.id)
      const dom = document.createElement('section')
      dom.className = 'scene-section'
      dom.dataset.scene = id
      const page = String(node.attrs.page ?? '')
      if (page) {
        dom.classList.add('matter-page')
        dom.dataset.page = page
      }
      // The scene's header, as one scene alone has it: its title, which renames it.
      const head = document.createElement('div')
      head.className = 'scene-head'
      head.contentEditable = 'false'
      const input = document.createElement('input')
      input.className = 'scene-heading'
      input.type = 'text'
      input.spellcheck = true
      input.dataset.scene = id
      const auto = !!node.attrs.auto
      input.value = auto ? '' : String(node.attrs.title ?? '')
      input.placeholder = auto ? String(node.attrs.title ?? '') : opts.untitled
      input.setAttribute('aria-label', opts.titleLabel)
      let shown = input.value
      // A locked scene, or one the writer's role only reads, keeps its title.
      const lockTitle = () => (input.readOnly = opts.readOnly(id))
      lockTitle()
      input.addEventListener('focus', lockTitle)
      const commit = () => {
        const next = input.value.trim()
        if (!next) input.value = shown
        else if (next !== shown) {
          shown = next
          opts.onRename(id, next)
        }
      }
      input.addEventListener('blur', commit)
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          input.value = shown
          input.blur()
        }
        if (e.key !== 'Enter' && e.key !== 'ArrowDown') return
        e.preventDefault()
        commit()
        // Down into the scene's text, at its start.
        const at = typeof getPos === 'function' ? getPos() : undefined
        if (typeof at !== 'number') return
        editor.commands.focus(at + 2)
        // The command moves the keys a frame later: a letter typed sooner went into the title.
        editor.view.focus()
      })
      head.append(input)
      const fade = titleFade(input)
      const format = String(node.attrs.format ?? '')
      const label = format ? opts.formatLabel(format) : ''
      if (label) {
        const tag = document.createElement('span')
        tag.className = 'scene-format'
        tag.textContent = label
        head.append(tag)
      }
      // The part and chapter the scene opens: a part's page, a chapter's opening, above its title.
      const breaks = document.createElement('div')
      breaks.className = 'book-breaks'
      breaks.contentEditable = 'false'
      for (const b of (node.attrs.breaks ?? []) as SectionBreak[])
        breaks.append(breakHead(b, opts, () => input.focus()))
      // An alternative in the scene's place: the section takes its tint, a line says so.
      const alt = node.attrs.alternative as SceneSource['alternative']
      let altLine: HTMLElement | null = null
      if (alt) {
        dom.classList.add('alt-take')
        dom.dataset.alternative = alt.name
        altLine = document.createElement('div')
        altLine.className = 'alt-line'
        altLine.contentEditable = 'false'
        altLine.setAttribute('role', 'note')
        const text = document.createElement('span')
        text.textContent = opts.alternativeLine(alt.name, alt.book)
        const back = document.createElement('button')
        back.type = 'button'
        back.textContent = opts.alternativeBack(alt.book)
        back.addEventListener('click', () => opts.onAlternativeBack(id))
        altLine.append(text, back)
      }
      const contentDOM = document.createElement('div')
      contentDOM.className = 'scene-text'
      if (breaks.childElementCount) dom.append(breaks)
      if (altLine) dom.append(altLine)
      dom.append(head, contentDOM)
      return {
        dom,
        contentDOM,
        ignoreMutation: (m) => !contentDOM.contains(m.target),
        stopEvent: (e) =>
          head.contains(e.target as globalThis.Node) ||
          breaks.contains(e.target as globalThis.Node) ||
          !!altLine?.contains(e.target as globalThis.Node),
        destroy: fade.stop,
        update: (next) => {
          if (
            next.type.name !== 'sceneSection' ||
            next.attrs.id !== node.attrs.id ||
            next.attrs.format !== node.attrs.format ||
            next.attrs.page !== node.attrs.page ||
            JSON.stringify(next.attrs.alternative) !== JSON.stringify(node.attrs.alternative) ||
            !sameBreaks(next.attrs.breaks, node.attrs.breaks)
          )
            return false
          if (next.attrs.title !== node.attrs.title && document.activeElement !== input) {
            input.value = shown = String(next.attrs.title ?? '')
            fade.refresh()
            node = next
          }
          return true
        },
      }
    }
  },

  addKeyboardShortcuts() {
    return {
      // Select the scene first, then everything.
      'Mod-a': ({ editor }) => {
        const state = editor.state
        const { $from, from, to } = state.selection
        if ($from.depth < 1 || crossesScenes(state)) return false
        const start = $from.start(1)
        const end = $from.end(1)
        if (from === start && to === end) return false
        editor.view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, start, end)))
        return true
      },
    }
  },

  addProseMirrorPlugins() {
    const opts = this.options
    // Typing or deleting over a selection that spans scenes would merge them: refuse it.
    const refuse = (state: EditorState) => {
      if (!crossesScenes(state)) return false
      opts.onBlocked()
      return true
    }
    return [
      new Plugin({
        key: scenesKey,
        view(view) {
          const doc = view.dom.ownerDocument
          const back = () => caretIntoText(view)
          doc.addEventListener('selectionchange', back)
          return { destroy: () => doc.removeEventListener('selectionchange', back) }
        },
        filterTransaction(tr, state) {
          if (!tr.docChanged || tr.getMeta(scenesKey)) return true
          if (sectionIds(tr.doc) !== sectionIds(state.doc)) {
            opts.onBlocked()
            return false
          }
          // Origins put back from the authorship record change marks only: no edit.
          if (tr.getMeta('shiroAuthorship$')?.load) return true
          const changed = (() => {
            for (let i = 0; i < state.doc.childCount; i++) {
              const a = state.doc.child(i)
              const id = String(a.attrs.id)
              if (opts.readOnly(id) && !a.eq(tr.doc.child(i))) return id
            }
            return null
          })()
          if (!changed) return true
          opts.onReadOnly(changed)
          return false
        },
        props: {
          decorations(state) {
            const decos: Decoration[] = []
            state.doc.forEach((n, pos) => {
              if (opts.readOnly(String(n.attrs.id)))
                decos.push(
                  Decoration.node(pos, pos + n.nodeSize, {
                    class: 'read-only',
                    'aria-readonly': 'true',
                  }),
                )
            })
            return decos.length ? DecorationSet.create(state.doc, decos) : null
          },
          transformPasted: unwrapSections,
          handleTextInput: (view) => refuse(view.state),
          handleKeyDown(view, e) {
            if (e.key !== 'Backspace' && e.key !== 'Delete' && e.key !== 'Enter') return false
            return refuse(view.state)
          },
          handleDOMEvents: {
            keydown(view) {
              caretIntoText(view)
              return false
            },
            beforeinput(view, e) {
              if (!/^(insert|delete)/.test(e.inputType) || !refuse(view.state)) return false
              e.preventDefault()
              return true
            },
          },
        },
      }),
    ]
  },
})
