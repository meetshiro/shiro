import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useBackend } from '../backend/types'
import { E2EWaitError, E2EWrongSecretError, type E2ESetup } from '../cloud/e2e-keys'
import { typeOf, Vault } from '@shiro/core'
import { saveEverything } from '../composables/saving'
import { useAccountStore } from './account'
import { useWorkspaceStore } from './workspace'

/** What a dialog of encrypted books is open for. */
export type EncryptionDialog =
  /** Setting encryption up, the first time an encrypted book is made or converted. */
  | 'setup'
  /** Unlocking this device: the passphrase, or the recovery code. */
  | 'unlock'
  /** "What changes?": the four lines, to read. */
  | 'about'
  /** Allowing Shiro's hosted AI in the open encrypted book. */
  | 'hostedAi'
  /** The first deliberate share of readable content from the open encrypted book. */
  | 'share'
  /** This app is built without encrypted books: where they open instead. */
  | 'elsewhere'

/** Why an unlock or a change did not go through, for the dialog to say. */
export type EncryptionProblem =
  | { kind: 'wrong'; what: 'passphrase' | 'code' }
  | { kind: 'wait'; until: number }
  | { kind: 'offline' }
  | { kind: 'failed'; message: string }

export function encryptionProblem(e: unknown): EncryptionProblem {
  if (e instanceof E2EWrongSecretError) return { kind: 'wrong', what: e.what }
  if (e instanceof E2EWaitError) return { kind: 'wait', until: e.until }
  const code = (e as { code?: unknown })?.code
  if (code === 'offline' || code === 'locked' || (e as { status?: unknown })?.status === 0)
    return { kind: 'offline' }
  return { kind: 'failed', message: e instanceof Error ? e.message : String(e) }
}

/**
 * End-to-end encrypted books in the app (docs/sync/e2e.md, Writer experience): whether this
 * account and device can make and open them, the dialogs that set encryption up and unlock a
 * device, and the open book's own choices (Shiro's hosted AI, off until the writer allows it).
 */
export const useEncryptionStore = defineStore('encryption', () => {
  const backend = useBackend()
  const cloud = backend.cloud ?? null
  const account = useAccountStore()
  const workspace = useWorkspaceStore()

  /** The iPhone app: encrypted books are listed here, and open in Shiro elsewhere. */
  const leftOut = !!backend.noEncryptedBooks
  /** Encrypted books are offered to any account signed in to Shiro Cloud. */
  const available = computed(() => !!cloud && !!account.account && !leftOut)
  /** The account has encryption set up; null until Shiro Cloud was asked. */
  const isSetUp = computed(() => cloud?.e2e.state.setUp ?? null)
  const unlocked = computed(() => !!cloud?.e2e.state.unlocked)
  /** Wrong tries in a row here, and until when the next one waits. */
  const failures = computed(() => cloud?.e2e.state.failures ?? 0)
  const waitUntil = computed(() => cloud?.e2e.state.waitUntil ?? 0)
  /** Changing the passphrase or the code here asks for one of the current secrets (a browser). */
  const needsCurrent = () => cloud?.e2e.needsCurrent ?? true

  const dialog = ref<EncryptionDialog | null>(null)
  let answer: ((ok: boolean) => void) | null = null

  /** Opens a dialog and resolves with how it ended. One at a time: a second one ends the first. */
  function ask(kind: EncryptionDialog): Promise<boolean> {
    answer?.(false)
    return new Promise<boolean>((resolve) => {
      answer = resolve
      dialog.value = kind
    })
  }
  /** A dialog ended: `ok` when it did what it was opened for. */
  function close(ok = false) {
    dialog.value = null
    const a = answer
    answer = null
    a?.(ok)
  }

  /** Asks Shiro Cloud whether the account has encryption set up (once, then as remembered). */
  async function check(force = false): Promise<boolean | null> {
    if (!cloud || !available.value) return null
    try {
      return await cloud.e2e.status(force)
    } catch {
      return cloud.e2e.state.setUp
    }
  }

  /**
   * Makes this device able to make and open encrypted books: sets encryption up the first time,
   * unlocks otherwise. False when the writer backed out, or Shiro Cloud cannot be reached.
   */
  async function ready(): Promise<boolean> {
    if (!cloud) return false
    if (leftOut) return ask('elsewhere')
    if (cloud.e2e.state.unlocked) return true
    const has = await check()
    if (has === null) return false
    return ask(has ? 'unlock' : 'setup')
  }

  /** Starts the setup: the recovery code to show; nothing is stored until its `finish`. */
  function begin(passphrase: string): Promise<E2ESetup> {
    if (!cloud) throw new Error('offline')
    return cloud.e2e.setUp(passphrase)
  }

  async function unlock(secret: { passphrase: string } | { code: string }) {
    if (!cloud) throw new Error('offline')
    await cloud.e2e.unlock(secret)
    // The books' own titles and words, now that their cards open.
    await workspace.refresh()
  }

  /**
   * "Lock now": this device forgets the key and its copies of encrypted books. 'waiting' when a
   * copy holds changes Shiro Cloud does not have yet; `force` locks all the same and keeps that
   * copy here, to go up after the next unlock.
   */
  async function lock(force = false): Promise<'done' | 'waiting'> {
    if (!cloud) return 'done'
    if (workspace.current?.e2e) {
      if (!(await saveEverything())) return 'waiting'
      await cloud.flush(workspace.currentId!).catch(() => undefined)
      workspace.close()
    }
    const r = await cloud.lockE2E(force)
    if (r === 'done') await workspace.refresh()
    return r
  }

  async function changePassphrase(
    next: string,
    current?: { passphrase: string } | { code: string },
  ) {
    if (!cloud) throw new Error('offline')
    await cloud.e2e.changePassphrase(next, current)
  }
  async function newRecoveryCode(current?: { passphrase: string } | { code: string }) {
    if (!cloud) throw new Error('offline')
    return cloud.e2e.newRecoveryCode(current)
  }
  /**
   * Replaces the account's keys (docs/sync/e2e.md, Replacing the keys): the new recovery code to
   * show, and what stores everything once the writer kept it.
   */
  async function replaceKeys(next: string, current?: { passphrase: string } | { code: string }) {
    if (!cloud) throw new Error('offline')
    const r = await cloud.e2e.replaceKeys(next, current)
    return {
      code: r.code,
      finish: async () => {
        await r.finish()
        // Every book's key came back wrapped by the new account key: the list is read again.
        await workspace.refresh()
      },
    }
  }
  /** The keys this device held were replaced on another device, and forgotten here. */
  const replaced = computed(() => !!cloud?.e2e.state.replaced)

  // ---------------------------------------------------------------- the open book

  /** The open book is end-to-end encrypted. */
  const inSealedBook = computed(() => !!workspace.current?.e2e)
  /** The writer allowed Shiro's hosted AI in the open encrypted book (kept in the book). */
  const hostedAi = ref(false)
  /** The writer was told once, in the open book, that what they share is stored readable. */
  const shareTold = ref(false)
  watch(
    () => [workspace.currentId, workspace.version] as const,
    () => {
      const p = workspace.vault?.project
      hostedAi.value = !!p?.hostedAi
      shareTold.value = !!p?.sharedReadable
    },
    { immediate: true },
  )
  /** Shiro's hosted AI is off because the open book is encrypted and the switch is off. */
  const hostedOff = computed(() => inSealedBook.value && !hostedAi.value)

  /** Turns Shiro's hosted AI on or off in the open encrypted book; on asks first. */
  async function setHostedAi(on: boolean): Promise<boolean> {
    const v = workspace.vault
    if (!v || !inSealedBook.value) return false
    if (on && !(await ask('hostedAi'))) return false
    await v.saveProject({ hostedAi: on })
    hostedAi.value = on
    return true
  }

  /** What the share dialog is asked for: readers (and Kindle), or a template for My library. */
  const shareFor = ref<'readers' | 'library'>('readers')

  /**
   * Before chosen content of an encrypted book is stored readable on Shiro Cloud (a reader
   * round, the author page, Send to Kindle, a template saved to My library, which follows the
   * writer to every device): one confirm, the first time in each book. True in a book that is
   * not encrypted.
   */
  async function mayShare(what: 'readers' | 'library' = 'readers'): Promise<boolean> {
    const v = workspace.vault
    if (!v || !inSealedBook.value || shareTold.value) return true
    shareFor.value = what
    if (!(await ask('share'))) return false
    await v.saveProject({ sharedReadable: true })
    shareTold.value = true
    return true
  }

  /**
   * The same for books that are not open (the author page shows each book's title, description
   * and cover): one confirm for the encrypted ones not confirmed yet, written into each. True
   * when none of them is encrypted.
   */
  async function mayShareBooks(ids: string[]): Promise<boolean> {
    const untold: (Vault | null)[] = []
    for (const id of ids) {
      const p = workspace.projects.find((x) => x.id === id)
      if (!p?.e2e) continue
      const open = workspace.currentId === id ? workspace.vault : null
      // A book that does not open is asked about all the same: its title is still shared.
      const v =
        open ??
        (await backend.fs(id).then(
          (fs) => Vault.open(fs, p.title),
          () => null,
        ))
      if (!v?.project.sharedReadable) untold.push(v)
    }
    if (!untold.length) return true
    shareFor.value = 'readers'
    if (!(await ask('share'))) return false
    for (const v of untold) await v?.saveProject({ sharedReadable: true })
    if (workspace.vault?.project.sharedReadable) shareTold.value = true
    return true
  }

  /**
   * Whether Shiro's hosted AI is allowed in an encrypted book of the list (Settings ›
   * Encryption): read from the book itself, which this device opens for it.
   */
  async function bookAi(id: string): Promise<boolean> {
    if (workspace.currentId === id && workspace.vault) return !!workspace.vault.project.hostedAi
    const p = workspace.projects.find((x) => x.id === id)
    if (!p) return false
    const v = await Vault.open(await backend.fs(id), p.title)
    return !!v.project.hostedAi
  }
  /** Sets it there; turning it on asks first. False when the writer backed out. */
  async function setBookAi(id: string, on: boolean): Promise<boolean> {
    if (workspace.currentId === id && workspace.vault) return setHostedAi(on)
    const p = workspace.projects.find((x) => x.id === id)
    if (!p?.e2e) return false
    if (on && !(await ask('hostedAi'))) return false
    const v = await Vault.open(await backend.fs(id), p.title)
    await v.saveProject({ hostedAi: on })
    return true
  }

  /**
   * Makes an encrypted book of the open cloud book, or a readable one of the open encrypted book
   * (Publish › Storage): a new book is made and checked, and the open one goes to Recently
   * deleted. Returns the new book's id, or null when the writer backed out of unlocking.
   */
  async function convert(e2e: boolean): Promise<string | null> {
    const v = workspace.vault
    const id = workspace.currentId
    if (!cloud || !v || !id) return null
    if (e2e && !(await ready())) return null
    // What the writer just typed is in the book before it is copied.
    if (!(await saveEverything())) throw new Error('The latest text could not be saved.')
    const p = v.project
    const next = await cloud.convert(id, {
      title: p.title,
      type: typeOf(p),
      language: p.language,
      e2e,
    })
    await workspace.refresh()
    return next
  }

  /**
   * Makes the open encrypted book again under a new book key (Publish › Storage › New key), as
   * converting does: after the account's keys were replaced, the book's own key is the one an old
   * copy of Shiro Cloud's data still opens.
   */
  async function rekey(): Promise<string | null> {
    const id = workspace.currentId
    if (!cloud || !id || !workspace.current?.e2e) return null
    if (!(await ready())) return null
    if (!(await saveEverything())) throw new Error('The latest text could not be saved.')
    const next = await cloud.rekey(id)
    await workspace.refresh()
    return next
  }

  return {
    leftOut,
    replaceKeys,
    replaced,
    rekey,
    available,
    isSetUp,
    unlocked,
    failures,
    waitUntil,
    needsCurrent,
    dialog,
    ask,
    close,
    check,
    ready,
    begin,
    unlock,
    lock,
    changePassphrase,
    newRecoveryCode,
    inSealedBook,
    hostedAi,
    hostedOff,
    setHostedAi,
    bookAi,
    setBookAi,
    convert,
    mayShare,
    mayShareBooks,
    shareFor,
  }
})
