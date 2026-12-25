/** Small byte helpers shared by the end-to-end encryption code (docs/sync/e2e.md). */

export const subtle = () => globalThis.crypto.subtle
export const random = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n))
export const utf8 = (s: string) => new TextEncoder().encode(s)
export const fromUtf8 = (b: Uint8Array) => new TextDecoder().decode(b)

export function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

export const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')

export function fromHex(s: string): Uint8Array {
  if (s.length % 2 || /[^0-9a-f]/i.test(s)) throw new Error('Not hex')
  const out = new Uint8Array(s.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(s.slice(i * 2, i * 2 + 2), 16)
  return out
}

/** Base64 for JSON bodies. Chunked, so a large array never overflows the call stack. */
export function b64(b: Uint8Array): string {
  let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(s)
}

export function fromB64(s: string): Uint8Array {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
}

export function startsWith(data: Uint8Array, magic: Uint8Array) {
  return data.length >= magic.length && magic.every((b, i) => data[i] === b)
}

export function equal(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a[i]! ^ b[i]!
  return d === 0
}

/** Thrown when bytes do not open with the key at hand: the wrong key, or altered bytes. */
export class E2EOpenError extends Error {
  constructor(what = 'This cannot be opened with this key') {
    super(what)
  }
}

/** AES-256-GCM with a random nonce: `magic`, the 12-byte nonce, then the ciphertext. */
export async function box(
  magic: Uint8Array,
  key: CryptoKey,
  data: Uint8Array,
  aad: Uint8Array = new Uint8Array(),
): Promise<Uint8Array> {
  const iv = random(12)
  const sealed = new Uint8Array(
    await subtle().encrypt(
      { name: 'AES-GCM', iv, additionalData: concat(magic, aad) as BufferSource },
      key,
      data as BufferSource,
    ),
  )
  return concat(magic, iv, sealed)
}

export async function unbox(
  magic: Uint8Array,
  key: CryptoKey,
  blob: Uint8Array,
  aad: Uint8Array = new Uint8Array(),
): Promise<Uint8Array> {
  if (!startsWith(blob, magic) || blob.length < magic.length + 12 + 16) throw new E2EOpenError()
  const iv = blob.subarray(magic.length, magic.length + 12)
  try {
    return new Uint8Array(
      await subtle().decrypt(
        {
          name: 'AES-GCM',
          iv: iv as BufferSource,
          additionalData: concat(magic, aad) as BufferSource,
        },
        key,
        blob.subarray(magic.length + 12) as BufferSource,
      ),
    )
  } catch {
    throw new E2EOpenError()
  }
}

/** A sub-key of an HKDF key, for AES-256-GCM. */
export function aesFrom(hkdf: CryptoKey, info: string, salt: Uint8Array = new Uint8Array()) {
  return subtle().deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: utf8(info) as BufferSource },
    hkdf,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function bitsFrom(
  hkdf: CryptoKey,
  info: string,
  salt: Uint8Array = new Uint8Array(),
  bytes = 32,
) {
  return new Uint8Array(
    await subtle().deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: salt as BufferSource,
        info: utf8(info) as BufferSource,
      },
      hkdf,
      bytes * 8,
    ),
  )
}

export function hkdfKey(raw: Uint8Array) {
  return subtle().importKey('raw', raw as BufferSource, 'HKDF', false, ['deriveKey', 'deriveBits'])
}

/**
 * The length `n` bytes are filled to before they are encrypted (Padmé, Nikitin et al. 2019): the
 * next number whose low bits are zero, keeping only as many high bits as the length's size
 * needs. What a length says is cut to about log log of it, and the filling costs at most 12%.
 */
export function padme(n: number): number {
  if (n <= 2) return n
  const e = Math.floor(Math.log2(n))
  const s = Math.floor(Math.log2(e)) + 1
  const mask = 2 ** (e - s) - 1
  return Math.ceil(n / (mask + 1)) * (mask + 1)
}
