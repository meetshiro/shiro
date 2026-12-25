/**
 * The relay's protocol (docs/sync/e2e.md, Encrypted sync): what a device and Shiro Cloud say to
 * each other over one WebSocket per open document of an encrypted book. Shiro Cloud stores and
 * forwards bytes it cannot read; the devices merge.
 *
 * Text frames are JSON (`E2EClientMessage`, `E2EServerMessage`). Binary frames carry bytes, with
 * one byte in front saying what they are (`E2E_FRAME`), then for an update its number.
 */

/** Where the relay listens, on the sync address. */
export const E2E_SYNC_PATH = '/e2e'

/** The largest encrypted update the relay takes; a larger change goes as a checkpoint. */
export const E2E_UPDATE_MAX_BYTES = 8 * 1024 * 1024
/** The largest checkpoint: a whole book's text and structure, gzipped. */
export const E2E_CHECKPOINT_MAX_BYTES = 64 * 1024 * 1024
/** A device uploads a checkpoint once the log after the last one holds this many updates… */
export const E2E_CHECKPOINT_UPDATES = 500
/** …or this many bytes… */
export const E2E_CHECKPOINT_BYTES = 2 * 1024 * 1024
/** …and at least this often while the book changes. */
export const E2E_CHECKPOINT_EVERY_MS = 60 * 60_000
/** How often a device tells Shiro Cloud which files the book still uses, at most. */
export const E2E_REFS_EVERY_MS = 10 * 60_000
/** How often a device asks where the log ends, to notice an update it was never sent. */
export const E2E_HEAD_EVERY_MS = 30_000
/** How long the relay keeps log rows a checkpoint already covers. */
export const E2E_LOG_KEEP_MS = 7 * 24 * 60 * 60_000

export const E2E_FRAME = {
  /** device → relay: `[1][n: u32][bytes]`, one encrypted update numbered by the device. */
  push: 1,
  /** relay → device: `[2][seq: u64][bytes]`, one stored update. */
  update: 2,
  /** both ways: `[3][bytes]`, encrypted presence, relayed and never stored. */
  aware: 3,
} as const

export type E2EClientMessage =
  /**
   * First: who, which document, and the last `seq` this device holds everything up to (0 for
   * none). `mark` is the fingerprint (`updateMark`) of the update stored under that number, as
   * this device saw it: a log that was rolled back or replaced no longer matches.
   */
  | {
      t: 'hello'
      token: string
      doc: string
      after: number
      mark?: string
      client?: string
    }
  /** Asks where the log ends, to notice a missed update. */
  | { t: 'head' }

export type E2EServerMessage =
  /**
   * After `hello`: where the log ends and the document's newest checkpoint. `load`: this device
   * has nothing, or is behind what the log still keeps, so it loads that checkpoint first
   * (updates then come from its `upto`).
   *
   * `lost`: the log no longer holds what this device said it had (`after` is past the end, or
   * `mark` does not match). Everything is sent again from the start, and the device sends back
   * all it holds, so what Shiro Cloud lost is refilled.
   */
  | {
      t: 'welcome'
      head: number
      checkpoint: { id: string; upto: number; at: string } | null
      load?: true
      lost?: true
    }
  /** Every stored update after `after` has been sent. */
  | { t: 'synced'; head: number }
  /** Update `n` of this device is stored as `seq`: only now is it saved. */
  | { t: 'ack'; n: number; seq: number }
  | { t: 'head'; head: number }
  /**
   * Refused, and why. `full`: the owner's storage (update `n` was not stored; the device keeps
   * it). `gone`: the book was erased. Anything but `full` and `too-large` closes the socket.
   */
  | {
      t: 'refused'
      reason: 'auth' | 'not-e2e' | 'full' | 'gone' | 'too-large' | 'bad'
      n?: number
    }

/**
 * `hourly` and `daily` are what Shiro Cloud calls the checkpoints a device uploads as it goes
 * (the first of each UTC day is the daily); `pre-drop` is kept before a large removal, `manual`
 * before a restore.
 */
export type E2ECheckpointKind = 'hourly' | 'daily' | 'pre-drop' | 'manual'

/** A restore point as Shiro Cloud lists it: no content, only when, what kind and how big. */
export interface E2ECheckpoint {
  id: string
  doc: string
  upto: number
  kind: E2ECheckpointKind
  size: number
  at: string
}

/** The account's key wraps as Shiro Cloud holds them, in base64. */
export interface E2EKeyWraps {
  version: number
  passphrase: string
  recovery: string
  updatedAt: string
  /** The salt the next proof is made with (`accountProof`), in base64; absent for none. */
  proofSalt?: string
  /** The account key's id (`accountKeyId`); absent on wraps from before it was kept. */
  keyId?: string
}

/** What a device sends with a checkpoint (`PUT /v1/projects/:id/e2e/checkpoints`). */
export interface E2ECheckpointNew {
  doc: string
  upto: number
  /** `point`: one made as the book changes; Shiro Cloud files it as hourly or daily. */
  kind: 'point' | 'pre-drop' | 'manual'
  /** The stored files the document points to (storage ids), which the file sweep then keeps. */
  fileIds: string[]
}

/**
 * A checkpoint as one upload: `[length: u32][what it is, as JSON][the encrypted document]`. The
 * list of files can run to thousands of ids, more than an address or a header takes.
 */
export function packCheckpoint(meta: E2ECheckpointNew, body: Uint8Array): Uint8Array {
  const head = new TextEncoder().encode(JSON.stringify(meta))
  const out = new Uint8Array(4 + head.length + body.length)
  new DataView(out.buffer).setUint32(0, head.length)
  out.set(head, 4)
  out.set(body, 4 + head.length)
  return out
}

export function unpackCheckpoint(
  b: Uint8Array,
): { meta: Partial<Record<keyof E2ECheckpointNew, unknown>>; body: Uint8Array } | null {
  if (b.length < 4) return null
  const n = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(0)
  if (n > 32 * 1024 * 1024 || 4 + n > b.length) return null
  try {
    const meta = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))) as unknown
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null
    return { meta: meta as Record<string, unknown>, body: b.subarray(4 + n) }
  } catch {
    return null
  }
}

/** The answer to the list of files still used: those Shiro Cloud lacks. */
export interface E2ERefsAnswer {
  need: string[]
}

/** The fingerprint of a stored update, to tell a log that was rolled back (`hello.mark`). */
export async function updateMark(data: Uint8Array): Promise<string> {
  const d = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', data as BufferSource))
  return Array.from(d.subarray(0, 8), (x) => x.toString(16).padStart(2, '0')).join('')
}

export function pushFrame(n: number, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(5 + data.length)
  out[0] = E2E_FRAME.push
  new DataView(out.buffer).setUint32(1, n)
  out.set(data, 5)
  return out
}

export function updateFrame(seq: number, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(9 + data.length)
  out[0] = E2E_FRAME.update
  new DataView(out.buffer).setBigUint64(1, BigInt(seq))
  out.set(data, 9)
  return out
}

export function awareFrame(data: Uint8Array): Uint8Array {
  const out = new Uint8Array(1 + data.length)
  out[0] = E2E_FRAME.aware
  out.set(data, 1)
  return out
}

export type E2EFrame =
  | { kind: 'push'; n: number; data: Uint8Array }
  | { kind: 'update'; seq: number; data: Uint8Array }
  | { kind: 'aware'; data: Uint8Array }

export function readFrame(b: Uint8Array): E2EFrame | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (b[0] === E2E_FRAME.push && b.length >= 5)
    return { kind: 'push', n: v.getUint32(1), data: b.subarray(5) }
  if (b[0] === E2E_FRAME.update && b.length >= 9)
    return { kind: 'update', seq: Number(v.getBigUint64(1)), data: b.subarray(9) }
  if (b[0] === E2E_FRAME.aware && b.length >= 1) return { kind: 'aware', data: b.subarray(1) }
  return null
}
