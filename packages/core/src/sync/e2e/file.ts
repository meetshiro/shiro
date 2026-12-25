import {
  aesFrom,
  concat,
  E2EOpenError,
  fromHex,
  hex,
  padme,
  random,
  startsWith,
  subtle,
  utf8,
} from './bytes'
import type { BookKeys } from './keys'

/**
 * Encrypted files (docs/sync/e2e.md, Encrypted files). Inside the book a file is still named by
 * the SHA-256 of its plain bytes. Shiro Cloud knows it by a **storage id**, the HMAC of that hash
 * under a key of the book: the same file has the same id inside one book, so adding a picture
 * again uploads nothing, and the id says nothing of the content or of the same file elsewhere.
 *
 * A file: `SHIROE2F1`, the chunk size (4 bytes), a random salt (16 bytes), then the file in
 * chunks, each AES-256-GCM under a key made from the book key, the storage id and the salt. A
 * chunk's nonce carries its number and whether it is the last, so a file cut short, or with
 * chunks swapped, does not open. The chunk size is authenticated with every chunk.
 *
 * The salt is new each time a file is sealed, so no key is ever used for two different files:
 * not when a caller passes bytes that are not the hash's, and not when the chunk size changes.
 * With the key made from the id alone, either would have sealed different bytes under the same
 * key and nonce, which gives both away.
 *
 * `SHIROE2F2`, what is sealed now, is the same with the file's length (8 bytes) in front of it
 * and zeros after it, to the length `padme` gives: a stored file's size no longer is the
 * picture's, so Shiro Cloud cannot recognise a file whose size it knows (EE-24). `SHIROE2F1`,
 * sealed at the exact size, still opens.
 */

const FILE = utf8('SHIROE2F2')
const FILE_V1 = utf8('SHIROE2F1')
/** The file's length, in front of it inside a `SHIROE2F2`. */
const LEN = 8
export const E2E_FILE_CHUNK = 1024 * 1024
const TAG = 16
const SALT = 16
/** `SHIROE2F1`, the chunk size, the salt. */
const HEAD = FILE.length + 4 + SALT

const HASH = /^[0-9a-f]{64}$/

/** The id Shiro Cloud stores a file of this book under: 64 hex characters. */
export async function storageId(book: BookKeys, hash: string): Promise<string> {
  if (!HASH.test(hash)) throw new Error('Not a file hash')
  const key = await subtle().deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array() as BufferSource,
      info: utf8('shiro-e2e/name') as BufferSource,
    },
    book.hkdf,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign'],
  )
  return hex(new Uint8Array(await subtle().sign('HMAC', key, fromHex(hash) as BufferSource)))
}

function nonce(index: number, last: boolean): Uint8Array {
  const iv = new Uint8Array(12)
  const v = new DataView(iv.buffer)
  v.setUint32(4, index)
  iv[11] = last ? 1 : 0
  return iv
}

async function sha256Hex(data: Uint8Array) {
  return hex(new Uint8Array(await subtle().digest('SHA-256', data as BufferSource)))
}

/** The file with its length in front and zeros after, to `padme` of the whole. */
function filled(data: Uint8Array): Uint8Array {
  const out = new Uint8Array(padme(LEN + data.length))
  new DataView(out.buffer).setBigUint64(0, BigInt(data.length))
  out.set(data, LEN)
  return out
}

/** The key of one sealing of a file, and what every chunk of it is authenticated with. */
async function sealing(book: BookKeys, id: string, head: Uint8Array) {
  const salt = head.subarray(FILE.length + 4)
  return {
    key: await aesFrom(book.hkdf, 'shiro-e2e/file', concat(fromHex(id), salt)),
    // The chunk size and the salt with the id: a file opens only as it was sealed.
    aad: concat(head, fromHex(id)),
  }
}

/** A file encrypted for Shiro Cloud, and the id to store it under. */
export async function sealFile(
  book: BookKeys,
  hash: string,
  data: Uint8Array,
  chunk = E2E_FILE_CHUNK,
): Promise<{ id: string; body: Uint8Array }> {
  const id = await storageId(book, hash)
  data = filled(data)
  const chunks = Math.max(1, Math.ceil(data.length / chunk))
  const out = new Uint8Array(HEAD + data.length + chunks * TAG)
  out.set(FILE, 0)
  new DataView(out.buffer).setUint32(FILE.length, chunk)
  out.set(random(SALT), FILE.length + 4)
  const { key, aad } = await sealing(book, id, out.subarray(0, HEAD))
  let at = HEAD
  for (let i = 0; i < chunks; i++) {
    const part = data.subarray(i * chunk, (i + 1) * chunk)
    const sealed = new Uint8Array(
      await subtle().encrypt(
        {
          name: 'AES-GCM',
          iv: nonce(i, i === chunks - 1) as BufferSource,
          additionalData: aad as BufferSource,
        },
        key,
        part as BufferSource,
      ),
    )
    out.set(sealed, at)
    at += sealed.length
  }
  return { id, body: out }
}

/**
 * The plain file. Throws E2EOpenError when the bytes are not this book's file of this hash:
 * altered, cut short, another file's, or another book's.
 */
export async function openFile(
  book: BookKeys,
  hash: string,
  body: Uint8Array,
): Promise<Uint8Array> {
  const id = await storageId(book, hash)
  if (!looksLikeE2EFile(body)) throw new E2EOpenError()
  const chunk = new DataView(body.buffer, body.byteOffset).getUint32(FILE.length)
  if (chunk < 1 || chunk > 64 * 1024 * 1024) throw new E2EOpenError()
  const { key, aad } = await sealing(book, id, body.subarray(0, HEAD))
  const sealed = body.subarray(HEAD)
  const chunks = Math.max(1, Math.ceil(sealed.length / (chunk + TAG)))
  const out = new Uint8Array(sealed.length - chunks * TAG)
  let at = 0
  try {
    for (let i = 0; i < chunks; i++) {
      const part = sealed.subarray(i * (chunk + TAG), (i + 1) * (chunk + TAG))
      const plain = new Uint8Array(
        await subtle().decrypt(
          {
            name: 'AES-GCM',
            iv: nonce(i, i === chunks - 1) as BufferSource,
            additionalData: aad as BufferSource,
          },
          key,
          part as BufferSource,
        ),
      )
      out.set(plain, at)
      at += plain.length
    }
  } catch {
    throw new E2EOpenError()
  }
  let plain = out.subarray(0, at)
  if (startsWith(body, FILE)) {
    if (plain.length < LEN) throw new E2EOpenError()
    const n = new DataView(plain.buffer, plain.byteOffset).getBigUint64(0)
    if (n > BigInt(plain.length - LEN)) throw new E2EOpenError()
    plain = plain.subarray(LEN, LEN + Number(n))
  }
  if ((await sha256Hex(plain)) !== hash) throw new E2EOpenError()
  return plain
}

/** Whether bytes look like an encrypted file: what Shiro Cloud checks before it stores them. */
export const looksLikeE2EFile = (b: Uint8Array) =>
  (startsWith(b, FILE) || startsWith(b, FILE_V1)) && b.length >= HEAD + TAG

/** The size of a file once sealed: the same each time, which Shiro Cloud holds a new upload to. */
export const sealedFileSize = (plain: number, chunk = E2E_FILE_CHUNK) => {
  const n = padme(LEN + plain)
  return HEAD + n + Math.max(1, Math.ceil(n / chunk)) * TAG
}
