/**
 * Encrypted cloud backups. A project's zip is sealed on the writer's device with a key made from
 * a passphrase only they know (PBKDF2-SHA256, then AES-256-GCM), so Shiro Cloud stores bytes it
 * cannot read. The project's title travels sealed the same way, as the backup's label.
 *
 * A sealed backup is: "SHIROBK1", the PBKDF2 rounds (4 bytes, big-endian), a 16-byte salt, a
 * 12-byte nonce, then the ciphertext. The header is authenticated with it.
 */

const MAGIC = new TextEncoder().encode('SHIROBK1')
const HEADER = MAGIC.length + 4 + 16 + 12
/** OWASP's 2023 figure for PBKDF2-SHA256. */
export const BACKUP_ROUNDS = 600_000
/** Shorter passphrases are refused: the key is only as strong as what the writer types. */
export const BACKUP_PASSPHRASE_MIN = 10

export class BackupKeyError extends Error {
  constructor() {
    super('This passphrase does not open the backup')
  }
}

/** A key made from the passphrase, with the salt and rounds that made it. */
export interface BackupKey {
  key: CryptoKey
  salt: Uint8Array
  rounds: number
}

const subtle = () => globalThis.crypto.subtle
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')

export async function backupKey(
  passphrase: string,
  salt: Uint8Array = globalThis.crypto.getRandomValues(new Uint8Array(16)),
  rounds = BACKUP_ROUNDS,
): Promise<BackupKey> {
  const base = await subtle().importKey(
    'raw',
    new TextEncoder().encode(passphrase.normalize('NFC')),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  const key = await subtle().deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: rounds },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
  return { key, salt, rounds }
}

export async function sealBackup(data: Uint8Array, k: BackupKey): Promise<Uint8Array> {
  const header = new Uint8Array(HEADER)
  header.set(MAGIC, 0)
  new DataView(header.buffer).setUint32(MAGIC.length, k.rounds)
  header.set(k.salt, MAGIC.length + 4)
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12))
  header.set(iv, MAGIC.length + 20)
  const sealed = new Uint8Array(
    await subtle().encrypt(
      { name: 'AES-GCM', iv, additionalData: header as BufferSource },
      k.key,
      data as BufferSource,
    ),
  )
  const out = new Uint8Array(HEADER + sealed.length)
  out.set(header, 0)
  out.set(sealed, HEADER)
  return out
}

/**
 * Keys made from one passphrase, by salt: a device seals all its backups with one salt, so a list
 * of labels opens with one slow derivation instead of one per backup.
 */
export class BackupKeys {
  private keys = new Map<string, Promise<BackupKey>>()
  constructor(readonly passphrase: string) {}
  get(salt: Uint8Array, rounds: number): Promise<BackupKey> {
    const id = `${rounds}:${hex(salt)}`
    let k = this.keys.get(id)
    if (!k) {
      k = backupKey(this.passphrase, salt, rounds)
      this.keys.set(id, k)
      // A failed derivation is not kept.
      k.catch(() => this.keys.delete(id))
    }
    return k
  }
}

/** Opens a sealed backup. Throws BackupKeyError for a wrong passphrase or altered bytes. */
export async function openBackup(blob: Uint8Array, keys: BackupKeys | string): Promise<Uint8Array> {
  if (blob.length < HEADER + 16 || MAGIC.some((b, i) => blob[i] !== b))
    throw new Error('Not a Shiro backup')
  const header = blob.subarray(0, HEADER)
  const rounds = new DataView(blob.buffer, blob.byteOffset).getUint32(MAGIC.length)
  if (rounds < 100_000 || rounds > 10_000_000) throw new Error('Not a Shiro backup')
  const salt = blob.slice(MAGIC.length + 4, MAGIC.length + 20)
  const iv = blob.slice(MAGIC.length + 20, HEADER)
  const k = await (typeof keys === 'string' ? new BackupKeys(keys) : keys).get(salt, rounds)
  try {
    return new Uint8Array(
      await subtle().decrypt(
        { name: 'AES-GCM', iv, additionalData: header as BufferSource },
        k.key,
        blob.subarray(HEADER) as BufferSource,
      ),
    )
  } catch {
    throw new BackupKeyError()
  }
}

const b64url = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
const fromB64url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

/** A short text (the project's title) sealed for a backup's label. */
export async function sealLabel(text: string, k: BackupKey): Promise<string> {
  return b64url(await sealBackup(new TextEncoder().encode(text), k))
}

export async function openLabel(label: string, keys: BackupKeys | string): Promise<string> {
  return new TextDecoder().decode(await openBackup(fromB64url(label), keys))
}
