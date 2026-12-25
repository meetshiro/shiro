// The entries' pictures, bundled with the app so the pile shows them offline and on a desktop whose
// page may load nothing from the web.
import type { ProductUpdate } from './updates'

const FILES = import.meta.glob<string>('../assets/whats-new/*', {
  eager: true,
  import: 'default',
})

export function pictureOf(u: ProductUpdate): string | undefined {
  return FILES[`../assets/whats-new/${u.picture}`]
}
