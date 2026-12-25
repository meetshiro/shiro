// The Far waters nook's thumbnails: the real scene, painted small once (studio/far-waters/
// thumbs.mjs) and shipped as pictures, so the chooser and the panel show each place without
// loading the 3D code.
const files = import.meta.glob<string>('../assets/focus/far-waters/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
})

/** A backdrop's picture, by day or by night (the Ink theme). */
export function watersThumb(scene: string, dark: boolean): string | null {
  return files[`../assets/focus/far-waters/${scene}-${dark ? 'night' : 'day'}.webp`] ?? null
}
