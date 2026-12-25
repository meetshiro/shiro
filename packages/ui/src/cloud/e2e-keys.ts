import {
  accountKeyFrom,
  accountKeyId,
  accountProof,
  newProofSalt,
  unwrapBookKey,
  wrapBookKey,
  CloudError,
  E2EOpenError,
  e2eB64,
  e2eFromB64,
  newAccountKey,
  newBookKey,
  newRecoveryCode,
  openBookKey,
  passphraseStrength,
  passphraseWrapIsCurrent,
  proofVerifier,
  readRecoveryCode,
  unwrapWithPassphrase,
  unwrapWithRecoveryCode,
  wrapWithPassphrase,
  wrapWithRecoveryCode,
  type AccountKey,
  type BookKeys,
  type CloudApi,
  type CloudProject,
  type E2EKeyWraps,
  type E2ESyncState,
  type E2ESyncStore,
} from '@shiro/core'
import { reactive } from 'vue'
import type { Secrets } from '../backend/types'
import { E2E_KEY_SECRET } from '../secrets/names'

/**
 * The encryption of a writer's encrypted books on this device (docs/sync/e2e.md, Keys): whether
 * the account has it set up, whether this device is unlocked, and the account key while it is.
 *
 * Where the key is kept between two launches:
 * - where the system keeps secrets for the app (the Mac's keychain, a phone's secure storage,
 *   `Secrets.safe`): its bytes, as a secret;
 * - in a browser: a CryptoKey that cannot be exported, in this site's IndexedDB. Page code can
 *   use it and not read its bytes back; it can still make and export the keys made from it.
 */

/** A device that is not unlocked was asked for something only an unlocked one can do. */
export class E2ELockedError extends Error {
  constructor() {
    super('This device is not unlocked for encrypted books')
  }
}

/**
 * A book this device knows as encrypted came back from Shiro Cloud as a readable one, or without
 * its key. It is not opened: opening it would send this device's copy readable.
 */
export class E2EDowngradedError extends Error {
  constructor() {
    super('Shiro Cloud no longer lists this encrypted book as encrypted. It was not opened.')
  }
}

/**
 * The account's keys were replaced on another device: the key this device held no longer opens
 * the books. It was forgotten here; unlocking again with the new passphrase opens them.
 */
export class E2EKeyReplacedError extends Error {
  constructor() {
    super('The keys of encrypted books were replaced on another device. Unlock again.')
  }
}

/** The passphrase or the recovery code did not open the key. Never reaches Shiro Cloud. */
export class E2EWrongSecretError extends Error {
  constructor(readonly what: 'passphrase' | 'code') {
    super(what === 'passphrase' ? 'Wrong passphrase' : 'Recovery code not recognised')
  }
}

/** Too many wrong tries in a row: wait until `until` (ms since 1970). */
export class E2EWaitError extends Error {
  constructor(readonly until: number) {
    super('Too many wrong tries')
  }
}

/**
 * Why an encryption passphrase is not accepted, or null when it is (core passphraseStrength:
 * twelve characters and five unrelated words, or as much from a password manager).
 */
export function passphraseProblem(
  passphrase: string,
  email = '',
): 'short' | 'weak' | 'long' | null {
  const s = passphraseStrength(passphrase, email)
  if (s.ok) return null
  return s.problem === 'short' || s.problem === 'long' ? s.problem : 'weak'
}

// ---------------------------------------------------------------- this device's small store

const DB = 'shiro-e2e'
const KEYS = 'keys'
const SYNC = 'sync'

let opening: Promise<IDBDatabase> | null = null
function database(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => {
      r.result.createObjectStore(KEYS)
      r.result.createObjectStore(SYNC)
    }
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  }).catch((e) => {
    opening = null
    throw e
  })
  return opening
}

async function idb<T>(
  store: string,
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const tx = (await database()).transaction(store, mode)
  const r = run(tx.objectStore(store))
  return new Promise<T>((resolve, reject) => {
    tx.oncomplete = () => resolve(r.result)
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

const hasIdb = () => typeof indexedDB !== 'undefined'

/**
 * What a device remembers of one encrypted document's sync (core E2ESyncStore), beside its copy
 * of the document: under `name` in this app's IndexedDB, or nowhere when there is none (the
 * provider then sends its whole copy again on each start, which is always safe).
 */
export function e2eSyncStore(name: string): E2ESyncStore | undefined {
  if (!hasIdb()) return undefined
  return {
    load: () =>
      idb<E2ESyncState | undefined>(SYNC, 'readonly', (s) => s.get(name)).then((v) => v ?? null),
    save: (state) => idb(SYNC, 'readwrite', (s) => s.put(state, name)).then(() => undefined),
  }
}

/**
 * Whether this device ever synced `name` as an encrypted document: a record Shiro Cloud cannot
 * change, read before a book is opened readable (cloud.ts `fs`).
 */
export async function hasE2ESync(name: string): Promise<boolean> {
  if (!hasIdb()) return false
  return idb<IDBValidKey | undefined>(SYNC, 'readonly', (s) => s.getKey(name))
    .then((k) => k !== undefined)
    .catch(() => false)
}

/** Forgets what was remembered of a document's sync, with its copy. */
export async function forgetE2ESync(name: string) {
  if (!hasIdb()) return
  await idb(SYNC, 'readwrite', (s) => s.delete(name)).catch(() => undefined)
}

// ---------------------------------------------------------------- the account's key

export interface E2ESetup {
  /** The recovery code to show, print and have typed back before `finish`. */
  code: string
  /** Stores the wraps on Shiro Cloud and unlocks this device. Nothing is stored before it. */
  finish(): Promise<void>
}

/**
 * Replacing the account's keys (docs/sync/e2e.md, Replacing the keys): the new recovery code to
 * show, and `finish` once the writer has it. Nothing is stored before.
 */
export interface E2EReplacement {
  code: string
  finish(): Promise<void>
}

/** What a device sends with new wraps: the verifier of the next proof, its salt, the key's id. */
async function nextProof(account: AccountKey) {
  const salt = newProofSalt()
  return {
    verifier: e2eB64(await proofVerifier(await accountProof(account, salt))),
    proofSalt: e2eB64(salt),
    keyId: await accountKeyId(account),
  }
}

/** The proof a replacement needs: made with the salt Shiro Cloud gave with the wraps. */
async function proofFor(account: AccountKey, wraps: E2EKeyWraps) {
  return e2eB64(
    await accountProof(account, wraps.proofSalt ? e2eFromB64(wraps.proofSalt) : undefined),
  )
}

/** How long the device makes the writer wait after wrong tries: from the tenth in a row. */
const waitAfter = (failures: number) =>
  failures < 10 ? 0 : Math.min(15 * 60_000, 5000 * 2 ** (failures - 10))

const FAILS = 'shiro.e2e.fails'

export class E2EKeys {
  readonly state = reactive({
    /** Whether the account has encryption set up; null until Shiro Cloud was asked. */
    setUp: null as boolean | null,
    /** This device holds the account key. */
    unlocked: false,
    /** Wrong tries in a row on this device, and until when the next one waits. */
    failures: 0,
    waitUntil: 0,
    /** The key this device held was replaced on another device, and forgotten here. */
    replaced: false,
  })
  private account: AccountKey | null = null
  private wraps: E2EKeyWraps | null = null
  private books = new Map<string, Promise<BookKeys>>()
  private user: string | null = null

  constructor(
    private api: CloudApi,
    private secrets?: Secrets,
  ) {
    try {
      const f = JSON.parse(localStorage.getItem(FAILS) ?? 'null') as {
        n?: number
        until?: number
      } | null
      if (f?.n) {
        this.state.failures = f.n
        this.state.waitUntil = f.until ?? 0
      }
    } catch {
      // No storage: the count restarts with the app.
    }
  }

  private get safe() {
    return !!this.secrets?.safe
  }
  private secretName(user: string) {
    return `${E2E_KEY_SECRET}.${user}`
  }

  /**
   * Takes up the key this device kept for `user`, if any: at launch and after sign-in. Never
   * asks the writer for anything (a locked keychain leaves the device locked for now).
   */
  async restore(user: string | null) {
    if (user !== this.user) this.forgetMemory()
    this.user = user
    if (!user || this.account) return
    await this.takeUp(user)
    // Whether the key kept here is still the account's: in the background, never asking.
    if (this.account) void this.status(true).catch(() => undefined)
  }

  private async takeUp(user: string) {
    try {
      if (this.safe) {
        const raw = await this.secrets!.get(this.secretName(user))
        if (raw) this.account = await accountKeyFrom(e2eFromB64(raw), true)
      } else if (hasIdb()) {
        const hkdf = await idb<CryptoKey | undefined>(KEYS, 'readonly', (s) => s.get(user))
        // Only a real key unlocks: a store copied or restored by a tool that cannot carry keys
        // holds an empty object in its place, and the device is locked.
        if (typeof CryptoKey !== 'undefined' && hkdf instanceof CryptoKey) this.account = { hkdf }
      }
    } catch {
      // The keychain is locked, or storage is blocked: locked until the writer unlocks.
    }
    this.state.unlocked = !!this.account
    if (this.account) this.state.setUp = true
  }

  private async keep(account: AccountKey & { raw: Uint8Array }) {
    const user = this.user
    this.account = this.safe ? account : { hkdf: account.hkdf }
    this.state.unlocked = true
    this.state.replaced = false
    this.state.setUp = true
    this.books.clear()
    if (!user) return
    try {
      if (this.safe) await this.secrets!.set(this.secretName(user), e2eB64(account.raw))
      else if (hasIdb()) await idb(KEYS, 'readwrite', (s) => s.put(account.hkdf, user))
    } catch {
      // Not kept: unlocked for this session only.
    }
  }

  private forgetMemory() {
    this.account = null
    this.wraps = null
    this.books.clear()
    this.state.unlocked = false
    this.state.setUp = null
  }

  /** Forgets the key on this device: "Lock now", and signing out. */
  async lock() {
    const user = this.user
    this.account = null
    this.books.clear()
    this.state.unlocked = false
    if (!user) return
    await this.secrets?.remove(this.secretName(user)).catch(() => undefined)
    if (hasIdb()) await idb(KEYS, 'readwrite', (s) => s.delete(user)).catch(() => undefined)
  }

  /**
   * Asks Shiro Cloud whether the account has encryption set up. A key held here that is no
   * longer the account's (replaced on another device) is forgotten: the writer unlocks again.
   */
  async status(force = false): Promise<boolean> {
    if (this.state.setUp !== null && !force) return this.state.setUp
    try {
      this.wraps = await this.api.e2eKeys()
      this.state.setUp = true
      const account = this.account
      if (account && this.wraps.keyId && (await accountKeyId(account)) !== this.wraps.keyId) {
        await this.lock()
        this.state.replaced = true
      }
    } catch (e) {
      if (!(e instanceof CloudError) || e.status !== 404) throw e
      this.wraps = null
      this.state.setUp = false
    }
    return this.state.setUp
  }

  /**
   * Starts setting encryption up: makes the account key and its recovery code here. Nothing
   * reaches Shiro Cloud until `finish`, after the writer has the code on paper.
   */
  async setUp(passphrase: string): Promise<E2ESetup> {
    if (await this.status(true)) throw new Error('Encryption is already set up on this account')
    const account = await newAccountKey()
    const code = newRecoveryCode()
    return {
      code,
      finish: async () => {
        this.wraps = await this.api.putE2EKeys({
          version: 1,
          passphrase: e2eB64(await wrapWithPassphrase(account.raw, passphrase)),
          recovery: e2eB64(await wrapWithRecoveryCode(account.raw, code)),
          ...(await nextProof(account)),
        })
        await this.keep(account)
      },
    }
  }

  private failed() {
    this.state.failures++
    this.state.waitUntil = Date.now() + waitAfter(this.state.failures)
    this.remember()
  }
  private remember() {
    try {
      if (!this.state.failures) localStorage.removeItem(FAILS)
      else
        localStorage.setItem(
          FAILS,
          JSON.stringify({ n: this.state.failures, until: this.state.waitUntil }),
        )
    } catch {
      // No storage.
    }
  }

  /** Opens the account key with the passphrase or the recovery code. Nothing typed is sent. */
  private async open(secret: { passphrase: string } | { code: string }): Promise<Uint8Array> {
    if (Date.now() < this.state.waitUntil) throw new E2EWaitError(this.state.waitUntil)
    await this.status(true)
    const wraps = this.wraps
    if (!wraps) throw new Error('Encryption is not set up on this account')
    try {
      let raw: Uint8Array
      if ('passphrase' in secret)
        raw = await unwrapWithPassphrase(e2eFromB64(wraps.passphrase), secret.passphrase)
      else {
        if (!readRecoveryCode(secret.code)) throw new E2EOpenError()
        raw = await unwrapWithRecoveryCode(e2eFromB64(wraps.recovery), secret.code)
      }
      this.state.failures = 0
      this.state.waitUntil = 0
      this.remember()
      return raw
    } catch (e) {
      if (!(e instanceof E2EOpenError)) throw e
      this.failed()
      throw new E2EWrongSecretError('passphrase' in secret ? 'passphrase' : 'code')
    }
  }

  /** Unlocks this device: every encrypted book of the account opens from now on. */
  async unlock(secret: { passphrase: string } | { code: string }) {
    const raw = await this.open(secret)
    await this.keep({ ...(await accountKeyFrom(raw)), raw })
    // A wrap that costs a guesser less than a new one would (made with PBKDF2, or before the
    // cost was raised) is made again now, while the passphrase is at hand. If that fails the
    // device is unlocked all the same, and the next unlock tries again.
    const wrap = this.wraps?.passphrase
    if ('passphrase' in secret && wrap && !passphraseWrapIsCurrent(e2eFromB64(wrap)))
      await this.replace(raw, { passphrase: secret.passphrase }).catch(() => undefined)
  }

  /**
   * The account key's bytes, to wrap again: from the device where it keeps them (no secret
   * needed), otherwise opened with the current passphrase or the recovery code.
   */
  private async raw(current?: { passphrase: string } | { code: string }): Promise<Uint8Array> {
    if (this.account?.raw) return this.account.raw
    if (!current) throw new E2ELockedError()
    return this.open(current)
  }

  /** Whether changing the passphrase or the code here needs one of the current secrets typed. */
  get needsCurrent() {
    return !this.account?.raw
  }

  private async replace(
    raw: Uint8Array,
    next: { passphrase?: string; code?: string },
  ): Promise<void> {
    await this.status(true)
    const wraps = this.wraps
    if (!wraps) throw new Error('Encryption is not set up on this account')
    const account = await accountKeyFrom(raw)
    this.wraps = await this.api.putE2EKeys({
      version: wraps.version + 1,
      passphrase: next.passphrase
        ? e2eB64(await wrapWithPassphrase(raw, next.passphrase))
        : wraps.passphrase,
      recovery: next.code ? e2eB64(await wrapWithRecoveryCode(raw, next.code)) : wraps.recovery,
      // A new salt each time: the proof sent now is spent once used (EE-23).
      ...(await nextProof(account)),
      proof: await proofFor(account, wraps),
    })
  }

  /**
   * Replaces the account key itself (EE-18): a new key, wrapped by a new passphrase and a new
   * recovery code, and every encrypted book's key wrapped again by it, Recently deleted ones too,
   * in one change Shiro Cloud takes whole or not at all. Whoever had the old passphrase or code
   * and a copy of Shiro Cloud's data from before can no longer open the account key from what
   * Shiro Cloud holds now; the books' own keys stay what they were (`Cloud.rekeyBook` makes a
   * book again under a new one). The writer's other devices are asked to unlock again.
   */
  async replaceKeys(
    passphrase: string,
    current?: { passphrase: string } | { code: string },
  ): Promise<E2EReplacement> {
    const raw = await this.raw(current)
    await this.status(true)
    const wraps = this.wraps
    if (!wraps) throw new Error('Encryption is not set up on this account')
    const old = await accountKeyFrom(raw)
    const next = await newAccountKey()
    const code = newRecoveryCode()
    return {
      code,
      finish: async () => {
        const { books } = await this.api.e2eBookKeys()
        const wrapped: Record<string, string> = {}
        for (const b of books)
          wrapped[b.id] = e2eB64(
            await wrapBookKey(next, await unwrapBookKey(old, e2eFromB64(b.key))),
          )
        this.wraps = await this.api.putE2EKeys({
          version: wraps.version + 1,
          passphrase: e2eB64(await wrapWithPassphrase(next.raw, passphrase)),
          recovery: e2eB64(await wrapWithRecoveryCode(next.raw, code)),
          ...(await nextProof(next)),
          proof: await proofFor(old, wraps),
          books: wrapped,
        })
        await this.keep(next)
      },
    }
  }

  /** A new passphrase. The books and the recovery code are untouched. */
  async changePassphrase(next: string, current?: { passphrase: string } | { code: string }) {
    await this.replace(await this.raw(current), { passphrase: next })
  }

  /** A new recovery code; the old one stops working. Returns it, to show once. */
  async newRecoveryCode(current?: { passphrase: string } | { code: string }): Promise<string> {
    const code = newRecoveryCode()
    await this.replace(await this.raw(current), { code })
    return code
  }

  /**
   * A new book's key, wrapped for Shiro Cloud to hold, and the id of the account key that wrapped
   * it: Shiro Cloud refuses it if the account's keys were replaced meanwhile.
   */
  async newBook() {
    if (!this.account) throw new E2ELockedError()
    return { ...(await newBookKey(this.account)), keyId: await accountKeyId(this.account) }
  }

  /** An encrypted book's keys, opened from what its row carries. */
  bookKeys(p: Pick<CloudProject, 'id' | 'key'>): Promise<BookKeys> {
    const account = this.account
    if (!account) return Promise.reject(new E2ELockedError())
    if (!p.key) return Promise.reject(new Error('This book has no key'))
    let k = this.books.get(p.id)
    if (!k) {
      k = openBookKey(account, e2eFromB64(p.key)).catch(async (e: unknown) => {
        // A key that no longer opens the books: replaced on another device, most likely.
        if (e instanceof E2EOpenError && (await this.status(true).catch(() => false)))
          if (this.state.replaced) throw new E2EKeyReplacedError()
        throw e
      })
      this.books.set(p.id, k)
      k.catch(() => this.books.delete(p.id))
    }
    return k
  }
}
