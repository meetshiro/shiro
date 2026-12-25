import { gunzipSync, gzipSync } from 'fflate'
import {
  aesFrom,
  box,
  concat,
  E2EOpenError,
  fromUtf8,
  hex,
  padme,
  random,
  startsWith,
  subtle,
  unbox,
  utf8,
} from './bytes'
import type { BookKeys } from './keys'

/**
 * Encrypted Yjs updates and checkpoints (docs/sync/e2e.md, Encrypted sync).
 *
 * An update: `SHIROE2U1`, a 16-byte session salt, an 8-byte counter, then AES-256-GCM of the
 * update padded to the next 256 bytes. The key is HKDF(book key, `doc:<name>` + salt) and the
 * nonce is the counter: a device takes a new salt each time it opens a document and counts from
 * zero, so no nonce is used twice however long a book lives. The document's name is
 * authenticated, so Shiro Cloud cannot pass an update of one document, or one book, as another's.
 */

const UPDATE = utf8('SHIROE2U1')
const CHECKPOINT = utf8('SHIROE2C2')
const CHECKPOINT_V1 = utf8('SHIROE2C1')
const PAD = 256
const HEAD = UPDATE.length + 16 + 8
/** What ends a checkpoint: its key's salt and the update it reaches. */
const TAIL = 16 + 8

function pad(data: Uint8Array): Uint8Array {
  const out = new Uint8Array(Math.ceil((4 + data.length) / PAD) * PAD)
  new DataView(out.buffer).setUint32(0, data.length)
  out.set(data, 4)
  return out
}

function unpad(padded: Uint8Array): Uint8Array {
  if (padded.length < 4) throw new E2EOpenError()
  const n = new DataView(padded.buffer, padded.byteOffset).getUint32(0)
  if (n > padded.length - 4) throw new E2EOpenError()
  return padded.subarray(4, 4 + n)
}

/**
 * What a checkpoint says beside the document: for each session of a device that wrote to it, the
 * last of its updates the document holds with none missing before (`[session, k]`, provider.ts).
 * A device that starts from the checkpoint knows from it which updates of those sessions it must
 * still be sent.
 */
export interface E2ECheckpointMeta {
  sessions?: [string, number][]
  /** The device that made it knew every session from its first update (`Sessions.complete`). */
  complete?: boolean
}

function nonce(counter: bigint): Uint8Array {
  const iv = new Uint8Array(12)
  new DataView(iv.buffer).setBigUint64(4, counter)
  return iv
}

/** Seals and opens the updates of one document of one book. One per open document. */
export class DocCipher {
  private salt = random(16)
  private counter = 0n
  private mine: Promise<CryptoKey> | null = null
  private keys = new Map<string, Promise<CryptoKey>>()
  private aad: Uint8Array

  constructor(
    private book: BookKeys,
    /** The document's name: `<project>` or `<project>/private/<user>`. */
    readonly name: string,
  ) {
    this.aad = utf8(name)
  }

  /**
   * This device's session of the document, as other devices know it: the first half of the salt
   * every update it seals carries.
   */
  get session(): string {
    return hex(this.salt.subarray(0, 8))
  }

  /** A new session: a new salt, counting from zero again (the log this device wrote to was lost). */
  renew() {
    this.salt = random(16)
    this.counter = 0n
    this.mine = null
  }

  private key(salt: Uint8Array): Promise<CryptoKey> {
    const id = String.fromCharCode(...salt)
    let k = this.keys.get(id)
    if (!k) {
      k = aesFrom(this.book.hkdf, `shiro-e2e/doc:${this.name}`, salt)
      this.keys.set(id, k)
      k.catch(() => this.keys.delete(id))
      // Other devices' sessions come and go: keep the cache small.
      if (this.keys.size > 64) this.keys.delete(this.keys.keys().next().value!)
    }
    return k
  }

  async seal(update: Uint8Array): Promise<Uint8Array> {
    this.mine ??= this.key(this.salt)
    const n = this.counter++
    const head = new Uint8Array(HEAD)
    head.set(UPDATE, 0)
    head.set(this.salt, UPDATE.length)
    new DataView(head.buffer).setBigUint64(UPDATE.length + 16, n)
    const sealed = new Uint8Array(
      await subtle().encrypt(
        {
          name: 'AES-GCM',
          iv: nonce(n) as BufferSource,
          additionalData: concat(head, this.aad) as BufferSource,
        },
        await this.mine,
        pad(update) as BufferSource,
      ),
    )
    return concat(head, sealed)
  }

  /** The Yjs update inside. Throws E2EOpenError for another document's, another book's, or altered bytes. */
  async open(blob: Uint8Array): Promise<Uint8Array> {
    if (!startsWith(blob, UPDATE) || blob.length < HEAD + 16) throw new E2EOpenError()
    const head = blob.subarray(0, HEAD)
    const salt = blob.slice(UPDATE.length, UPDATE.length + 16)
    const n = new DataView(blob.buffer, blob.byteOffset).getBigUint64(UPDATE.length + 16)
    try {
      return unpad(
        new Uint8Array(
          await subtle().decrypt(
            {
              name: 'AES-GCM',
              iv: nonce(n) as BufferSource,
              additionalData: concat(head, this.aad) as BufferSource,
            },
            await this.key(salt),
            blob.subarray(HEAD) as BufferSource,
          ),
        ),
      )
    } catch (e) {
      if (e instanceof E2EOpenError) throw e
      throw new E2EOpenError()
    }
  }

  /**
   * The whole document (`Y.encodeStateAsUpdate`) as one encrypted checkpoint: `SHIROE2C2`, a
   * nonce, the ciphertext, then the 16-byte salt its key was made with and `upto` (8 bytes), the
   * last update of the log the state holds. Inside: what the checkpoint says of the sessions that
   * wrote it (`E2ECheckpointMeta`, JSON) and the gzipped state, behind their lengths, filled with
   * zeros to the length `padme` gives, so its size follows the book's only roughly (EE-24).
   *
   * `upto` is authenticated: a device that starts from a checkpoint takes the log from there, so
   * a checkpoint said to reach further than it does would leave the updates between out, for
   * that device and for every checkpoint it uploads after. A `SHIROE2C1` (the gzipped state
   * alone, at its exact size) still opens.
   */
  async sealCheckpoint(
    state: Uint8Array,
    upto: number,
    meta: E2ECheckpointMeta = {},
  ): Promise<Uint8Array> {
    const salt = random(16)
    const tail = new Uint8Array(16 + 8)
    tail.set(salt, 0)
    new DataView(tail.buffer).setBigUint64(16, BigInt(upto))
    const key = await aesFrom(this.book.hkdf, `shiro-e2e/checkpoint:${this.name}`, salt)
    const m = utf8(JSON.stringify(meta))
    const zipped = gzipSync(state)
    const inner = new Uint8Array(padme(8 + m.length + zipped.length))
    const v = new DataView(inner.buffer)
    v.setUint32(0, m.length)
    inner.set(m, 4)
    v.setUint32(4 + m.length, zipped.length)
    inner.set(zipped, 8 + m.length)
    return concat(await box(CHECKPOINT, key, inner, concat(this.aad, tail)), tail)
  }

  /** The document a checkpoint holds, the update of the log it reaches, and what it says. */
  async openCheckpoint(
    blob: Uint8Array,
  ): Promise<{ state: Uint8Array; upto: number; meta: E2ECheckpointMeta | null }> {
    if (!looksLikeE2ECheckpoint(blob)) throw new E2EOpenError()
    const v1 = startsWith(blob, CHECKPOINT_V1)
    const tail = blob.slice(blob.length - TAIL)
    const key = await aesFrom(
      this.book.hkdf,
      `shiro-e2e/checkpoint:${this.name}`,
      tail.subarray(0, 16),
    )
    const inner = await unbox(
      v1 ? CHECKPOINT_V1 : CHECKPOINT,
      key,
      blob.subarray(0, blob.length - TAIL),
      concat(this.aad, tail),
    )
    try {
      const upto = e2eCheckpointUpto(blob)
      if (v1) return { state: gunzipSync(inner), upto, meta: null }
      const v = new DataView(inner.buffer, inner.byteOffset, inner.byteLength)
      const m = v.getUint32(0)
      const z = v.getUint32(4 + m)
      if (8 + m + z > inner.length) throw new E2EOpenError()
      const meta = JSON.parse(fromUtf8(inner.subarray(4, 4 + m))) as E2ECheckpointMeta
      return {
        state: gunzipSync(inner.subarray(8 + m, 8 + m + z)),
        upto,
        meta: meta && typeof meta === 'object' ? meta : {},
      }
    } catch {
      throw new E2EOpenError()
    }
  }
}

/** The session that sealed an update (`DocCipher.session`): authenticated once the update opened. */
export const e2eUpdateSession = (b: Uint8Array) => hex(b.subarray(UPDATE.length, UPDATE.length + 8))

/** Whether bytes look like an encrypted update: what the relay checks before it stores them. */
export const looksLikeE2EUpdate = (b: Uint8Array) => startsWith(b, UPDATE) && b.length >= HEAD + 16
export const looksLikeE2ECheckpoint = (b: Uint8Array) =>
  (startsWith(b, CHECKPOINT) || startsWith(b, CHECKPOINT_V1)) &&
  b.length >= CHECKPOINT.length + 12 + 16 + TAIL

/**
 * The update of the log a checkpoint says it reaches, read without its key: what Shiro Cloud
 * holds an upload to, so it never stores a checkpoint beside another number. Only a device can
 * tell that the number is the one that was sealed.
 */
export const e2eCheckpointUpto = (b: Uint8Array) =>
  Number(new DataView(b.buffer, b.byteOffset, b.byteLength).getBigUint64(b.length - 8))
