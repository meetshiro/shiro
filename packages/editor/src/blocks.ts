import {
  INDENT,
  keepsIndent,
  messageSides,
  specialFamily,
  TEXT_STYLES,
  textStyle,
  type SpecialFamily,
  type TextStyle,
} from '@shiro/core'
import { Extension, InputRule, mergeAttributes, Node } from '@tiptap/core'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import type { Node as PMNodeType } from '@tiptap/pm/model'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { isInTable, selectedRect } from '@tiptap/pm/tables'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { messageSender, type PMNode } from './markdown'
import { slashMenuKey } from './slash'
import { docToScript, scriptSlice } from './script'

/**
 * Special text blocks in the scene editor: callouts, verse, letters, text messages and quotes
 * with an attribution, all one `callout` node with a `kind`. The scene's file keeps them as block
 * quotes whose first line names the kind (`> [!verse]`); see `@shiro/core`'s compile.
 */

/** The kinds the editor offers, in the order of its menu. */
export const BLOCK_KINDS = [
  'note',
  'tip',
  'warning',
  'verse',
  'letter',
  'texts',
  'quote',
  'script',
] as const

export interface SpecialBlockLabels {
  /** The kind menu's accessible name. */
  kind: string
  /** Each kind's name in the menu. */
  kinds: Record<string, string>
  /** The title field's placeholder and name, by family (callout title, phone owner, attribution). */
  title: Partial<Record<SpecialFamily, string>>
  /** Text messages: the buttons under a conversation, and the sender menu. */
  texts?: {
    /** Before the senders' buttons: "New message from". */
    add: string
    /** The button for a sender not in the conversation yet. */
    someone: string
    /** The name field's placeholder. */
    name: string
    /** A message's sender, on hover: "Sent by {name}. Click to change". */
    change: string
    /** The phone owner's mark in the menu: "their phone". */
    owner: string
    /** The look menu's name ("Look"), and each look's name. */
    look: string
    looks?: Partial<Record<TextStyle, string>>
  }
}

export interface SpecialBlockOptions {
  labels: SpecialBlockLabels
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      /** Wraps the selected blocks in a block of this kind, or changes the kind of the one here. */
      setSpecialBlock: (kind: string) => ReturnType
      /** Takes the blocks out of the special block around the selection. */
      unsetSpecialBlock: () => ReturnType
      /** In verse or a letter, indents (1) or outdents (-1) the lines the selection touches. */
      indentLine: (dir: 1 | -1) => ReturnType
    }
    shiroTable: {
      /** Aligns the columns the selection is in; null leaves them to the default. */
      setColumnAlign: (align: ColumnAlign) => ReturnType
    }
  }
}

export type ColumnAlign = 'left' | 'center' | 'right' | null

/** One step of a line's indent, in no-break spaces. */
const INDENT_STEP = 4

const DEFAULT_LABELS: SpecialBlockLabels = {
  kind: 'Kind of block',
  kinds: {
    note: 'Note',
    tip: 'Tip',
    warning: 'Warning',
    verse: 'Verse',
    letter: 'Letter',
    texts: 'Text messages',
    quote: 'Quote',
    script: 'Script',
  },
  title: { callout: 'Title', texts: 'Whose phone', quote: 'Attribution' },
  texts: {
    add: 'New message from',
    someone: 'Someone else',
    name: 'Name',
    change: 'Sent by {name}. Click to change',
    owner: 'their phone',
    look: 'Look',
    looks: {
      bubbles: 'Blue bubbles',
      cards: 'Soft cards',
      gradient: 'Gradient chat',
      green: 'Green chat',
    },
  },
}

/** The special block around a position, with its position, or null. */
export function specialBlockAt(
  doc: PMNodeType,
  pos: number,
): { node: PMNodeType; pos: number } | null {
  const $pos = doc.resolve(pos)
  for (let d = $pos.depth; d > 0; d--)
    if ($pos.node(d).type.name === 'callout') return { node: $pos.node(d), pos: $pos.before(d) }
  return null
}

export const SpecialBlock = Node.create<SpecialBlockOptions>({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addOptions() {
    return { labels: DEFAULT_LABELS }
  },

  addAttributes() {
    return {
      kind: {
        default: 'note',
        parseHTML: (el) => el.getAttribute('data-callout') ?? 'note',
        renderHTML: (a) => ({ 'data-callout': a.kind }),
      },
      title: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-title') ?? '',
        renderHTML: (a) => (a.title ? { 'data-title': a.title } : {}),
      },
      /** Obsidian's callout metadata (`[!texts|green]`): a conversation's look, kept for any kind. */
      style: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-look') ?? '',
        renderHTML: (a) => (a.style ? { 'data-look': a.style } : {}),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-callout]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { class: 'callout' }), 0]
  },

  addCommands() {
    return {
      setSpecialBlock:
        (kind) =>
        ({ state, commands, tr, dispatch }) => {
          const here = specialBlockAt(state.doc, state.selection.from)
          if (!here) return commands.wrapIn(this.name, { kind })
          if (dispatch) tr.setNodeMarkup(here.pos, undefined, { ...here.node.attrs, kind })
          return true
        },
      unsetSpecialBlock:
        () =>
        ({ commands }) =>
          commands.lift(this.name),
      indentLine:
        (dir) =>
        ({ state, tr, dispatch }) => {
          const { $from, to } = state.selection
          const box = $from.depth > 1 ? $from.node($from.depth - 1) : null
          if (
            !$from.parent.isTextblock ||
            box?.type.name !== this.name ||
            !keepsIndent(String(box.attrs.kind))
          )
            return false
          // Each line of the paragraph starts at its start or after a line break.
          const start = $from.start()
          const end = Math.min(to, $from.end())
          const lines: { from: number; to: number }[] = [{ from: start, to: $from.end() }]
          $from.parent.forEach((child, offset) => {
            if (child.type.name !== 'hardBreak') return
            lines[lines.length - 1]!.to = start + offset
            lines.push({ from: start + offset + 1, to: $from.end() })
          })
          const touched = lines.filter((l) => l.from <= end && l.to >= $from.pos)
          if (!dispatch) return true
          for (const line of touched.reverse()) {
            if (dir > 0) {
              tr.insert(line.from, state.schema.text(INDENT.repeat(INDENT_STEP)))
              continue
            }
            const lead = /^[ \t\u00a0]*/.exec(state.doc.textBetween(line.from, line.to))![0]
            const n = Math.min(lead.length, INDENT_STEP)
            if (n) tr.delete(line.from, line.from + n)
          }
          return true
        },
    }
  },

  addKeyboardShortcuts() {
    // Only in verse and letters; elsewhere Tab keeps its usual meaning.
    return {
      Tab: ({ editor }) => !slashMenuKey.getState(editor.state) && editor.commands.indentLine(1),
      'Shift-Tab': ({ editor }) =>
        !slashMenuKey.getState(editor.state) && editor.commands.indentLine(-1),
    }
  },

  addInputRules() {
    // In text messages, "Maya: " at the start of a message names its sender, in bold.
    return [
      new InputRule({
        find: /^([^:\n*]{1,40}?)\s?:\s$/,
        handler: ({ state, range }) => {
          const $from = state.doc.resolve(range.from)
          const box = $from.depth > 1 ? $from.node($from.depth - 1) : null
          const bold = state.schema.marks.bold
          if (
            !bold ||
            box?.type.name !== this.name ||
            specialFamily(String(box.attrs.kind)) !== 'texts' ||
            $from.parentOffset !== 0 ||
            state.doc.rangeHasMark(range.from, range.to, bold)
          )
            return null
          // The space just typed may already be in the text; it stays out of the bold.
          const typed = /\s/.test(state.doc.textBetween(range.to - 1, range.to))
          state.tr.addMark(range.from, typed ? range.to - 1 : range.to, bold.create())
          if (!typed) state.tr.insert(range.to, state.schema.text(' '))
          state.tr.removeStoredMark(bold)
        },
      }),
    ]
  },

  addNodeView() {
    const labels = this.options.labels
    return ({ node, getPos, editor }) => {
      let current = node
      const dom = document.createElement('div')
      dom.className = 'callout'
      const head = document.createElement('div')
      head.className = 'callout-head'
      head.contentEditable = 'false'
      const select = document.createElement('select')
      select.className = 'callout-kind'
      select.setAttribute('aria-label', labels.kind)
      const title = document.createElement('input')
      title.type = 'text'
      title.className = 'callout-title'
      title.spellcheck = true
      const foot = document.createElement('div')
      foot.className = 'callout-foot'
      foot.contentEditable = 'false'
      const body = document.createElement('div')
      body.className = 'callout-body'
      // A conversation's look: blue bubbles, soft cards, a gradient chat, a green chat.
      const look = document.createElement('select')
      look.className = 'callout-kind callout-look'
      look.addEventListener('change', () =>
        setAttrs({ style: look.value === 'bubbles' ? '' : look.value }),
      )
      look.addEventListener('mousedown', (e) => {
        if (!editor.isEditable) e.preventDefault()
      })
      head.append(select)
      dom.append(head, body, foot)

      const setAttrs = (attrs: Record<string, unknown>) => {
        const pos = getPos()
        if (typeof pos !== 'number' || !editor.isEditable) return
        editor.view.dispatch(
          editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, ...attrs }),
        )
      }
      const toText = (at: 'start' | 'end') => {
        const pos = getPos()
        if (typeof pos !== 'number') return
        const inside = at === 'start' ? pos + 1 : pos + current.nodeSize - 1
        const sel = TextSelection.near(editor.state.doc.resolve(inside), at === 'start' ? 1 : -1)
        editor.view.dispatch(editor.state.tr.setSelection(sel))
        editor.view.focus()
      }
      select.addEventListener('change', () => {
        const pos = getPos()
        const kind = select.value
        if (typeof pos !== 'number' || !editor.isEditable) return
        const tr = editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, kind })
        // Into a script passage: one paragraph a line, as Fountain is written.
        if (
          specialFamily(kind) === 'script' &&
          specialFamily(String(current.attrs.kind)) !== 'script'
        ) {
          const text = docToScript(current.toJSON() as PMNode)
          tr.replaceWith(pos + 1, pos + current.nodeSize - 1, scriptSlice(editor.schema, text))
        }
        editor.view.dispatch(tr)
      })
      select.addEventListener('mousedown', (e) => {
        if (!editor.isEditable) e.preventDefault()
      })
      title.addEventListener('input', () => setAttrs({ title: title.value }))
      title.addEventListener('focus', () => (title.readOnly = !editor.isEditable))
      title.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === 'Escape' || (e.key === 'ArrowDown' && !e.shiftKey)) {
          e.preventDefault()
          toText(specialFamily(String(current.attrs.kind)) === 'quote' ? 'end' : 'start')
        }
      })

      // Under a conversation: a button per sender, each adding a message from them.
      const words = { ...DEFAULT_LABELS.texts!, ...labels.texts }
      const renderSenders = () => {
        let row = foot.querySelector<HTMLElement>('.msg-add')
        if (!row) {
          row = document.createElement('div')
          row.className = 'msg-add'
          foot.append(row)
        }
        const owner = String(current.attrs.title ?? '').trim()
        const names = conversationSenders(current, owner)
        const key = JSON.stringify([names, owner, words])
        if (row.dataset.key === key) return
        row.dataset.key = key
        const lead = document.createElement('span')
        lead.className = 'msg-add-label'
        lead.textContent = words.add
        const add = (name: string) => {
          const pos = getPos()
          if (typeof pos === 'number' && editor.isEditable) addMessage(editor.view, pos, name)
        }
        const buttons = names.map((n) => {
          const b = document.createElement('button')
          b.type = 'button'
          b.className = `msg-add-who${owner && n.toLocaleLowerCase() === owner.toLocaleLowerCase() ? ' me' : ''}`
          b.textContent = n
          b.addEventListener('mousedown', (e) => e.preventDefault())
          b.addEventListener('click', () => add(n))
          return b
        })
        const other = document.createElement('button')
        other.type = 'button'
        other.className = 'msg-add-other'
        other.textContent = `+ ${words.someone}`
        other.addEventListener('mousedown', (e) => e.preventDefault())
        other.addEventListener('click', () => {
          const input = document.createElement('input')
          input.type = 'text'
          input.className = 'msg-add-name'
          input.placeholder = words.name
          input.setAttribute('aria-label', words.name)
          other.replaceWith(input)
          input.focus()
          input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && input.value.trim()) {
              e.preventDefault()
              add(input.value.trim())
            } else if (e.key === 'Escape') {
              e.preventDefault()
              input.replaceWith(other)
            }
          })
          input.addEventListener('blur', () => input.isConnected && input.replaceWith(other))
        })
        row.replaceChildren(lead, ...buttons, other)
      }

      const render = () => {
        const kind = String(current.attrs.kind || 'note')
        const family = specialFamily(kind)
        dom.dataset.kind = kind
        dom.dataset.family = family
        const kinds = [...BLOCK_KINDS, ...(BLOCK_KINDS.includes(kind as never) ? [] : [kind])]
        if ([...select.options].map((o) => o.value).join() !== kinds.join())
          select.replaceChildren(
            ...kinds.map((k) => {
              const o = document.createElement('option')
              o.value = k
              o.textContent = labels.kinds[k] ?? k
              return o
            }),
          )
        select.value = kind
        const label = labels.title[family]
        // The title sits above the text; a quote's attribution sits under it.
        if (!label) title.remove()
        else (family === 'quote' ? foot : head).append(title)
        foot.hidden = family !== 'quote' && !(family === 'texts' && editor.isEditable)
        if (family === 'texts') renderSenders()
        else foot.querySelector('.msg-add')?.remove()
        if (family === 'texts') {
          const style = textStyle(String(current.attrs.style ?? ''))
          dom.dataset.look = style
          if (!look.options.length) {
            look.setAttribute('aria-label', words.look)
            look.replaceChildren(
              ...TEXT_STYLES.map((s) => {
                const o = document.createElement('option')
                o.value = s
                o.textContent = words.looks?.[s] ?? s
                return o
              }),
            )
          }
          look.value = style
          if (look.parentNode !== head) select.after(look)
        } else {
          delete dom.dataset.look
          look.remove()
        }
        if (label) {
          title.placeholder = label
          title.setAttribute('aria-label', label)
        }
        const value = String(current.attrs.title ?? '')
        if (title.value !== value && document.activeElement !== title) title.value = value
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
    return [messagesPlugin(this.name, { ...DEFAULT_LABELS.texts!, ...this.options.labels.texts })]
  },
})

export const messagesKey = new PluginKey<DecorationSet>('shiroMessages')

type TextsWords = NonNullable<SpecialBlockLabels['texts']>

/**
 * Where a message's sender ends (`**Maya:** `), as an offset in its paragraph; 0 with none. The
 * bold name and the colon, and the spaces after them.
 */
export function senderEnd(p: PMNodeType): number {
  let bold = 0
  let name = ''
  for (let i = 0; i < p.childCount; i++) {
    const c = p.child(i)
    if (!c.isText || !c.marks.some((m) => m.type.name === 'bold')) break
    bold += c.nodeSize
    name += c.text
  }
  if (!name.trim()) return 0
  const text = p.textContent
  if (/:\s*$/.test(name)) return bold + /^\s*/.exec(text.slice(bold))![0].length
  const colon = /^\s*:\s*/.exec(text.slice(bold))
  return colon ? bold + colon[0].length : 0
}

/** The senders of a conversation in the order they first speak, the phone's owner first. */
export function conversationSenders(node: PMNodeType, owner = ''): string[] {
  const out: string[] = []
  const add = (n: string | undefined) => {
    const v = n?.trim()
    if (v && !out.some((x) => x.toLocaleLowerCase() === v.toLocaleLowerCase())) out.push(v)
  }
  add(owner)
  node.forEach((c) => {
    if (c.type.name === 'paragraph') add(messageSender((c.toJSON() as PMNode).content))
  })
  return out
}

/** Gives the message at `pos` this sender (bold, before a colon), or none: it continues the last. */
export function setSender(view: EditorView, pos: number, name: string) {
  const p = view.state.doc.nodeAt(pos)
  const bold = view.state.schema.marks.bold
  if (!p || p.type.name !== 'paragraph' || !bold) return
  const end = senderEnd(p)
  const tr = view.state.tr
  const nodes = name.trim()
    ? [view.state.schema.text(`${name.trim()}:`, [bold.create()]), view.state.schema.text(' ')]
    : []
  tr.replaceWith(pos + 1, pos + 1 + end, nodes)
  view.dispatch(tr)
}

/** A new message from this sender at the end of the conversation at `pos`, the caret in it. */
export function addMessage(view: EditorView, pos: number, name: string) {
  const box = view.state.doc.nodeAt(pos)
  const { schema } = view.state
  const bold = schema.marks.bold
  if (!box || !bold) return
  const end = pos + box.nodeSize - 1
  const last = box.lastChild
  // An empty last message is used rather than left behind.
  const reuse = last?.type.name === 'paragraph' && !last.content.size
  const tr = view.state.tr
  const para = schema.nodes.paragraph!.create(null, [
    schema.text(`${name}:`, [bold.create()]),
    schema.text(' '),
  ])
  const at = reuse ? end - last!.nodeSize : end
  tr.replaceWith(at, reuse ? end : at, para)
  tr.setSelection(TextSelection.create(tr.doc, at + para.nodeSize - 1)).scrollIntoView()
  view.dispatch(tr)
  view.focus()
}

/** The menu that changes who sent a message: the conversation's senders, or a new name. */
function senderMenu(view: EditorView, anchor: HTMLElement, pos: number, words: TextsWords) {
  document.querySelector('.msg-menu')?.remove()
  const $pos = view.state.doc.resolve(pos)
  const box = $pos.parent
  const owner = String(box.attrs.title ?? '').trim()
  const menu = document.createElement('div')
  menu.className = 'msg-menu'
  menu.setAttribute('role', 'menu')
  const close = () => {
    menu.remove()
    document.removeEventListener('mousedown', outside, true)
  }
  const outside = (e: MouseEvent) => {
    if (!menu.contains(e.target as globalThis.Node)) close()
  }
  const pick = (name: string) => {
    close()
    setSender(view, pos, name)
    view.focus()
  }
  for (const n of conversationSenders(box, owner)) {
    const b = document.createElement('button')
    b.type = 'button'
    b.setAttribute('role', 'menuitem')
    b.textContent = n
    if (owner && n.toLocaleLowerCase() === owner.toLocaleLowerCase()) {
      const tag = document.createElement('span')
      tag.className = 'msg-menu-owner'
      tag.textContent = words.owner
      b.append(' ', tag)
    }
    b.addEventListener('mousedown', (e) => e.preventDefault())
    b.addEventListener('click', () => pick(n))
    menu.append(b)
  }
  const input = document.createElement('input')
  input.type = 'text'
  input.placeholder = words.someone
  input.setAttribute('aria-label', words.someone)
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && input.value.trim()) {
      e.preventDefault()
      pick(input.value.trim())
    } else if (e.key === 'Escape') {
      e.preventDefault()
      close()
      view.focus()
    }
  })
  menu.append(input)
  const r = anchor.getBoundingClientRect()
  menu.style.position = 'fixed'
  menu.style.left = `${Math.round(r.left)}px`
  menu.style.top = `${Math.round(r.bottom + 4)}px`
  document.body.append(menu)
  ;(menu.querySelector('button') ?? input).focus()
  document.addEventListener('mousedown', outside, true)
}

/**
 * Marks each message in a texts block: its side, and whether its sender's name shows above it.
 * The sender's name is a button that changes it; a message that continues the last shows who
 * sent it on hover, to change it too.
 */
function messagesPlugin(name: string, words: TextsWords) {
  const build = (doc: PMNodeType) => {
    const decos: Decoration[] = []
    doc.descendants((node, pos) => {
      if (node.type.name !== name) return true
      if (specialFamily(String(node.attrs.kind)) !== 'texts') return true
      const kids: { node: PMNodeType; pos: number }[] = []
      node.forEach((child, offset) => kids.push({ node: child, pos: pos + 1 + offset }))
      const sides = messageSides(
        kids.map((k) =>
          k.node.type.name === 'paragraph'
            ? messageSender((k.node.toJSON() as PMNode).content)
            : undefined,
        ),
        String(node.attrs.title ?? ''),
      )
      kids.forEach((k, i) => {
        const s = sides[i]!
        if (k.node.type.name === 'paragraph') {
          const end = senderEnd(k.node)
          const who = s.from ?? ''
          if (end)
            decos.push(
              Decoration.inline(k.pos + 1, k.pos + 1 + end, {
                class: 'msg-from',
                title: words.change.replace('{name}', who),
              }),
            )
          else
            decos.push(
              Decoration.widget(
                k.pos + 1,
                () => {
                  const g = document.createElement('span')
                  g.className = 'msg-ghost'
                  g.contentEditable = 'false'
                  g.textContent = who || '?'
                  g.title = words.change.replace('{name}', who || '?')
                  return g
                },
                { side: -1, ignoreSelection: true, key: `ghost-${who}` },
              ),
            )
        }
        decos.push(
          Decoration.node(k.pos, k.pos + k.node.nodeSize, {
            class: ['msg', s.me ? 'me' : '', s.head && s.from && !s.me ? 'head' : '']
              .filter(Boolean)
              .join(' '),
          }),
        )
      })
      return false
    })
    return DecorationSet.create(doc, decos)
  }
  return new Plugin<DecorationSet>({
    key: messagesKey,
    state: {
      init: (_, state) => build(state.doc),
      apply: (tr, old, _prev, state) => (tr.docChanged ? build(state.doc) : old),
    },
    props: {
      decorations: (state) => messagesKey.getState(state),
      handleDOMEvents: {
        mousedown: (view, e) => {
          const el = (e.target as HTMLElement | null)?.closest?.('.msg-from, .msg-ghost')
          if (!(el instanceof HTMLElement) || !view.editable) return false
          const inside = view.posAtDOM(el, 0)
          const $p = view.state.doc.resolve(inside)
          if ($p.parent.type.name !== 'paragraph') return false
          e.preventDefault()
          senderMenu(view, el, $p.before(), words)
          return true
        },
      },
    },
  })
}

// Pipe tables hold one paragraph per cell, and remember each column's alignment.
const align = {
  align: {
    default: null,
    parseHTML: (el: HTMLElement) => el.style.textAlign || null,
    renderHTML: (a: Record<string, unknown>) =>
      a.align ? { style: `text-align: ${String(a.align)}` } : {},
  },
}

/**
 * Column alignment, and Enter in a cell: a cell holds one paragraph (a pipe table cannot hold
 * more), so Enter starts a new line in it, saved as `<br>`.
 */
export const TableCommands = Extension.create({
  name: 'shiroTable',
  addCommands() {
    return {
      setColumnAlign:
        (value) =>
        ({ state, tr, dispatch }) => {
          if (!isInTable(state)) return false
          if (!dispatch) return true
          const rect = selectedRect(state)
          const seen = new Set<number>()
          for (let row = 0; row < rect.map.height; row++)
            for (let col = rect.left; col < rect.right; col++) {
              const pos = rect.tableStart + rect.map.map[row * rect.map.width + col]!
              const cell = tr.doc.nodeAt(pos)
              if (seen.has(pos) || !cell) continue
              seen.add(pos)
              tr.setNodeMarkup(pos, undefined, { ...cell.attrs, align: value })
            }
          return true
        },
    }
  },
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const { state } = editor
        const { selection } = state
        if (!(selection instanceof TextSelection) || slashMenuKey.getState(state)) return false
        const { $from } = selection
        const role = $from.depth > 1 ? $from.node($from.depth - 1).type.spec.tableRole : null
        if (role !== 'cell' && role !== 'header_cell') return false
        return editor.commands.setHardBreak()
      },
    }
  },
})

/** Tables as Markdown can hold them: a header row, then rows of single-paragraph cells. */
export const tableExtensions = [
  TableCommands,
  Table.configure({ resizable: false, HTMLAttributes: { class: 'table' } }),
  TableRow,
  TableHeader.extend({
    content: 'paragraph',
    addAttributes() {
      return { ...this.parent?.(), ...align }
    },
  }),
  TableCell.extend({
    content: 'paragraph',
    addAttributes() {
      return { ...this.parent?.(), ...align }
    },
  }),
]
