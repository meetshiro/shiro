type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs')

let lib: Promise<PdfJs> | null = null

/**
 * PDF.js, loaded the first time a PDF is shown. The legacy build carries what older webviews lack
 * (WebKitGTK, older macOS), where a PDF in a frame would not show at all.
 */
export function pdfjs(): Promise<PdfJs> {
  lib ??= import('pdfjs-dist/legacy/build/pdf.mjs').then((m) => {
    m.GlobalWorkerOptions.workerPort = new Worker(new URL('./worker.ts', import.meta.url), {
      type: 'module',
    })
    return m
  })
  return lib
}

/** Starts reading a PDF from its bytes; the task's `destroy` lets the document go. */
export async function openPdf(data: Uint8Array) {
  const m = await pdfjs()
  // PDF.js takes the buffer over; a copy leaves the caller's bytes usable.
  return m.getDocument({ data: data.slice(), enableXfa: false })
}

/** What a PDF says about itself: its title and author, and a DOI printed on its first pages. */
export async function pdfDetails(
  data: Uint8Array,
): Promise<{ title?: string; author?: string; doi?: string; pages: number }> {
  const task = await openPdf(data)
  try {
    const d = await task.promise
    const meta = await d.getMetadata().catch(() => null)
    const info = (meta?.info ?? {}) as { Title?: unknown; Author?: unknown }
    let text = ''
    for (let i = 1; i <= Math.min(2, d.numPages); i++) {
      const c = await (await d.getPage(i)).getTextContent()
      text += ` ${c.items.map((x) => ('str' in x ? x.str : '')).join(' ')}`
    }
    const doi = /\b(10\.\d{4,9}\/[^\s"<>]+)/i.exec(text)?.[1]?.replace(/[.,;)]+$/, '')
    const str = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : undefined)
    return {
      pages: d.numPages,
      ...(str(info.Title) ? { title: str(info.Title) } : {}),
      ...(str(info.Author) ? { author: str(info.Author) } : {}),
      ...(doi ? { doi } : {}),
    }
  } finally {
    void task.destroy()
  }
}
