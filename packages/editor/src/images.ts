import type { ImageAttrs, ImagePlacement } from '@shiro/core'
import { mergeAttributes, Node } from '@tiptap/core'
import type { Node as PMNodeType } from '@tiptap/pm/model'
import { NodeSelection, Plugin, PluginKey, Selection, type EditorState } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'

/**
 * Images in the text. An image is one block holding its path in the project, alt text, caption,
 * width and placement; the scene's file keeps it as Markdown (`![alt](path "caption"){width=50%}`),
 * which compile carries into the EPUB, the print PDF and Word. The file itself is saved by the
 * host (`upload`), and shown through a URL the host gives (`resolve`).
 */
export interface ImageOptions {
  /** A URL that shows the file at `src`, a path in the project; null when it cannot be read. */
  resolve: (src: string) => Promise<string | null> | string | null
  /** An image to edit: a click on it, Enter on it, or one just inserted. */
  onOpen: (pos: number) => void
  /** Image files pasted or dropped in the text, saved to the project. Null: not taken. */
  upload: ((files: File[]) => Promise<Partial<ImageAttrs>[]>) | null
  /**
   * An image pasted or dropped from a web page (an `https:` or `data:` address): saved to the
   * project, it comes back with its path there. Null: kept as a link, which compile leaves out.
   */
  download: ((src: string) => Promise<Partial<ImageAttrs> | null>) | null
  /** What shows in place of a file that cannot be read. */
  missing: (src: string) => string
  /** The badge on an image that is not in the text: a page of its own, a spread, a heading. */
  badge: (placement: ImagePlacement) => string
}

export interface ImageView extends ImageAttrs {
  pos: number
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    image: {
      /** Images at the selection, the first one selected and opened. */
      insertImages: (images: Partial<ImageAttrs>[]) => ReturnType
      /** Changes the image at `pos`. */
      updateImage: (pos: number, attrs: Partial<ImageAttrs>) => ReturnType
    }
  }
}

/**
 * An image just inserted, to open: where it is, and a count that changes with each insert. It is
 * mapped through the transactions other plugins append, so it survives until the view sees it.
 */
interface ImageState {
  open: number | null
  seq: number
}

export const imageKey = new PluginKey<ImageState>('shiroImages')

const attrsOf = (node: PMNodeType, pos: number): ImageView => ({
  pos,
  src: String(node.attrs.src ?? ''),
  alt: String(node.attrs.alt ?? ''),
  caption: String(node.attrs.caption ?? ''),
  width: Number(node.attrs.width ?? 100),
  placement: (node.attrs.placement as ImagePlacement) ?? 'inline',
})

/** The image at `pos`, if there is one. */
export function imageAt(state: EditorState, pos: number): ImageView | null {
  const node = state.doc.nodeAt(pos)
  return node?.type.name === 'image' ? attrsOf(node, pos) : null
}

/** Every image in the text, in reading order. */
export function sceneImages(doc: PMNodeType): ImageView[] {
  const out: ImageView[] = []
  doc.descendants((node, pos) => {
    if (node.type.name === 'image') out.push(attrsOf(node, pos))
    return node.type.name !== 'image' && !node.isTextblock
  })
  return out
}

/** Removes an image from the text; its file stays in the project. */
export function removeImage(view: EditorView, pos: number): boolean {
  const node = view.state.doc.nodeAt(pos)
  if (node?.type.name !== 'image') return false
  view.dispatch(view.state.tr.delete(pos, pos + node.nodeSize))
  return true
}

/** An image that is not in the project: on the web, or carried in its address. */
export const isWebImage = (src: string) => /^(https?|data):/i.test(src)

/** Image files in a paste or a drop. */
export function imageFiles(data: DataTransfer | null): File[] {
  return [...(data?.files ?? [])].filter((f) => f.type.startsWith('image/'))
}

const IMAGE_DEFAULTS: ImageAttrs = {
  src: '',
  alt: '',
  caption: '',
  width: 100,
  placement: 'inline',
}

export const ManuscriptImage = Node.create<ImageOptions>({
  name: 'image',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addOptions() {
    return {
      resolve: () => null,
      onOpen: () => {},
      upload: null,
      download: null,
      missing: (src) => src,
      badge: (p) => p,
    }
  },

  addAttributes() {
    const data = (name: keyof ImageAttrs, fallback: string | number) => ({
      default: fallback,
      parseHTML: (el: HTMLElement) => {
        // A figure copied from a scene, or an `img` pasted from a web page.
        const v =
          el.getAttribute(`data-${name}`) ??
          (name === 'src' || name === 'alt' ? el.getAttribute(name) : null) ??
          fallback
        return typeof fallback === 'number' ? Number(v) || fallback : v
      },
      renderHTML: (a: Record<string, unknown>) => ({ [`data-${name}`]: String(a[name]) }),
    })
    return {
      src: data('src', ''),
      alt: data('alt', ''),
      caption: data('caption', ''),
      width: data('width', 100),
      placement: data('placement', 'inline'),
      // The text of the notes the caption calls (`[^1]`), by id: the scene's file keeps them as
      // footnotes like any other.
      notes: {
        default: {},
        parseHTML: (el: HTMLElement) => {
          try {
            return JSON.parse(el.getAttribute('data-notes') ?? '{}') as Record<string, string>
          } catch {
            return {}
          }
        },
        renderHTML: (a: Record<string, unknown>) => ({
          'data-notes': JSON.stringify(a.notes ?? {}),
        }),
      },
    }
  },

  // Copied between scenes, an image keeps its attributes. Images pasted from a web page come in
  // with their address, and are saved to the project (`download`).
  parseHTML() {
    return [
      { tag: 'figure[data-src]' },
      {
        tag: 'img[src]',
        getAttrs: (el) => {
          const src = (el as HTMLElement).getAttribute('src') ?? ''
          return isWebImage(src)
            ? { src, alt: (el as HTMLElement).getAttribute('alt') ?? '' }
            : false
        },
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return ['figure', mergeAttributes(HTMLAttributes, { class: 'manuscript-image' })]
  },

  renderText() {
    return ''
  },

  addNodeView() {
    const opts = this.options
    return ({ node: first }) => {
      let node = first
      const dom = document.createElement('figure')
      dom.className = 'manuscript-image'
      const frame = document.createElement('div')
      frame.className = 'image-frame'
      const caption = document.createElement('figcaption')
      const badge = document.createElement('span')
      badge.className = 'image-badge'
      badge.setAttribute('aria-hidden', 'true')
      dom.append(badge, frame, caption)
      let shown = ''
      const render = () => {
        const a = attrsOf(node, 0)
        dom.dataset.placement = a.placement
        const whole = a.placement === 'page' || a.placement === 'spread'
        frame.style.width = whole ? '100%' : `${a.width}%`
        // The caption as it reads: no Markdown marks, no note calls.
        caption.textContent = a.caption
          .replace(/\[\^[^\]\s]+\]/g, '')
          .replace(/\\(.)/g, '$1')
          .replace(/[*_]/g, '')
        caption.hidden = !a.caption
        badge.textContent = a.placement === 'inline' ? '' : opts.badge(a.placement)
        badge.hidden = a.placement === 'inline'
        const img = frame.querySelector('img')
        if (img) img.alt = a.alt
        if (shown === a.src) return
        shown = a.src
        const src = a.src
        const show = (url: string | null) => {
          if (shown !== src) return
          if (url) {
            const el = document.createElement('img')
            el.src = url
            el.alt = attrsOf(node, 0).alt
            el.draggable = false
            frame.replaceChildren(el)
          } else {
            const el = document.createElement('div')
            el.className = 'image-missing'
            el.textContent = opts.missing(src)
            frame.replaceChildren(el)
          }
        }
        const url = opts.resolve(src)
        if (url instanceof Promise) url.then(show, () => show(null))
        else show(url)
      }
      render()
      return {
        dom,
        update(next) {
          if (next.type !== node.type) return false
          node = next
          render()
          return true
        },
        ignoreMutation: () => true,
      }
    }
  },

  addCommands() {
    return {
      insertImages:
        (list) =>
        ({ state, dispatch }) => {
          const type = state.schema.nodes.image
          if (!type || !list.length) return false
          if (dispatch) {
            const nodes = list.map((a) => type.create({ ...IMAGE_DEFAULTS, ...a }))
            const tr = state.tr
            // Where the first image went: the start of the first change its insert made.
            let start = -1
            nodes.forEach((n, i) => {
              const steps = tr.steps.length
              tr.replaceSelectionWith(n, false)
              if (i === 0)
                for (const map of tr.mapping.maps.slice(steps))
                  map.forEach((_from, _to, newFrom) => {
                    if (start < 0) start = newFrom
                  })
            })
            let at = -1
            if (start >= 0)
              tr.doc.nodesBetween(start, tr.doc.content.size, (n, pos) => {
                if (at < 0 && n.type === type) at = pos
                return at < 0
              })
            if (at >= 0) tr.setSelection(NodeSelection.create(tr.doc, at))
            dispatch(tr.setMeta(imageKey, { open: at >= 0 ? at : null }).scrollIntoView())
          }
          return true
        },
      updateImage:
        (pos, attrs) =>
        ({ state, dispatch }) => {
          const node = state.doc.nodeAt(pos)
          if (node?.type.name !== 'image') return false
          if (dispatch)
            dispatch(state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs }))
          return true
        },
    }
  },

  addProseMirrorPlugins() {
    const opts = this.options
    const editor = this.editor
    let seen = 0
    /** Web images just pasted or dropped, to save to the project. */
    const pending = new Set<string>()
    const fetchPending = (view: EditorView) => {
      if (!opts.download || !pending.size) return
      const here = new Set(sceneImages(view.state.doc).map((i) => i.src))
      for (const src of [...pending]) {
        pending.delete(src)
        if (!here.has(src)) continue
        void opts.download(src).then((made) => {
          if (!made?.src || view.isDestroyed) return
          const tr = view.state.tr
          for (const i of sceneImages(view.state.doc))
            if (i.src === src)
              tr.setNodeMarkup(i.pos, undefined, {
                ...view.state.doc.nodeAt(i.pos)!.attrs,
                ...made,
                alt: i.alt || made.alt || '',
              })
          if (tr.docChanged) view.dispatch(tr)
        })
      }
    }
    /** Saves the files, then puts the images where they were pasted or dropped. */
    const take = (view: EditorView, files: File[], at?: number) => {
      if (!opts.upload || !files.length || !view.editable) return false
      void opts.upload(files).then((list) => {
        if (!list.length || view.isDestroyed) return
        if (at !== undefined) {
          const pos = Math.min(at, view.state.doc.content.size)
          view.dispatch(view.state.tr.setSelection(Selection.near(view.state.doc.resolve(pos))))
        }
        editor.commands.insertImages(list)
      })
      return true
    }
    return [
      new Plugin<ImageState>({
        key: imageKey,
        state: {
          init: () => ({ open: null, seq: 0 }),
          apply(tr, old) {
            const meta = tr.getMeta(imageKey) as { open: number | null } | undefined
            if (meta) return { open: meta.open, seq: old.seq + 1 }
            if (old.open === null || !tr.docChanged) return old
            return { ...old, open: tr.mapping.map(old.open) }
          },
        },
        props: {
          transformPasted(slice) {
            if (opts.download)
              slice.content.descendants((n) => {
                if (n.type.name === 'image' && isWebImage(String(n.attrs.src)))
                  pending.add(n.attrs.src)
              })
            return slice
          },
          handleClickOn(_view, _pos, node, nodePos, event) {
            if (node.type.name !== 'image' || event.detail > 1) return false
            opts.onOpen(nodePos)
            return false
          },
          handleKeyDown(view, e) {
            const sel = view.state.selection
            if (
              e.key !== 'Enter' ||
              !(sel instanceof NodeSelection) ||
              sel.node.type.name !== 'image'
            )
              return false
            opts.onOpen(sel.from)
            return true
          },
          handlePaste(view, e) {
            const files = imageFiles(e.clipboardData)
            if (!files.length || !opts.upload) return false
            e.preventDefault()
            return take(view, files)
          },
          handleDrop(view, e, _slice, moved) {
            if (moved) return false
            const files = imageFiles((e as DragEvent).dataTransfer)
            if (!files.length || !opts.upload) return false
            e.preventDefault()
            const at = view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos
            return take(view, files, at)
          },
        },
        view: () => ({
          update(view) {
            fetchPending(view)
            const st = imageKey.getState(view.state)
            if (!st || st.seq === seen) return
            seen = st.seq
            if (st.open !== null) opts.onOpen(st.open)
          },
        }),
      }),
    ]
  },
})
