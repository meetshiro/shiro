import {
  missingFields,
  SCREEN_KINDS,
  SCREEN_SPECS,
  screenKind,
  screenTemplate,
  starCount,
  threadDepth,
  type ScreenKind,
} from '@shiro/core'
import { mergeAttributes, Node, type Editor } from '@tiptap/core'
import type { Node as PMNodeType, Schema } from '@tiptap/pm/model'
import {
  Plugin,
  PluginKey,
  TextSelection,
  type EditorState,
  type Transaction,
} from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { imageFiles } from './images'
import { slashMenuKey } from './slash'
import { changedSpan } from './touched'

/**
 * Story screens in the scene editor (core's screens.ts): a social post, a dating profile, an email,
 * search results, a news article, a review, a lock screen, a comment thread. A screen is one block
 * of fields, each a line the writer types straight into; the look comes from the host's styles
 * (`data-kind` on the block, `data-field` on each field). Enter and Tab move from field to field,
 * Enter at the end of a comment (a prompt, a result…) adds another. A photo is words first; a
 * picture dropped on it or chosen for it shows above them, and the words become its alt text.
 */

export interface ScreenLabels {
  /** Each kind's name, for its menu. */
  kinds: Record<string, string>
  /** The kind menu's accessible name. */
  kind: string
  /** The app name field's placeholder, by kind ("App", "Newspaper"). */
  app: Record<string, string>
  /** Each field's placeholder, as `kind.key` or `key`. */
  fields: Record<string, string>
  /** The button that adds a repeated part, by kind ("Add a comment"). */
  add: Record<string, string>
  photo: {
    choose: string
    replace: string
    remove: string
    drop: string
    create: string
    portrait: string
  }
}

export interface ScreenOptions {
  labels: ScreenLabels
  /** The book's invented apps, offered as the app's name (the Notebook's App entries). */
  apps: (kind: ScreenKind) => string[]
  /** A picture made with Shiro from the photo's words; its path in the project, or null. */
  create: ((alt: string) => Promise<string | null>) | null
  /**
   * A character's portrait for a photo: `has` names the character with one (null without), `take`
   * copies it into the project and gives its path.
   */
  portraits: {
    has: (name: string) => string | null
    take: (name: string) => Promise<string | null>
  } | null
  /** The handle a character uses on an app, to fill a post's name and handle (Notebook apps). */
  handle: ((app: string, name: string) => string | null) | null
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    screen: {
      /** A new screen of this kind at the selection, its first field selected. */
      insertScreen: (kind: ScreenKind) => ReturnType
      /** Another comment (prompt, result…) after the one at the selection, or at the end. */
      addScreenItem: (screenPos?: number) => ReturnType
    }
  }
}

const DEFAULT_LABELS: ScreenLabels = {
  kinds: Object.fromEntries(SCREEN_KINDS.map((k) => [k, k])),
  kind: 'Kind of screen',
  app: {},
  fields: {},
  add: {},
  photo: {
    choose: 'Choose a picture…',
    replace: 'Replace',
    remove: 'Remove the picture',
    drop: 'Drop to use as the photo',
    create: 'Create with Shiro…',
    portrait: 'Use {name}’s portrait',
  },
}

const groupOf = (kind: ScreenKind) => SCREEN_SPECS[kind].group
const inGroup = (kind: ScreenKind, key: string) => {
  const g = groupOf(kind)
  return !!g && (g.start.includes(key) || g.rest.includes(key))
}

/** The field the selection is in: its node and position, its screen's, and its index there. */
function fieldHere(state: EditorState) {
  const { $from } = state.selection
  if ($from.parent.type.name !== 'screenField' || $from.depth < 2) return null
  const screen = $from.node($from.depth - 1)
  const kind = screenKind(String(screen.attrs.kind))
  if (!kind) return null
  return {
    node: $from.parent,
    pos: $from.before(),
    key: String($from.parent.attrs.key),
    index: $from.index($from.depth - 1),
    screen,
    screenPos: $from.before($from.depth - 1),
    kind,
    offset: $from.parentOffset,
  }
}

/** Positions of a screen's fields, in order. */
function fieldPositions(
  screen: PMNodeType,
  screenPos: number,
): { node: PMNodeType; pos: number }[] {
  const out: { node: PMNodeType; pos: number }[] = []
  screen.forEach((child, offset) => out.push({ node: child, pos: screenPos + 1 + offset }))
  return out
}

/** The repeated part a field belongs to: the indices of its fields in the screen. */
function itemAround(kind: ScreenKind, screen: PMNodeType, index: number): [number, number] | null {
  const g = groupOf(kind)
  const keys: string[] = []
  screen.forEach((c) => keys.push(String(c.attrs.key)))
  if (!g || !inGroup(kind, keys[index]!)) return null
  let start = index
  while (start > 0 && !g.start.includes(keys[start]!) && inGroup(kind, keys[start - 1]!)) start--
  let end = index + 1
  while (end < keys.length && inGroup(kind, keys[end]!) && !g.start.includes(keys[end]!)) end++
  return [start, end]
}

function emptyField(schema: Schema, key: string) {
  return schema.nodes.screenField!.create({ key })
}

/** Puts the caret in a field: at its start, or its end. */
function caretIn(tr: Transaction, fieldPos: number, at: 'start' | 'end') {
  const node = tr.doc.nodeAt(fieldPos)
  if (!node) return tr
  const pos = at === 'start' ? fieldPos + 1 : fieldPos + 1 + node.content.size
  return tr.setSelection(TextSelection.create(tr.doc, pos))
}

/** Leaves the screen: the caret goes to the block after it, a new paragraph when there is none. */
function exitScreen(state: EditorState, screenPos: number, dispatch?: (tr: Transaction) => void) {
  const screen = state.doc.nodeAt(screenPos)
  if (!screen) return false
  const after = screenPos + screen.nodeSize
  if (!dispatch) return true
  const tr = state.tr
  const next = tr.doc.resolve(after).nodeAfter
  if (!next || !next.isTextblock) tr.insert(after, state.schema.nodes.paragraph!.create())
  tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView()
  dispatch(tr)
  return true
}

export const ScreenField = Node.create<{ labels: ScreenLabels }>({
  name: 'screenField',
  content: 'text*',
  marks: '_',
  defining: true,
  isolating: true,

  addOptions() {
    return { labels: DEFAULT_LABELS }
  },

  addAttributes() {
    return {
      key: {
        default: 'text',
        parseHTML: (el) => el.getAttribute('data-field') ?? 'text',
        renderHTML: (a) => ({ 'data-field': a.key }),
      },
      src: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-src') ?? '',
        renderHTML: (a) => (a.src ? { 'data-src': a.src } : {}),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-field]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { class: 'sf' }), 0]
  },
})

/** Placeholders on empty fields, by kind and key. */
const placeholderKey = new PluginKey<DecorationSet>('shiroScreenPlaceholders')

export const Screen = Node.create<ScreenOptions>({
  name: 'screen',
  group: 'block',
  content: 'screenField+',
  defining: true,
  isolating: true,
  draggable: true,

  addOptions() {
    return { labels: DEFAULT_LABELS, apps: () => [], create: null, portraits: null, handle: null }
  },

  addAttributes() {
    return {
      kind: {
        default: 'post',
        parseHTML: (el) => el.getAttribute('data-screen') ?? 'post',
        renderHTML: (a) => ({ 'data-screen': a.kind }),
      },
      app: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-app') ?? '',
        renderHTML: (a) => (a.app ? { 'data-app': a.app } : {}),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-screen]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { class: 'screen' }), 0]
  },

  addExtensions() {
    return [ScreenField.configure({ labels: this.options.labels })]
  },

  addCommands() {
    return {
      insertScreen:
        (kind) =>
        ({ state, tr, dispatch }) => {
          const field = state.schema.nodes.screenField
          const screen = state.schema.nodes.screen
          if (!field || !screen) return false
          const node = screen.create(
            { kind, app: this.options.apps(kind)[0] ?? '' },
            screenTemplate(kind).map((key) => field.create({ key })),
          )
          if (!dispatch) return true
          const { $from } = state.selection
          // An empty paragraph becomes the screen; otherwise it goes after the block it is in.
          const depth = Math.max(1, $from.depth)
          const block = $from.node(depth)
          let at: number
          if (block.isTextblock && !block.content.size && block.type.name === 'paragraph') {
            at = $from.before(depth)
            tr.replaceWith(at, at + block.nodeSize, node)
          } else {
            at = $from.after(depth)
            tr.insert(at, node)
          }
          tr.setSelection(TextSelection.create(tr.doc, at + 2)).scrollIntoView()
          return true
        },
      addScreenItem:
        (screenPos) =>
        ({ state, tr, dispatch }) => {
          const here = fieldHere(state)
          const pos = screenPos ?? here?.screenPos
          const screen = pos === undefined ? null : state.doc.nodeAt(pos)
          const kind = screen ? screenKind(String(screen.attrs.kind)) : null
          const g = kind ? groupOf(kind) : undefined
          if (!screen || pos === undefined || !kind || !g) return false
          if (!dispatch) return true
          const fields = fieldPositions(screen, pos)
          const range = here && here.screenPos === pos ? itemAround(kind, screen, here.index) : null
          // After the part the caret is in, else after the last one.
          let end = range ? range[1] : fields.length
          if (!range)
            for (let i = fields.length - 1; i >= 0; i--)
              if (inGroup(kind, String(fields[i]!.node.attrs.key))) {
                end = i + 1
                break
              }
          const at = end < fields.length ? fields[end]!.pos : pos + screen.nodeSize - 1
          // A reply in a thread keeps the depth of the post it follows.
          const prevStart = range ? String(fields[range[0]]!.node.attrs.key) : g.start[0]!
          const keys = [g.start.includes(prevStart) ? prevStart : g.start[0]!, ...g.rest]
          tr.insert(
            at,
            keys.map((k) => emptyField(state.schema, k)),
          )
          tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView()
          return true
        },
    }
  },

  addKeyboardShortcuts() {
    const opts = this.options
    const next = (editor: Editor, dir: 1 | -1): boolean => {
      const here = fieldHere(editor.state)
      if (!here) return false
      let fields = fieldPositions(here.screen, here.screenPos)
      // A character's name on a post fills in their handle on that app (the Notebook's apps).
      if (here.key === 'name' && dir > 0 && opts.handle) {
        const handle = fields.find((f) => f.node.attrs.key === 'handle')
        const value = opts.handle(String(here.screen.attrs.app ?? ''), here.node.textContent.trim())
        if (handle && !handle.node.content.size && value) {
          const tr = editor.state.tr.insertText(value, handle.pos + 1)
          editor.view.dispatch(tr)
          const screen = editor.state.doc.nodeAt(here.screenPos)
          if (screen) fields = fieldPositions(screen, here.screenPos)
        }
      }
      const to = fields[here.index + dir]
      if (!to) {
        if (dir > 0) return exitScreen(editor.state, here.screenPos, editor.view.dispatch)
        return true
      }
      editor.view.dispatch(caretIn(editor.state.tr, to.pos, dir > 0 ? 'start' : 'end'))
      return true
    }
    return {
      Enter: ({ editor }) => {
        const here = fieldHere(editor.state)
        if (!here || slashMenuKey.getState(editor.state)) return false
        const { state } = editor
        const g = groupOf(here.kind)
        const fields = fieldPositions(here.screen, here.screenPos)
        if (here.key === 'text') {
          // An empty paragraph of the body: Enter leaves it, the way a list ends.
          const texts = fields.filter((f) => f.node.attrs.key === 'text')
          if (!here.node.content.size && texts.length > 1) {
            const tr = state.tr.delete(here.pos, here.pos + here.node.nodeSize)
            const after = fields[here.index + 1]
            if (after) caretIn(tr, tr.mapping.map(after.pos), 'start')
            editor.view.dispatch(tr)
            if (!after) return exitScreen(editor.state, here.screenPos, editor.view.dispatch)
            return true
          }
          const tr = state.tr
          if (!state.selection.empty) tr.deleteSelection()
          tr.split(tr.selection.from, 1, [
            { type: state.schema.nodes.screenField!, attrs: { key: 'text' } },
          ])
          editor.view.dispatch(tr.scrollIntoView())
          return true
        }
        // The last field of a comment (a prompt, a result…): another one.
        const range = itemAround(here.kind, here.screen, here.index)
        if (g && range && here.index === range[1] - 1) {
          const item = fields.slice(range[0], range[1])
          // An empty part: Enter leaves the screen.
          if (item.every((f) => !f.node.content.size) && fields.length > range[1] - range[0])
            return exitScreen(state, here.screenPos, editor.view.dispatch)
          return editor.commands.addScreenItem(here.screenPos)
        }
        return next(editor, 1)
      },
      'Shift-Enter': ({ editor }) => !!fieldHere(editor.state),
      'Mod-Enter': ({ editor }) => {
        const here = fieldHere(editor.state)
        return here ? exitScreen(editor.state, here.screenPos, editor.view.dispatch) : false
      },
      Tab: ({ editor }) => {
        const here = fieldHere(editor.state)
        if (!here || slashMenuKey.getState(editor.state)) return false
        // A post in a thread: Tab at its start makes it a reply, then a reply to a reply.
        const g = groupOf(here.kind)
        if (here.kind === 'thread' && g?.start.includes(here.key) && here.offset === 0) {
          const i = g.start.indexOf(here.key)
          if (i < g.start.length - 1) {
            editor.view.dispatch(
              editor.state.tr.setNodeMarkup(here.pos, undefined, {
                ...here.node.attrs,
                key: g.start[i + 1],
              }),
            )
            return true
          }
        }
        return next(editor, 1)
      },
      'Shift-Tab': ({ editor }) => {
        const here = fieldHere(editor.state)
        if (!here || slashMenuKey.getState(editor.state)) return false
        const g = groupOf(here.kind)
        if (here.kind === 'thread' && g?.start.includes(here.key) && here.offset === 0) {
          const i = g.start.indexOf(here.key)
          if (i > 0) {
            editor.view.dispatch(
              editor.state.tr.setNodeMarkup(here.pos, undefined, {
                ...here.node.attrs,
                key: g.start[i - 1],
              }),
            )
            return true
          }
        }
        return next(editor, -1)
      },
      Backspace: ({ editor }) => {
        const here = fieldHere(editor.state)
        const { state } = editor
        if (!here || !state.selection.empty || here.offset > 0) return false
        const fields = fieldPositions(here.screen, here.screenPos)
        const prev = fields[here.index - 1]
        const tr = state.tr
        if (!here.node.content.size) {
          const range = itemAround(here.kind, here.screen, here.index)
          const items = fields.filter((f) =>
            groupOf(here.kind)?.start.includes(String(f.node.attrs.key)),
          ).length
          const texts = fields.filter((f) => f.node.attrs.key === 'text').length
          if (
            range &&
            items > 1 &&
            fields.slice(range[0], range[1]).every((f) => !f.node.content.size)
          ) {
            // An empty comment goes, the caret back to the end of the one before.
            const from = fields[range[0]]!.pos
            const last = fields[range[1] - 1]!
            tr.delete(from, last.pos + last.node.nodeSize)
            const before = fields[range[0] - 1]
            if (before) caretIn(tr, before.pos, 'end')
            editor.view.dispatch(tr)
            return true
          }
          if (here.key === 'text' && texts > 1) {
            tr.delete(here.pos, here.pos + here.node.nodeSize)
            if (prev) caretIn(tr, prev.pos, 'end')
            editor.view.dispatch(tr)
            return true
          }
        }
        // A body paragraph joins the one before it, as paragraphs do.
        if (here.key === 'text' && prev?.node.attrs.key === 'text') {
          const end = prev.pos + 1 + prev.node.content.size
          tr.replaceWith(end, end, here.node.content)
          tr.delete(tr.mapping.map(here.pos), tr.mapping.map(here.pos + here.node.nodeSize))
          tr.setSelection(TextSelection.create(tr.doc, end))
          editor.view.dispatch(tr)
          return true
        }
        if (prev) editor.view.dispatch(caretIn(tr, prev.pos, 'end'))
        return true
      },
    }
  },

  addNodeView() {
    const opts = this.options
    const labels = opts.labels
    return ({ node, getPos, editor }) => {
      let current = node
      const dom = document.createElement('div')
      dom.className = 'screen'
      const head = document.createElement('div')
      head.className = 'screen-head'
      head.contentEditable = 'false'
      const select = document.createElement('select')
      select.className = 'screen-kind'
      select.setAttribute('aria-label', labels.kind)
      select.replaceChildren(
        ...SCREEN_KINDS.map((k) => {
          const o = document.createElement('option')
          o.value = k
          o.textContent = labels.kinds[k] ?? k
          return o
        }),
      )
      const app = document.createElement('input')
      app.type = 'text'
      app.className = 'screen-app'
      app.spellcheck = false
      const list = document.createElement('datalist')
      list.id = `screen-apps-${Math.random().toString(36).slice(2)}`
      app.setAttribute('list', list.id)
      head.append(select, app, list)
      const body = document.createElement('div')
      body.className = 'screen-body'
      const foot = document.createElement('div')
      foot.className = 'screen-foot'
      foot.contentEditable = 'false'
      const add = document.createElement('button')
      add.type = 'button'
      add.className = 'screen-add'
      foot.append(add)
      dom.append(head, body, foot)

      const setAttrs = (attrs: Record<string, unknown>) => {
        const pos = getPos()
        if (typeof pos !== 'number' || !editor.isEditable) return
        editor.view.dispatch(
          editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, ...attrs }),
        )
      }
      select.addEventListener('change', () => {
        const kind = screenKind(select.value)
        const pos = getPos()
        if (!kind || typeof pos !== 'number' || !editor.isEditable) return
        // Fields the new kind also has keep their words; the others go when empty.
        const keys = new Set(screenTemplate(kind))
        const tr = editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, kind })
        const fields = fieldPositions(current, pos)
        for (const f of [...fields].reverse())
          if (!keys.has(String(f.node.attrs.key)) && !f.node.content.size && !f.node.attrs.src)
            tr.delete(f.pos, f.pos + f.node.nodeSize)
        editor.view.dispatch(tr)
      })
      select.addEventListener('mousedown', (e) => {
        if (!editor.isEditable) e.preventDefault()
      })
      app.addEventListener('input', () => setAttrs({ app: app.value }))
      app.addEventListener('focus', () => {
        app.readOnly = !editor.isEditable
        const kind = screenKind(String(current.attrs.kind))
        list.replaceChildren(
          ...(kind ? opts.apps(kind) : []).map((n) => {
            const o = document.createElement('option')
            o.value = n
            return o
          }),
        )
      })
      app.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === 'Escape' || (e.key === 'ArrowDown' && !e.shiftKey)) {
          e.preventDefault()
          const pos = getPos()
          if (typeof pos !== 'number') return
          editor.view.dispatch(caretIn(editor.state.tr, pos + 1, 'start'))
          editor.view.focus()
        }
      })
      add.addEventListener('mousedown', (e) => e.preventDefault())
      add.addEventListener('click', () => {
        const pos = getPos()
        if (typeof pos === 'number' && editor.isEditable) {
          editor.commands.addScreenItem(pos)
          editor.view.focus()
        }
      })

      const render = () => {
        const kind = screenKind(String(current.attrs.kind)) ?? 'post'
        dom.dataset.kind = kind
        select.value = kind
        const ph = labels.app[kind] ?? ''
        app.placeholder = ph
        app.setAttribute('aria-label', ph)
        const value = String(current.attrs.app ?? '')
        if (app.value !== value && document.activeElement !== app) app.value = value
        const g = groupOf(kind)
        foot.hidden = !g || !editor.isEditable
        add.textContent = `+ ${labels.add[kind] ?? ''}`
      }
      render()

      return {
        dom,
        contentDOM: body,
        update(updated) {
          if (updated.type !== current.type) return false
          current = updated
          render()
          return true
        },
        stopEvent: (e) =>
          head.contains(e.target as globalThis.Node) || foot.contains(e.target as globalThis.Node),
        ignoreMutation: (m) =>
          m.type !== 'selection' && !body.contains(m.target) && m.target !== body,
      }
    }
  },

  addProseMirrorPlugins() {
    const labels = this.options.labels
    const opts = this.options
    const editor = this.editor
    const label = (kind: string, key: string) =>
      labels.fields[`${kind}.${key}`] ?? labels.fields[key] ?? key
    return [
      // Placeholders on empty fields, and a photo's picture and buttons as a widget above it.
      new Plugin<DecorationSet>({
        key: placeholderKey,
        state: {
          init: (_, state) => decorate(state.doc),
          apply: (tr, old, _p, state) =>
            tr.docChanged ? decorate(state.doc) : old.map(tr.mapping, tr.doc),
        },
        props: { decorations: (state) => placeholderKey.getState(state) },
      }),
      // Every field a screen needs stays there: one deleted across fields comes back empty.
      new Plugin({
        appendTransaction: (trs, _old, state) => {
          // Only where the text changed: a field goes missing by being deleted.
          const span = changedSpan(trs, state.doc)
          if (!span) return null
          const fixes: { pos: number; node: PMNodeType; missing: { at: number; key: string }[] }[] =
            []
          state.doc.nodesBetween(span.from, span.to, (node, pos) => {
            if (node.type.name !== 'screen') return !node.isTextblock
            const kind = screenKind(String(node.attrs.kind))
            if (!kind) return false
            const keys: string[] = []
            node.forEach((c) => keys.push(String(c.attrs.key)))
            const missing = missingFields(kind, keys)
            if (missing.length) fixes.push({ pos, node, missing })
            return false
          })
          if (!fixes.length) return null
          const tr = state.tr
          // From the last screen up, so the positions of the ones before still hold.
          for (const f of fixes.reverse()) {
            const sizes: number[] = []
            f.node.forEach((c) => sizes.push(c.nodeSize))
            for (const m of f.missing) {
              let at = f.pos + 1
              for (let j = 0; j < m.at; j++) at += sizes[j]!
              tr.insert(at, emptyField(state.schema, m.key))
              sizes.splice(m.at, 0, 2)
            }
          }
          return tr
        },
      }),
      new Plugin({
        props: {
          handleDOMEvents: {
            dragover: (_view, e) => {
              const frame = photoFrame(e.target)
              if (!frame || !imageFiles(e.dataTransfer).length) return false
              e.preventDefault()
              frame.classList.add('sf-dropping')
              return true
            },
            dragleave: (_view, e) => {
              const frame = photoFrame(e.target)
              frame?.classList.remove('sf-dropping')
              return false
            },
            drop: (view, e) => {
              const frame = photoFrame(e.target)
              if (!(frame instanceof HTMLElement)) return false
              frame.classList.remove('sf-dropping')
              const files = imageFiles(e.dataTransfer)
              if (!files.length) return false
              e.preventDefault()
              const pos = Number(frame.dataset.pos)
              void takePicture(view, pos, files)
              return true
            },
          },
        },
      }),
    ]

    /** The photo a drop lands on: anywhere on a screen that has one, not just on its frame. */
    function photoFrame(target: EventTarget | null): HTMLElement | null {
      const el = target instanceof Element ? target : null
      const frame = el?.closest('.sf-photo') ?? el?.closest('.screen')?.querySelector('.sf-photo')
      return frame instanceof HTMLElement ? frame : null
    }

    function decorate(doc: PMNodeType) {
      const decos: Decoration[] = []
      doc.descendants((node, pos) => {
        if (node.type.name !== 'screen') return true
        const kind = String(node.attrs.kind)
        const sk = screenKind(kind)
        let who = ''
        node.forEach((c) => {
          if (!who && c.attrs.key === 'name') who = c.textContent.trim()
        })
        let depth = 0
        node.forEach((child, offset) => {
          const at = pos + 1 + offset
          const key = String(child.attrs.key)
          // How the editor draws it: a thread's replies indented, a review's stars, interests as chips.
          const extra: Record<string, string> = {}
          if (sk === 'thread') {
            if (SCREEN_SPECS.thread.group?.start.includes(key)) depth = threadDepth(key)
            extra['data-depth'] = String(depth)
          }
          if (sk === 'review' && key === 'stars') {
            const n = starCount(child.textContent)
            if (n !== null) extra['data-stars'] = String(n)
          }
          if (sk === 'profile' && key === 'interests') {
            let from = 0
            for (const part of child.textContent.split(',')) {
              const lead = part.length - part.trimStart().length
              const word = part.trim()
              if (word)
                decos.push(
                  Decoration.inline(at + 1 + from + lead, at + 1 + from + lead + word.length, {
                    class: 'sf-chip',
                  }),
                )
              from += part.length + 1
            }
          }
          const cls = [
            child.content.size ? '' : 'sf-empty',
            sk && SCREEN_SPECS[sk].group?.start.includes(key) ? 'sf-start' : '',
          ]
            .filter(Boolean)
            .join(' ')
          decos.push(
            Decoration.node(at, at + child.nodeSize, {
              ...extra,
              ...(cls ? { class: cls } : {}),
              'data-placeholder': label(kind, key),
            }),
          )
          if (sk && SCREEN_SPECS[sk].photo === key)
            decos.push(
              Decoration.widget(
                at + 1,
                () => photoWidget(at, String(child.attrs.src ?? ''), String(child.textContent)),
                {
                  key: `photo-${at}-${String(child.attrs.src)}-${who}`,
                  side: -1,
                  ignoreSelection: true,
                  stopEvent: () => true,
                },
              ),
            )
        })
        return false
      })
      return DecorationSet.create(doc, decos)
    }

    /** Saves dropped or chosen files through the editor's images, and uses the first. */
    async function takePicture(view: typeof editor.view, pos: number, files: File[]) {
      const image = editor.extensionManager.extensions.find((e) => e.name === 'image')
      const upload = image?.options.upload as ((f: File[]) => Promise<{ src?: string }[]>) | null
      if (!upload || !view.editable) return
      const [first] = await upload(files.slice(0, 1))
      if (first?.src) setPicture(view, pos, first.src)
    }

    function setPicture(view: typeof editor.view, pos: number, src: string) {
      const node = view.state.doc.nodeAt(pos)
      if (node?.type.name !== 'screenField') return
      view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, src }))
    }

    /** The picture above a photo's words, and what can be done with it. */
    function photoWidget(pos: number, src: string, alt: string) {
      const view = editor.view
      const box = document.createElement('div')
      box.className = `sf-photo${src ? ' sf-has' : ''}`
      box.contentEditable = 'false'
      box.dataset.pos = String(pos)
      box.dataset.drop = labels.photo.drop
      if (src) {
        const img = document.createElement('img')
        img.alt = alt
        img.draggable = false
        const image = editor.extensionManager.extensions.find((e) => e.name === 'image')
        const resolve = image?.options.resolve as
          ((s: string) => Promise<string | null> | string | null) | undefined
        void Promise.resolve(resolve?.(src) ?? null).then((url) => {
          if (url) img.src = url
          else box.classList.add('sf-missing')
        })
        box.append(img)
      }
      const tools = document.createElement('div')
      tools.className = 'sf-tools'
      const button = (text: string, run: () => void, cls = '') => {
        const b = document.createElement('button')
        b.type = 'button'
        b.textContent = text
        if (cls) b.className = cls
        b.addEventListener('mousedown', (e) => e.preventDefault())
        b.addEventListener('click', (e) => {
          e.preventDefault()
          if (view.editable) run()
        })
        tools.append(b)
        return b
      }
      const picker = document.createElement('input')
      picker.type = 'file'
      picker.accept = 'image/*'
      picker.hidden = true
      picker.addEventListener('change', () => {
        const files = [...(picker.files ?? [])]
        if (files.length) void takePicture(view, pos, files)
      })
      box.append(picker)
      button(src ? labels.photo.replace : labels.photo.choose, () => picker.click())
      if (opts.create) {
        const make = opts.create
        button(labels.photo.create, () => {
          void make(view.state.doc.nodeAt(pos)?.textContent ?? alt).then((p) => {
            if (p) setPicture(view, pos, p)
          })
        })
      }
      // The portrait of the character the screen is about: a post's name, a profile's.
      if (opts.portraits) {
        const screen = view.state.doc.resolve(pos).parent
        let name = ''
        screen.forEach((c) => {
          if (!name && c.attrs.key === 'name') name = c.textContent.trim()
        })
        const who = name ? opts.portraits.has(name) : null
        const take = opts.portraits.take
        if (who)
          button(labels.photo.portrait.replace('{name}', who), () => {
            void take(name).then((p) => {
              if (p) setPicture(view, pos, p)
            })
          })
      }
      if (src) button(labels.photo.remove, () => setPicture(view, pos, ''), 'sf-remove')
      box.append(tools)
      return box
    }
  },
})

/** Whether a node is a story screen. */
export const isScreen = (n: { type: { name: string } }) => n.type.name === 'screen'

export { SCREEN_KINDS, screenKind, type ScreenKind }
