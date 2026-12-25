import {
  aesFrom,
  bitsFrom,
  box,
  concat,
  E2EOpenError,
  hkdfKey,
  random,
  startsWith,
  subtle,
  unbox,
  utf8,
} from './bytes'

/**
 * The keys of end-to-end encrypted books (docs/sync/e2e.md, Keys). Three levels:
 *
 * - the **account key**: 32 random bytes, made once per account on a device. Shiro Cloud holds it
 *   only wrapped, twice: by a key made from the writer's encryption passphrase (Argon2id), and
 *   by a key made from the recovery code they printed;
 * - a **book key** per encrypted book, 32 random bytes, held by Shiro Cloud wrapped by the
 *   account key;
 * - **sub-keys** of the book key, one per use (HKDF), made in memory.
 *
 * Nothing here is sent anywhere: the callers send the wraps, never a key or the passphrase.
 */

/** Shorter passphrases are refused: a stolen database lets anyone guess offline (passphrase.ts). */
export const E2E_PASSPHRASE_MIN = 12
/**
 * What one try at the passphrase costs: Argon2id (RFC 9106) over this much memory, this many
 * times. Whoever holds the wrap tries passphrases on their own machines, so a try must cost
 * what a graphics card has little of. With PBKDF2, which the first wraps used, a try costs time
 * only, and one card makes thousands a second. 64 MiB and three passes take about a fifth of a
 * second on a laptop, once for each device that is unlocked.
 */
export interface E2EKdfCost {
  /** Memory, in MiB. */
  memory: number
  passes: number
}
export const E2E_KDF: E2EKdfCost = { memory: 64, passes: 3 }
/** The least a wrap may say it was made with (OWASP's floor for Argon2id): less is refused. */
const KDF_MIN: E2EKdfCost = { memory: 19, passes: 2 }
/**
 * The most. Shiro Cloud hands the wrap to the device, and a wrap asking for more would stall
 * the device or run it out of memory before it failed to open.
 */
const KDF_MAX: E2EKdfCost = { memory: 256, passes: 8 }

const WRAP = utf8('SHIROKW1')
/** `pbkdf2`: a passphrase wrap from before Argon2id, still opened and replaced when it is. */
const KIND = { pbkdf2: 1, recovery: 2, book: 3, passphrase: 4 } as const

// ---------------------------------------------------------------- the recovery code

/** Crockford's base32: no I, L, O or U, so a code read aloud or copied by hand survives. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
/** 120 random bits, as 24 characters in six groups of four. */
const CODE_BYTES = 15

function encode32(b: Uint8Array): string {
  let bits = 0n
  for (const x of b) bits = (bits << 8n) | BigInt(x)
  let out = ''
  for (let i = (b.length * 8) / 5 - 1; i >= 0; i--)
    out += ALPHABET[Number((bits >> BigInt(i * 5)) & 31n)]
  return out
}

/** A new recovery code: `7KQM-2XHD-9TRW-4NPA-C6VE-B3JY`. */
export function newRecoveryCode(): string {
  return encode32(random(CODE_BYTES)).match(/.{4}/g)!.join('-')
}

/**
 * A recovery code as typed, made canonical: any case, spaces or dashes anywhere, and the letters
 * people confuse read as the digits they stand for (I and L as 1, O as 0). Null when it is not a
 * code.
 */
export function readRecoveryCode(typed: string): string | null {
  const s = typed.toUpperCase().replace(/[\s-]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0')
  if (s.length !== 24 || [...s].some((c) => !ALPHABET.includes(c))) return null
  return s.match(/.{4}/g)!.join('-')
}

// ---------------------------------------------------------------- the account key

/**
 * The account key on a device. `raw` is there only where the device keeps the bytes (the OS
 * keychain on the desktop): such a device can wrap the key again for a new passphrase without the
 * old one. In a browser only the handle is kept: page code can use it and cannot read its bytes
 * back. That is why a browser asks for a current secret to wrap the key again. It is no defence
 * against code running in the page, which can make and export every key made from the handle.
 */
export interface AccountKey {
  hkdf: CryptoKey
  raw?: Uint8Array
}

export async function accountKeyFrom(raw: Uint8Array, keepRaw = false): Promise<AccountKey> {
  if (raw.length !== 32) throw new Error('An account key is 32 bytes')
  return { hkdf: await hkdfKey(raw), ...(keepRaw ? { raw: raw.slice() } : {}) }
}

/** A new account key, with its bytes: they are wrapped at once, then kept or dropped. */
export async function newAccountKey(): Promise<AccountKey & { raw: Uint8Array }> {
  const raw = random(32)
  return { hkdf: await hkdfKey(raw), raw }
}

/**
 * What a device shows Shiro Cloud to replace the wraps (a new passphrase, a new recovery code, new
 * keys): only a device that holds the account key can make it. Shiro Cloud keeps its SHA-256 and
 * the salt it was made with (`E2EKeyWraps.proofSalt`). Each replacement brings the verifier of a
 * proof made with a new salt, so a proof Shiro Cloud saw once is spent (EE-23). The first wraps
 * were made with no salt.
 */
export const accountProof = (k: AccountKey, salt?: Uint8Array) =>
  bitsFrom(k.hkdf, 'shiro-e2e/verify', salt)

/** A salt for the next proof. */
export const newProofSalt = () => random(16)

/**
 * What names an account key without giving anything of it: 8 bytes of a sub-key, in hex. Shiro
 * Cloud keeps the current one, so a device whose key was replaced on another device knows to ask
 * for the passphrase again, and a book key wrapped by a key that is no longer the account's is
 * refused.
 */
export async function accountKeyId(k: AccountKey): Promise<string> {
  return Array.from(await bitsFrom(k.hkdf, 'shiro-e2e/key-id', undefined, 8), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('')
}

export async function proofVerifier(proof: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await subtle().digest('SHA-256', proof as BufferSource))
}

/** The key a passphrase makes, with Argon2id. The library is fetched when a wrap is made or opened. */
async function passphraseKey(passphrase: string, salt: Uint8Array, cost: E2EKdfCost) {
  const { argon2id } = await import('hash-wasm')
  const bits = await argon2id({
    password: utf8(passphrase.normalize('NFC')),
    salt,
    memorySize: cost.memory * 1024,
    iterations: cost.passes,
    parallelism: 1,
    hashLength: 32,
    outputType: 'binary',
  })
  return subtle().importKey('raw', bits as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

/** The same with PBKDF2-SHA256, for the wraps made before Argon2id. */
async function pbkdf2Key(passphrase: string, salt: Uint8Array, rounds: number) {
  const base = await subtle().importKey(
    'raw',
    utf8(passphrase.normalize('NFC')) as BufferSource,
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return subtle().deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: rounds },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

async function recoveryKey(code: string, salt: Uint8Array) {
  return aesFrom(await hkdfKey(utf8(code)), 'shiro-e2e/recovery', salt)
}

/**
 * How a wrap was made, after its ciphertext and authenticated with it: its kind, four bytes of
 * cost, and the salt. The cost is the memory in MiB, the passes and the lanes (always one) for
 * Argon2id, and the rounds for PBKDF2.
 */
const HEAD = 1 + 4 + 16

function wrapHeader(kind: number, cost: E2EKdfCost | number, salt: Uint8Array) {
  const h = new Uint8Array(HEAD)
  const v = new DataView(h.buffer)
  h[0] = kind
  if (typeof cost === 'number') v.setUint32(1, cost)
  else {
    v.setUint16(1, cost.memory)
    h[3] = cost.passes
    h[4] = 1
  }
  h.set(salt, 5)
  return h
}

/** The account key wrapped by the passphrase: `SHIROKW1`, nonce, ciphertext, then how it was made. */
export async function wrapWithPassphrase(
  raw: Uint8Array,
  passphrase: string,
  cost: E2EKdfCost = E2E_KDF,
): Promise<Uint8Array> {
  const salt = random(16)
  const head = wrapHeader(KIND.passphrase, cost, salt)
  return concat(await box(WRAP, await passphraseKey(passphrase, salt, cost), raw, head), head)
}

export async function wrapWithRecoveryCode(raw: Uint8Array, code: string): Promise<Uint8Array> {
  const canon = readRecoveryCode(code)
  if (!canon) throw new Error('Not a recovery code')
  const salt = random(16)
  const head = wrapHeader(KIND.recovery, 0, salt)
  return concat(await box(WRAP, await recoveryKey(canon, salt), raw, head), head)
}

function readWrap(wrap: Uint8Array, ...kinds: number[]) {
  if (!startsWith(wrap, WRAP) || wrap.length < WRAP.length + 12 + 16 + HEAD)
    throw new E2EOpenError()
  const head = wrap.subarray(wrap.length - HEAD)
  if (!kinds.includes(head[0]!)) throw new E2EOpenError()
  const v = new DataView(head.buffer, head.byteOffset, HEAD)
  return {
    body: wrap.subarray(0, wrap.length - HEAD),
    head,
    kind: head[0]!,
    rounds: v.getUint32(1),
    cost: { memory: v.getUint16(1), passes: head[3]!, lanes: head[4]! },
    salt: head.subarray(5),
  }
}

/** The account key's bytes from its passphrase wrap. Throws E2EOpenError for a wrong passphrase. */
export async function unwrapWithPassphrase(wrap: Uint8Array, passphrase: string) {
  const w = readWrap(wrap, KIND.passphrase, KIND.pbkdf2)
  if (w.kind === KIND.pbkdf2) {
    if (w.rounds < 100_000 || w.rounds > 10_000_000) throw new E2EOpenError()
    return unbox(WRAP, await pbkdf2Key(passphrase, w.salt, w.rounds), w.body, w.head)
  }
  const { memory, passes, lanes } = w.cost
  if (memory < KDF_MIN.memory || passes < KDF_MIN.passes || lanes !== 1) throw new E2EOpenError()
  if (memory > KDF_MAX.memory || passes > KDF_MAX.passes) throw new E2EOpenError()
  return unbox(WRAP, await passphraseKey(passphrase, w.salt, w.cost), w.body, w.head)
}

/**
 * Whether a passphrase wrap costs a guesser as much as a new one would. A device that has just
 * opened a weaker one (PBKDF2, or Argon2id from before the cost was raised) wraps the key again
 * with the same passphrase, which it holds at that moment.
 */
export function passphraseWrapIsCurrent(wrap: Uint8Array): boolean {
  try {
    const w = readWrap(wrap, KIND.passphrase)
    return w.cost.memory >= E2E_KDF.memory && w.cost.passes >= E2E_KDF.passes
  } catch {
    return false
  }
}

export async function unwrapWithRecoveryCode(wrap: Uint8Array, code: string) {
  const canon = readRecoveryCode(code)
  if (!canon) throw new E2EOpenError('Not a recovery code')
  const w = readWrap(wrap, KIND.recovery)
  return unbox(WRAP, await recoveryKey(canon, w.salt), w.body, w.head)
}

// ---------------------------------------------------------------- book keys

const BOOK_AAD = new Uint8Array([KIND.book])

/** A new book key, wrapped by the account key for Shiro Cloud to hold. */
export async function newBookKey(account: AccountKey) {
  const raw = random(32)
  return { keys: await bookKeysFrom(raw), wrapped: await wrapBookKey(account, raw) }
}

export async function openBookKey(account: AccountKey, wrapped: Uint8Array): Promise<BookKeys> {
  return bookKeysFrom(await unwrapBookKey(account, wrapped))
}

/**
 * A book key's bytes, to wrap again by a new account key (`wrapBookKey`) when the account's keys
 * are replaced. They are never kept.
 */
export async function unwrapBookKey(account: AccountKey, wrapped: Uint8Array): Promise<Uint8Array> {
  return unbox(WRAP, await aesFrom(account.hkdf, 'shiro-e2e/book-wrap'), wrapped, BOOK_AAD)
}

export async function wrapBookKey(account: AccountKey, raw: Uint8Array): Promise<Uint8Array> {
  if (raw.length !== 32) throw new Error('A book key is 32 bytes')
  return box(WRAP, await aesFrom(account.hkdf, 'shiro-e2e/book-wrap'), raw, BOOK_AAD)
}

/** A book's key on a device: every use derives its own sub-key from it. */
export interface BookKeys {
  hkdf: CryptoKey
}

async function bookKeysFrom(raw: Uint8Array): Promise<BookKeys> {
  return { hkdf: await hkdfKey(raw) }
}

/** For tests and tools: book keys from raw bytes. */
export const bookKeysFromRaw = bookKeysFrom
