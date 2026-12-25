import { AIC_IIIF, NGA_IIIF, type Artwork } from './monet'

// The Monet nook's paintings ship inside the app (see monet.ts): each is decoded the first time its
// scene shows and kept for the rest of the session.

/** Where a work's picture was taken from: its museum's IIIF image, at the size the app ships. */
export function sourceUrl(w: Artwork): string {
  return w.museum === 'nga'
    ? `${NGA_IIIF}/${w.image}/full/2400,/0/default.jpg`
    : `${AIC_IIIF}/${w.image}/full/1686,/0/default.jpg`
}

const loading = new Map<string, Promise<ImageBitmap | null>>()

/** A work's picture, decoded from the file that ships in the app. */
export function loadPainting(w: Artwork): Promise<ImageBitmap | null> {
  const k = `${w.museum}:${w.id}`
  let p = loading.get(k)
  if (!p) {
    p = (async () => {
      const res = await fetch(w.file)
      if (!res.ok) return null
      return await createImageBitmap(await res.blob())
    })().catch(() => null)
    // A failure is forgotten, so the next showing tries again.
    void p.then((b) => {
      if (!b) loading.delete(k)
    })
    loading.set(k, p)
  }
  return p
}
