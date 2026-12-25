import {
  BACKUP_PASSPHRASE_MIN,
  BackupKeyError,
  BackupKeys,
  backupKey,
  CloudError,
  newId,
  openBackup,
  openLabel,
  sealBackup,
  sealLabel,
  Vault,
  type BackupKey,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { useBackend, type BackupSet, type BackupState } from '../backend/types'
import { isSecretLocked, onSecretsUnlocked, requestSecretAccess } from '../secrets/gate'
import { BACKUP_PASSPHRASE_SECRET } from '../secrets/names'
import { useWorkspaceStore } from './workspace'

/** Where the encrypted backup's passphrase lives: the OS keychain on desktop. */
const PASSPHRASE = BACKUP_PASSPHRASE_SECRET
/** The copy last sent to the cloud, by project id. */
const SENT = 'shiro.cloudBackups'
/** An open project goes to the cloud at most this often; a closed one as soon as it is copied. */
export const CLOUD_EVERY_MS = 60 * 60 * 1000

export interface CloudCopy {
  id: string
  project: string
  /** Null when the passphrase does not open its label. */
  title: string | null
  size: number
  createdAt: string
}

function loadSent(): Record<string, { file: string; at: string }> {
  try {
    return JSON.parse(localStorage.getItem(SENT) ?? '{}') as Record<
      string,
      { file: string; at: string }
    >
  } catch {
    return {}
  }
}

/**
 * Backups of local projects (desktop): the local copies Rust makes, their settings and restore,
 * and the optional encrypted copy in Shiro Cloud for signed-in writers, sealed with a passphrase
 * that never leaves this computer.
 */
export const useBackupsStore = defineStore('backups', () => {
  const backend = useBackend()
  const workspace = useWorkspaceStore()
  const backups = backend.backups ?? null
  const cloud = backend.cloud ?? null

  const state = ref<BackupState | null>(null)
  const sets = shallowRef<BackupSet[]>([])
  /** What is running: `now`, `folder`, or the file being restored. */
  const busy = ref<string | null>(null)
  const error = ref<null | 'inside' | 'restore' | 'failed'>(null)
  let stop: (() => void) | null = null

  async function load() {
    if (!backups) return
    const [s, l] = await Promise.all([backups.state(), backups.list()])
    state.value = s
    sets.value = l
  }

  /** Keeps the settings live and sends new copies to the cloud, for as long as the app runs. */
  async function start() {
    if (!backups || stop) return
    stop = () => {}
    stop = await backups.onChange(() => {
      void load().then(() => cloudSync())
    })
    await load()
    await cloudLoad()
    void cloudSync()
  }

  async function run<T>(what: string, fn: () => Promise<T>): Promise<T | undefined> {
    busy.value = what
    error.value = null
    try {
      return await fn()
    } catch (e) {
      error.value = String(e).includes('inside') ? 'inside' : 'failed'
      return undefined
    } finally {
      busy.value = null
    }
  }

  async function set(change: Parameters<NonNullable<typeof backups>['set']>[0]) {
    if (!backups) return
    const s = await run('set', () => backups.set(change))
    if (s) state.value = s
    await load()
  }

  async function pickFolder() {
    if (!backups) return
    const s = await run('folder', () => backups.pickFolder())
    if (s) state.value = s
    await load()
  }

  async function now(id: string) {
    if (!backups) return
    const s = await run('now', () => backups.now(id))
    if (s) state.value = s
    await load()
  }

  /**
   * Gives a restored project its own title, so Home tells it from the original, and lists it.
   * `retitle` turns the old title into the new one. It gets its own project id too, as a
   * duplicate does: copies are kept by that id, and with the original's id the two projects
   * shared one set of copies, where the rotation could keep the restored book's copy of a day
   * and remove the real book's.
   */
  async function adopt(id: string, retitle: (title: string) => string) {
    const v = await Vault.open(await backend.fs(id))
    await v.saveProject({ id: newId(), title: retitle(v.project.title) })
    await workspace.refresh()
    return id
  }

  async function restore(file: string, retitle: (title: string) => string) {
    if (!backups) return undefined
    const id = await run(file, () => backups.restore(file))
    if (!id) {
      error.value = 'restore'
      return undefined
    }
    return adopt(id, retitle)
  }

  async function restoreFile(retitle: (title: string) => string) {
    if (!backups?.restoreFile) return undefined
    const id = await run('file', () => backups.restoreFile!())
    if (!id) {
      if (id === undefined) error.value = 'restore'
      return undefined
    }
    return adopt(id, retitle)
  }

  // ---------------------------------------------------------------- encrypted cloud backup

  const signedIn = computed(() => !!cloud?.state.account && !cloud.state.offlineMode)
  /** True when this computer holds the passphrase, so new copies go to the cloud. */
  const cloudOn = ref(false)
  const cloudList = shallowRef<CloudCopy[] | null>(null)
  const cloudError = ref<null | 'short' | 'mismatch' | 'passphrase' | 'full' | 'failed'>(null)
  const cloudSending = ref(false)
  const lastSent = ref<string | null>(null)
  let keys: BackupKeys | null = null
  let seal: Promise<BackupKey> | null = null

  /**
   * The passphrase is saved but the keychain holding it is locked: copies wait, the page says so.
   * Cloud backups stay on: locked is never the same as off.
   */
  const cloudLocked = ref(false)

  /** Whether cloud backups are on, from the secrets' status: nothing is read at launch. */
  async function cloudLoad() {
    const secrets = backend.secrets
    const sent = Object.values(loadSent()).map((s) => s.at)
    lastSent.value = sent.sort().pop() ?? null
    if (keys) return
    if (secrets?.status) {
      try {
        const st = await secrets.status([PASSPHRASE])
        cloudOn.value = !!st.items[PASSPHRASE]?.saved
        cloudLocked.value = cloudOn.value && st.access !== 'ok'
        return
      } catch {
        // Fall back to reading it.
      }
    }
    await readPassphrase(false)
  }

  /** The passphrase, read once; `ask` only on the writer's action. Null when absent or locked. */
  async function readPassphrase(ask: boolean): Promise<string | null> {
    if (keys) return keys.passphrase
    let pass: string | null
    try {
      pass = (await backend.secrets?.get(PASSPHRASE, { ask })) ?? null
    } catch (e) {
      if (isSecretLocked(e)) {
        cloudOn.value = true
        cloudLocked.value = true
      }
      return null
    }
    cloudLocked.value = false
    cloudOn.value = !!pass
    if (pass) keys = new BackupKeys(pass)
    return pass
  }

  /** Continue on the locked row: explains, opens the keychain, then sends what waits. */
  async function cloudUnlock() {
    if ((await requestSecretAccess()) !== 'ok') return
    if (await readPassphrase(false)) void cloudSync()
  }
  onSecretsUnlocked(() => {
    if (cloudLocked.value)
      void readPassphrase(false).then((p) => {
        if (p) void cloudSync()
      })
  })

  async function cloudEnable(passphrase: string, again: string) {
    cloudError.value = null
    if (passphrase.length < BACKUP_PASSPHRASE_MIN) cloudError.value = 'short'
    else if (passphrase !== again) cloudError.value = 'mismatch'
    if (cloudError.value) return false
    await backend.secrets?.set(PASSPHRASE, passphrase)
    keys = new BackupKeys(passphrase)
    cloudLocked.value = false
    seal = null
    cloudOn.value = true
    await cloudSync(true)
    return true
  }

  /** Stops sending copies. The copies already in the cloud stay until the writer deletes them. */
  async function cloudDisable() {
    await backend.secrets?.remove(PASSPHRASE)
    cloudOn.value = false
    cloudLocked.value = false
    keys = null
    seal = null
    cloudList.value = null
  }

  /**
   * Sends each project's newest local copy to the cloud when it changed: at most hourly while the
   * project is open, right away once it is closed, and everything when `all` is set.
   */
  async function cloudSync(all = false) {
    if (!backups || !cloud || !cloudOn.value || !signedIn.value || !state.value) return
    // The session is locked too: nothing goes to Shiro's servers until the writer opens it.
    if (cloud.state.locked || cloudSending.value) return
    // Read without asking: a locked keychain skips this pass and the page shows why.
    const pass = await readPassphrase(false)
    if (!pass || cloudSending.value) return
    const sent = loadSent()
    cloudSending.value = true
    try {
      for (const [id, st] of Object.entries(state.value.status)) {
        if (!st.file || sent[id]?.file === st.file) continue
        const last = sent[id]
        const open = workspace.currentId === id
        if (!all && open && last && Date.now() - Date.parse(last.at) < CLOUD_EVERY_MS) continue
        const set = sets.value.find((s) => s.projectId === id)
        if (!set) continue
        seal ??= backupKey(pass)
        const k = await seal
        const data = await sealBackup(await backups.read(st.file), k)
        await cloud.api.putBackup(set.project, await sealLabel(set.title, k), data)
        const at = new Date().toISOString()
        sent[id] = { file: st.file, at }
        try {
          localStorage.setItem(SENT, JSON.stringify(sent))
        } catch {
          // Storage may be blocked; the copy is sent again next time, which is harmless.
        }
        lastSent.value = at
      }
      cloudError.value = null
    } catch (e) {
      cloudError.value = e instanceof CloudError && e.status === 413 ? 'full' : 'failed'
    } finally {
      cloudSending.value = false
    }
  }

  /** Lists the cloud copies, with titles opened by the passphrase (asked for on a new computer). */
  async function cloudBrowse(passphrase?: string) {
    if (!cloud) return
    if (passphrase) keys = new BackupKeys(passphrase)
    // Show is the writer's action: the saved passphrase may be read, explaining first.
    else if (!keys && cloudOn.value) await readPassphrase(true)
    if (!keys) return
    cloudError.value = null
    try {
      const list = await cloud.api.backups()
      const k = keys
      const titles = await Promise.all(list.map((b) => openLabel(b.label, k).catch(() => null)))
      if (list.length && titles.every((t) => t === null)) {
        cloudError.value = 'passphrase'
        if (!cloudOn.value) keys = null
        return
      }
      cloudList.value = list.map((b, i) => ({
        id: b.id,
        project: b.project,
        title: titles[i] ?? null,
        size: b.size,
        createdAt: b.createdAt,
      }))
    } catch {
      cloudError.value = 'failed'
    }
  }

  async function cloudRestore(copy: CloudCopy, retitle: (title: string) => string) {
    if (!cloud || !backups || !keys) return undefined
    busy.value = copy.id
    cloudError.value = null
    try {
      const zip = await openBackup(await cloud.api.getBackup(copy.id), keys)
      const id = await backups.restoreBytes(copy.title ?? 'Restored', zip)
      return await adopt(id, retitle)
    } catch (e) {
      cloudError.value = e instanceof BackupKeyError ? 'passphrase' : 'failed'
      return undefined
    } finally {
      busy.value = null
    }
  }

  async function cloudDelete(copy: CloudCopy) {
    if (!cloud) return
    await cloud.api.deleteBackup(copy.id).catch(() => (cloudError.value = 'failed'))
    cloudList.value = cloudList.value?.filter((c) => c.id !== copy.id) ?? null
  }

  return {
    available: !!backups,
    state,
    sets,
    busy,
    error,
    load,
    start,
    set,
    pickFolder,
    now,
    restore,
    restoreFile,
    canPickFile: !!backups?.restoreFile,
    canCloud: !!cloud,
    signedIn,
    cloudOn,
    cloudList,
    cloudError,
    cloudSending,
    lastSent,
    cloudLoad,
    cloudLocked,
    cloudUnlock,
    cloudEnable,
    cloudDisable,
    cloudSync,
    cloudBrowse,
    cloudRestore,
    cloudDelete,
  }
})
