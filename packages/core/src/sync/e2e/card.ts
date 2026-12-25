import { aesFrom, b64, box, E2EOpenError, fromB64, fromUtf8, unbox, utf8 } from './bytes'
import type { BookKeys } from './keys'

/**
 * An encrypted book's card (docs/sync/e2e.md): what the Home list shows before the book is
 * opened. Shiro Cloud does not know an encrypted book's title, so each device writes this small
 * encrypted record on the project, and reads it once it is unlocked.
 */
export interface BookCard {
  title: string
  type?: string
  language?: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  words?: number
  penName?: string | null
  /**
   * The book the card was written for. Sealed with the rest, so Shiro Cloud cannot answer one
   * book's row with another's key and card (EE-22). Cards written before it have none.
   */
  project?: string
}

/** The card is another book's: Shiro Cloud answered this book with another one's key and card. */
export class E2ECardMismatchError extends E2EOpenError {
  constructor() {
    super('This card belongs to another book')
  }
}

const CARD = utf8('SHIROE2K1')
/** The largest card Shiro Cloud takes, encrypted and in base64. */
export const E2E_CARD_MAX = 8 * 1024

/**
 * A card is filled with spaces to the next multiple of this, so its length says nothing of the
 * title's, the pen name's, or how many digits the word count has.
 */
const PAD = 256

const key = (book: BookKeys) => aesFrom(book.hkdf, 'shiro-e2e/card')

export async function sealCard(book: BookKeys, card: BookCard, project?: string): Promise<string> {
  const plain = utf8(JSON.stringify(project ? { ...card, project } : card))
  const padded = new Uint8Array(Math.ceil(plain.length / PAD) * PAD).fill(0x20)
  padded.set(plain)
  return b64(await box(CARD, await key(book), padded))
}

/**
 * The card inside. With `project`, a card written for another book is refused
 * (E2ECardMismatchError); one written before cards named their book opens, without `project`.
 */
export async function openCard(
  book: BookKeys,
  sealed: string,
  project?: string,
): Promise<BookCard> {
  let blob: Uint8Array
  try {
    blob = fromB64(sealed)
  } catch {
    throw new E2EOpenError()
  }
  const c = JSON.parse(fromUtf8(await unbox(CARD, await key(book), blob))) as BookCard
  if (!c || typeof c.title !== 'string') throw new E2EOpenError()
  if (project && c.project !== undefined && c.project !== project) throw new E2ECardMismatchError()
  return c
}
