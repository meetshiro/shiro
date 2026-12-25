import type { TypstRequest } from './typst.worker'

type Req = TypstRequest extends infer R ? (R extends { id: number } ? Omit<R, 'id'> : never) : never

let worker: Worker | null = null
let next = 0
const waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()

function send(req: Req): Promise<unknown> {
  if (!worker) {
    worker = new Worker(new URL('./typst.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
      const w = waiting.get(e.data.id)
      waiting.delete(e.data.id)
      if (e.data.error) w?.reject(new Error(e.data.error))
      else w?.resolve(e.data.result)
    }
  }
  const id = next++
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    worker!.postMessage({ ...req, id })
  })
}

/** Compiles Typst source, with the files it refers to, to a PDF file's bytes. */
export async function typstPdf(
  source: string,
  files: Record<string, Uint8Array> = {},
  fonts: Uint8Array[] = [],
): Promise<Uint8Array> {
  return (await send({ type: 'pdf', source, files, fonts })) as Uint8Array
}

/** Lays out Typst source and returns one SVG string per page, for the preview. */
export async function typstPages(
  source: string,
  files: Record<string, Uint8Array> = {},
  fonts: Uint8Array[] = [],
): Promise<{ svg: string; width: number; height: number }[]> {
  const doc = (await send({ type: 'svg', source, files, fonts })) as string
  return splitPages(doc)
}

/** The renderer draws every page in one SVG, stacked; the preview shows them one by one. */
export function splitPages(doc: string): { svg: string; width: number; height: number }[] {
  // The renderer's SVG is not always well-formed XML (bare ampersands in text), so it is read the
  // way a browser reads inline SVG in a page.
  const parsed = new DOMParser().parseFromString(`<!doctype html><body>${doc}`, 'text/html')
  const root = parsed.querySelector('svg')
  if (!root) return []
  const pages = [...root.querySelectorAll(':scope > g.typst-page, g.typst-page')]
  // Glyph and clip definitions are shared; the renderer's style sheet and script are for its own
  // viewer and would leak into the page (it sets `svg { fill: none }` globally).
  const shared = [...root.children].filter(
    (c) => !c.classList.contains('typst-page') && !/^(style|script)$/i.test(c.tagName),
  )
  const ser = new XMLSerializer()
  const head = shared.map((c) => ser.serializeToString(c)).join('')
  return pages.map((g) => {
    const width = Number(g.getAttribute('data-page-width') ?? root.getAttribute('data-width') ?? 0)
    const height = Number(g.getAttribute('data-page-height') ?? 0)
    const clone = g.cloneNode(true) as Element
    clone.removeAttribute('transform')
    // The invisible text layer is for selecting text in the renderer's viewer; drawn here, it
    // would print every line twice.
    for (const el of clone.querySelectorAll('foreignObject, .tsel')) el.remove()
    return {
      width,
      height,
      svg: `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${head}${ser.serializeToString(clone)}</svg>`,
    }
  })
}
