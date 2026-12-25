import { ACCENTS } from '@shiro/core'
import { Editor, Node, type Extensions } from '@tiptap/core'
import type { Node as ProseNode } from '@tiptap/pm/model'
import { Plugin } from '@tiptap/pm/state'
import { ListItem } from '@tiptap/extension-list'
import Placeholder from '@tiptap/extension-placeholder'
import StarterKit from '@tiptap/starter-kit'
import type { Spelling } from '@shiro/core'
import { Authorship, isAuthorshipLoad } from './authorship'
import { CompareMarks } from './compare'
import { RevisionColours, type RevisionOptions } from './revision'
import { Dots, JapaneseIndent, Ruby, VerticalWriting } from './ruby'
import { HindiTyping, type HindiTypingOptions } from './hindi'
import { CodeBlock, Highlight, HtmlBlock, HtmlInline, InlineCode, Lang, Strike } from './code'
import { SpecialBlock, tableExtensions, type SpecialBlockOptions } from './blocks'
import { Screen, type ScreenOptions } from './screens'
import { ShiroTypography, VerticalCaret } from './extensions'
import { Footnote, type FootnoteOptions } from './footnotes'
import { ShiroSearch } from './search'
import { ShiroMarkers } from './markers'
import { ShiroPaste } from './paste'
import {
  CriticAdd,
  CriticComment,
  CriticDel,
  CriticMark,
  ShiroCritic,
  type CriticOptions,
} from './critic'
import { ManuscriptImage, type ImageOptions } from './images'
import type { DiagramOptions } from './diagrams'
import { contentMarkdown, docToMarkdown, markdownToDoc, type PMNode } from './markdown'
import {
  docToScript,
  isScript,
  isScriptEditor,
  ScriptMode,
  scriptNodes,
  scriptToDoc,
} from './script'
import { Prompt } from './prompts'
import { Moment, type MomentOptions } from './moments'
import {
  SceneSection,
  ScenesDocument,
  scenesToDoc,
  type SceneSectionOptions,
  type SceneSource,
} from './scenes'
import type { AutocorrectOptions, TypographyLang } from './typography'
import { TypedOver } from './typed-over'
import { keepTypedSpace } from './typed-space'

export interface SceneEditorOptions {
  element?: HTMLElement
  markdown: string
  /** One scene alone in a script format (`screenplay`, `stage-play`): its text is Fountain. */
  format?: string
  /** Japanese: whether Return starts the next paragraph with a full-width space. */
  indentParagraphs?: () => boolean
  /** Hindi typed on any keyboard: the way chosen, and the words it is read with. */
  hindi?: Partial<HindiTypingOptions>
  /** Names a script's cues can take (the book's characters): offered as a cue is typed. */
  scriptNames?: () => readonly string[]
  lang: TypographyLang
  /** The project's spelling, for typing that follows a region (Quebec's spacing). */
  spelling?: Spelling
  placeholder?: string
  dashes?: boolean
  /** Smart quotes, dashes and French spacing as the writer types (default on). */
  typography?: boolean
  /** Opening a footnote's text, and how its number reads aloud. */
  footnote?: Partial<FootnoteOptions>
  /** What a moment says on hover, and when it has no name yet (moments.ts). */
  moment?: Partial<MomentOptions>
  /** Labels for the special blocks' kind menu and title field. */
  blocks?: Partial<SpecialBlockOptions>
  /** Story screens (posts, profiles, emails…): labels, the book's apps, pictures for photos. */
  screens?: Partial<ScreenOptions>
  /** Showing images, opening one to edit, and saving those pasted or dropped. */
  image?: Partial<ImageOptions>
  /** Drawing ```mermaid blocks as diagrams; without it they stay code. */
  diagram?: Partial<DiagramOptions>
  /** Several scenes as one text (the continuous view), in place of `markdown`. */
  scenes?: SceneSource[]
  sections?: Partial<SceneSectionOptions>
  /** Record how text arrives, as authorship marks (default on). */
  authorship?: boolean
  /** Revision colours: what a click on deleted text does (see revision.ts). */
  revision?: RevisionOptions
  /** Fix quotes, dashes and French spacing in pasted text (asked each paste). */
  pasteTypography?: () => boolean
  /** Suggestions in the text: suggesting mode, and a click on one. */
  critic?: Partial<CriticOptions>
  /** Slips, capitals and the writer's own replacements, put right as words are finished. */
  autocorrect?: AutocorrectOptions
  extensions?: Extensions
  onChange?: (editor: Editor) => void
}

/**
 * A list item may open with an image as well as with a paragraph. In a bulleted list it may be a
 * task (`- [ ]`, `- [x]`), ticked with a click on its box.
 */
const SceneListItem = ListItem.extend({
  content: '(paragraph | image) block*',
  addAttributes() {
    return {
      checked: {
        default: null,
        parseHTML: (el) =>
          el.hasAttribute('data-task') ? el.getAttribute('data-checked') === 'true' : null,
        renderHTML: (a) =>
          a.checked === null || a.checked === undefined
            ? {}
            : { 'data-task': '', 'data-checked': String(!!a.checked) },
      },
    }
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleDOMEvents: {
            mousedown: (view, e) => {
              const li = (e.target as HTMLElement | null)?.closest?.('li[data-task]')
              if (!(li instanceof HTMLElement) || !view.editable) return false
              // Only the box before the text, in the item's left padding.
              if (e.clientX >= li.getBoundingClientRect().left) return false
              const pos = view.posAtDOM(li, 0) - 1
              const node = view.state.doc.nodeAt(pos)
              if (node?.type.name !== 'listItem') return false
              e.preventDefault()
              view.dispatch(
                view.state.tr.setNodeMarkup(pos, undefined, {
                  ...node.attrs,
                  checked: !node.attrs.checked,
                }),
              )
              return true
            },
          },
        },
      }),
    ]
  },
})

export function sceneExtensions(
  opts: Pick<
    SceneEditorOptions,
    | 'lang'
    | 'spelling'
    | 'placeholder'
    | 'dashes'
    | 'typography'
    | 'footnote'
    | 'blocks'
    | 'screens'
    | 'moment'
    | 'image'
    | 'diagram'
    | 'sections'
    | 'authorship'
    | 'revision'
    | 'pasteTypography'
    | 'critic'
    | 'autocorrect'
    | 'format'
    | 'scriptNames'
    | 'indentParagraphs'
    | 'hindi'
  > & { continuous?: boolean },
): Extensions {
  return [
    ScriptMode.configure({
      whole: !opts.continuous && isScript(opts.format),
      stage: opts.format === 'stage-play',
      suggesting: () => !!opts.critic?.suggesting?.(),
      names: opts.scriptNames ?? (() => []),
    }),
    StarterKit.configure({
      codeBlock: false,
      code: false,
      heading: { levels: [1, 2, 3, 4, 5, 6] },
      link: { openOnClick: false, autolink: false },
      listItem: false,
      strike: false,
      ...(opts.continuous ? { document: false, trailingNode: false } : {}),
    }),
    SceneListItem,
    InlineCode,
    Strike,
    Highlight,
    Ruby,
    Dots,
    VerticalWriting,
    ...(opts.lang === 'ja'
      ? [JapaneseIndent.configure({ on: opts.indentParagraphs ?? (() => true) })]
      : []),
    ...(opts.hindi ? [HindiTyping.configure(opts.hindi)] : []),
    Lang,
    opts.diagram
      ? CodeBlock.configure({ diagram: { ...CodeBlock.options.diagram, ...opts.diagram } })
      : CodeBlock,
    HtmlBlock,
    HtmlInline,
    ...(opts.continuous ? [ScenesDocument, SceneSection.configure(opts.sections ?? {})] : []),
    Footnote.configure(opts.footnote ?? {}),
    Prompt,
    Moment.configure(opts.moment ?? {}),
    SpecialBlock.configure(opts.blocks ?? {}),
    Screen.configure(opts.screens ?? {}),
    ...tableExtensions,
    ManuscriptImage.configure(opts.image ?? {}),
    Placeholder.configure({ placeholder: opts.placeholder ?? '' }),
    VerticalCaret,
    TypedOver,
    ShiroSearch,
    ShiroMarkers,
    ShiroCritic.configure(opts.critic ?? {}),
    ShiroPaste.configure({
      lang: opts.lang,
      spelling: opts.spelling,
      dashes: opts.dashes ?? true,
      typography: opts.pasteTypography ?? (() => false),
    }),
    Authorship.configure({ record: opts.authorship !== false }),
    RevisionColours.configure(opts.revision ?? {}),
    CompareMarks,
    ...(opts.typography === false
      ? []
      : [
          ShiroTypography.configure({
            lang: opts.lang,
            dashes: opts.dashes ?? true,
            spelling: opts.spelling,
            autocorrect: opts.autocorrect ?? {},
          }),
        ]),
  ]
}

/** A TipTap editor over one scene's Markdown, or over several scenes as one text. */
export function createSceneEditor(opts: SceneEditorOptions): Editor {
  const continuous = !!opts.scenes
  return new Editor({
    element: opts.element,
    extensions: [...sceneExtensions({ ...opts, continuous }), ...(opts.extensions ?? [])],
    content: opts.scenes
      ? scenesToDoc(opts.scenes)
      : isScript(opts.format)
        ? scriptToDoc(opts.markdown)
        : markdownToDoc(opts.markdown),
    // Paste rules (Markdown marks typed in pasted text) only on links: Shiro reads pasted Markdown
    // itself (paste.ts), and the rest take a step per match, minutes on a pasted book.
    enablePasteRules: ['link'],
    editorProps: {
      attributes: { lang: opts.lang, spellcheck: 'false', class: 'manuscript' },
      // The line being written keeps clear of the bands where Write's text fades out (64px at the
      // foot, under the floating header at the top), on a phone above its keyboard too.
      scrollMargin: { top: 64, bottom: 80, left: 5, right: 5 },
      scrollThreshold: { top: 64, bottom: 80, left: 0, right: 0 },
    },
    // Origins put back from the record change marks only, never the text: not an edit.
    onUpdate: ({ editor, transaction }) => {
      if (!isAuthorshipLoad(transaction)) opts.onChange?.(editor as Editor)
    },
  })
}

export function editorMarkdown(editor: Editor): string {
  if (isScriptEditor(editor)) return docToScript(editor.getJSON() as PMNode)
  // A scenes document (the whole book) holds sections, not blocks: it is written whole.
  if (editor.state.doc.firstChild?.type.name === 'sceneSection')
    return docToMarkdown(editor.getJSON() as PMNode)
  return contentMarkdown(editor.state.doc)
}

/** Whether an editor holds all the text of the Markdown it was made from. */
export interface LoadCheck {
  ok: boolean
  /** Words in the file, as Markdown reads them. */
  expected: number
  /** Words the editor holds. */
  got: number
}

const wordsOf = (md: string) => md.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []

/**
 * Compares what the editor holds with what the Markdown says, both written back the same way.
 * Anything the editor's schema could not take (an unknown node or mark makes TipTap load an empty
 * document) shows as missing words: the scene must then stay read only and the file untouched.
 */
export function checkMarkdownLoad(markdown: string, held: string, script = false): LoadCheck {
  // A script keeps every line as written: the text must come back exactly.
  if (script) {
    const want = wordsOf(markdown)
    const got = wordsOf(held)
    return { ok: held === markdown.replace(/\r\n?/g, '\n'), expected: want.length, got: got.length }
  }
  const want = wordsOf(docToMarkdown(markdownToDoc(markdown)))
  const got = wordsOf(held)
  const same = want.length === got.length && want.every((w, i) => w === got[i])
  return { ok: same || got.length >= want.length, expected: want.length, got: got.length }
}

export function checkLoad(markdown: string, editor: Editor): LoadCheck {
  return checkMarkdownLoad(markdown, editorMarkdown(editor), isScriptEditor(editor))
}

// A note's text: paragraphs of inline Markdown, with emphasis, links and code but no other blocks.
const NoteDocument = Node.create({ name: 'doc', topNode: true, content: 'paragraph+' })

export interface NoteEditorOptions {
  element?: HTMLElement
  /** Inline Markdown. */
  markdown: string
  lang: TypographyLang
  spelling?: Spelling
  placeholder?: string
  dashes?: boolean
  typography?: boolean
  hindi?: Partial<HindiTypingOptions>
  label?: string
  onChange?: (markdown: string) => void
}

/** A small editor for a footnote's text, written back as paragraphs of inline Markdown. */
export function createNoteEditor(opts: NoteEditorOptions): Editor {
  const paras = (markdownToDoc(opts.markdown).content ?? []).filter((n) => n.type === 'paragraph')
  return new Editor({
    element: opts.element,
    extensions: [
      StarterKit.configure({
        document: false,
        blockquote: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        listKeymap: false,
        heading: false,
        horizontalRule: false,
        hardBreak: false,
        codeBlock: false,
        code: false,
        strike: false,
        trailingNode: false,
        link: { openOnClick: false, autolink: false },
      }),
      NoteDocument,
      CriticAdd,
      CriticDel,
      CriticMark,
      CriticComment,
      InlineCode,
      Strike,
      Highlight,
      Ruby,
      Dots,
      ...(opts.hindi ? [HindiTyping.configure(opts.hindi)] : []),
      HtmlInline,
      Placeholder.configure({ placeholder: opts.placeholder ?? '' }),
      ...(opts.typography === false
        ? []
        : [
            ShiroTypography.configure({
              lang: opts.lang,
              dashes: opts.dashes ?? true,
              spelling: opts.spelling,
            }),
          ]),
    ],
    content: { type: 'doc', content: paras.length ? paras : [{ type: 'paragraph' }] },
    editorProps: {
      attributes: {
        lang: opts.lang,
        spellcheck: 'true',
        class: 'note-text',
        role: 'textbox',
        ...(opts.label ? { 'aria-label': opts.label } : {}),
      },
    },
    onUpdate: ({ editor }) => opts.onChange?.(noteMarkdown(editor as Editor)),
  })
}

/** A note editor's text: each paragraph one line of inline Markdown, apart by a blank line. */
export function noteMarkdown(editor: Editor): string {
  return docToMarkdown(editor.getJSON() as PMNode)
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n')
}

export interface FieldEditorOptions {
  element?: HTMLElement
  /** Markdown. */
  markdown: string
  lang: TypographyLang
  spelling?: Spelling
  placeholder?: string
  dashes?: boolean
  label?: string
  /** More behaviour over the text: links drawn and opened (References), a menu for `[[`. */
  extensions?: Extensions
  onChange?: (markdown: string) => void
}

/** The kinds a field holds: what someone writes or pastes in a few paragraphs of notes. */
const FIELD_NODES = new Set([
  'doc',
  'paragraph',
  'text',
  'heading',
  'bulletList',
  'orderedList',
  'listItem',
  'blockquote',
  'horizontalRule',
  'hardBreak',
])
const FIELD_MARKS = new Set([
  'bold',
  'italic',
  'underline',
  'strike',
  'code',
  'link',
  'highlight',
  'ruby',
  'dots',
])

/**
 * Whether a field holds this Markdown as it is: false when it has a block or a mark the field
 * would flatten (a table, a footnote, an image), so the form shows it as plain text rather than
 * lose part of it. It is read the way the field would write it back, and compared.
 */
export function fieldHolds(markdown: string): boolean {
  if (!markdown.trim()) return true
  const lines = { lines: true }
  return (
    docToMarkdown(fieldDoc(markdown), lines).trim() ===
    docToMarkdown(markdownToDoc(markdown, lines), lines).trim()
  )
}

/** The text of a node as plain inline content: hard breaks kept, other kinds flattened. */
function inlineOf(n: PMNode): PMNode[] {
  if (n.type === 'text' || n.type === 'hardBreak') return [n]
  return (n.content ?? []).flatMap(inlineOf)
}

/**
 * Markdown read into what a field holds: a block it does not know (a table, a footnote, a code
 * block) becomes a paragraph of its text, a mark it does not know is dropped, so nothing written
 * is lost on the way in.
 */
export function fieldDoc(markdown: string): PMNode {
  const marks = (n: PMNode): PMNode => {
    const kept = n.marks?.filter((m) => FIELD_MARKS.has(m.type))
    return { ...n, ...(n.marks ? { marks: kept?.length ? kept : undefined } : {}) }
  }
  const block = (n: PMNode): PMNode[] => {
    if (n.type === 'text') return [marks(n)]
    if (!FIELD_NODES.has(n.type)) {
      const inline = inlineOf(n).map(marks)
      return inline.length ? [{ type: 'paragraph', content: inline }] : []
    }
    if (!n.content) return [n]
    const textblock = n.type === 'paragraph' || n.type === 'heading'
    const inner = n.content.flatMap((c) =>
      c.type === 'text' || c.type === 'hardBreak'
        ? [marks(c)]
        : textblock
          ? inlineOf(c).map(marks)
          : block(c),
    )
    return [{ ...n, content: inner }]
  }
  // A line break is one, as the text boxes these fields replace kept it and MarkdownText shows it.
  const content = (markdownToDoc(markdown, { lines: true }).content ?? []).flatMap(block)
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] }
}

/**
 * A small editor for a form's longer answer (what the book is, notes pasted in): paragraphs,
 * headings, lists and quotes with bold, italics and links, read and written as Markdown. Pasted
 * Word, Docs and Markdown come in formatted, as in a scene.
 */
export function createFieldEditor(opts: FieldEditorOptions): Editor {
  return new Editor({
    element: opts.element,
    extensions: [
      StarterKit.configure({
        codeBlock: false,
        code: false,
        strike: false,
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: false, autolink: true },
      }),
      InlineCode,
      Strike,
      Highlight,
      Ruby,
      Dots,
      Placeholder.configure({ placeholder: opts.placeholder ?? '' }),
      ShiroPaste.configure({
        lang: opts.lang,
        spelling: opts.spelling,
        dashes: opts.dashes ?? true,
        typography: () => true,
      }),
      ShiroTypography.configure({
        lang: opts.lang,
        dashes: opts.dashes ?? true,
        spelling: opts.spelling,
      }),
      ...(opts.extensions ?? []),
    ],
    content: fieldDoc(opts.markdown),
    editorProps: {
      attributes: {
        lang: opts.lang,
        spellcheck: 'true',
        class: 'field-text',
        role: 'textbox',
        'aria-multiline': 'true',
        ...(opts.label ? { 'aria-label': opts.label } : {}),
      },
    },
    onUpdate: ({ editor }) => opts.onChange?.(fieldMarkdown(editor as Editor)),
  })
}

/** A field editor's text as Markdown, empty when nothing is written. */
export function fieldMarkdown(editor: Editor): string {
  if (editor.isEmpty) return ''
  return docToMarkdown(editor.getJSON() as PMNode, { lines: true }).trim()
}

const foldText = (s: string) =>
  s.normalize('NFD').replace(ACCENTS, '').replace(/[’‘]/g, "'").toLowerCase()

/** Selects the first occurrence of `query` (ignoring case and accents) and scrolls it into view. */
export function selectText(editor: Editor, query: string): boolean {
  const q = foldText(query)
  if (!q) return false
  let found: { from: number; to: number } | null = null
  editor.state.doc.descendants((node, pos) => {
    if (found || !node.isText || !node.text) return !found
    const i = foldText(node.text).indexOf(q)
    if (i >= 0) found = { from: pos + i, to: pos + i + q.length }
    return false
  })
  if (!found) return false
  editor.chain().focus().setTextSelection(found).scrollIntoView().run()
  return true
}

/**
 * Puts new Markdown in an open editor as one change over the part that differs, so the caret,
 * the scroll, undo history and anything anchored elsewhere (ghost text, proposals, comments)
 * stay. `history`: the change can be undone (a restore); off for text that came from elsewhere.
 * Returns false when nothing changed.
 */
export function replaceMarkdown(
  editor: Editor,
  markdown: string,
  opts: { history?: boolean } = {},
): boolean {
  const next = editor.state.schema.nodeFromJSON(
    isScriptEditor(editor) ? scriptToDoc(markdown) : markdownToDoc(markdown),
  )
  return replaceDoc(editor, next, opts)
}

/**
 * The same for one scene of a continuous view: its section takes the scene's new Markdown, the
 * others and the scroll stay as they are. False when the section is not there or nothing changed.
 */
export function replaceSectionMarkdown(
  editor: Editor,
  section: string,
  markdown: string,
  opts: { history?: boolean } = {},
): boolean {
  const { state } = editor
  let at = -1
  let pos = 0
  state.doc.forEach((n, offset, i) => {
    if (at < 0 && n.type.name === 'sceneSection' && String(n.attrs.id) === section) {
      at = i
      pos = offset
    }
  })
  if (at < 0) return false
  const old = state.doc.child(at)
  const next = state.schema.nodeFromJSON({
    ...(old.toJSON() as PMNode),
    content: isScript(String(old.attrs.format ?? ''))
      ? scriptNodes(markdown)
      : (markdownToDoc(markdown).content ?? [{ type: 'paragraph' }]),
  })
  // Only this section is compared and changed: the others keep what the file never holds (who
  // wrote what), which would read as a difference from the first of those marks on.
  return replaceContent(editor, pos + 1, old, next, opts)
}

function replaceDoc(editor: Editor, next: ProseNode, opts: { history?: boolean }): boolean {
  return replaceContent(editor, 0, editor.state.doc, next, opts)
}

/**
 * Puts the content of `next` in place of the content of `old`, which starts at `from` in the
 * document, over the part that differs only.
 */
function replaceContent(
  editor: Editor,
  from: number,
  old: ProseNode,
  next: ProseNode,
  opts: { history?: boolean },
): boolean {
  const { state } = editor
  const to = from + old.content.size
  // Compared without the marks the file never holds (authorship), which positions do not see.
  const au = state.schema.marks.authorship
  const plain = au ? state.tr.removeMark(from, to, au).doc.slice(from, to).content : old.content
  // The file never holds the space a paragraph ends with: one just typed, the caret after it,
  // stays, or the writer's next word would join the one before (typed-space.ts).
  const content = keepTypedSpace(state, from, to, plain, next.content)
  const start = plain.findDiffStart(content)
  if (start === null) return false
  const end = plain.findDiffEnd(content)
  let a = end?.a ?? plain.size
  let b = end?.b ?? content.size
  // The two ends may overlap where the change repeats text around it.
  const overlap = start - Math.min(a, b)
  if (overlap > 0) {
    a += overlap
    b += overlap
  }
  const tr = state.tr.replace(from + start, from + a, next.copy(content).slice(start, b))
  tr.setMeta('addToHistory', opts.history === true)
  tr.setMeta('preventUpdate', true)
  tr.setMeta('shiroReplace', true)
  editor.view.dispatch(tr)
  return true
}

/** Whether a transaction is text put in from the file, not an edit (see `replaceMarkdown`). */
export const isReplace = (tr: { getMeta: (k: string) => unknown }) => !!tr.getMeta('shiroReplace')
