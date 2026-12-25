import { Vault } from '@shiro/core'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { beforeEach, describe, expect, it } from 'vitest'
import { BackendKey } from '../src/backend/types'
import { MemoryBackend } from '../src/backend/memory'
import { withCloud } from '../src/cloud/backend'
import { Cloud } from '../src/cloud/cloud'
import { useAccountStore } from '../src/stores/account'
import { useAiStore } from '../src/stores/ai'
import { useEncryptionStore } from '../src/stores/encryption'
import { useWorkspaceStore } from '../src/stores/workspace'
import { memorySecrets } from './cloud-server'
import { e2eServer } from './e2e-server'

// End-to-end encrypted books as the screens drive them (docs/sync/e2e.md, Writer experience): the
// encryption store's dialogs, the book's own switches, and what Home and Publish › Storage call.

const PASSPHRASE = 'tide pools at low water, 1987'
const CANARY = 'The heron stood where the ferry used to land.'

type Server = ReturnType<typeof e2eServer>

async function device(s: Server, name = 'Test', noEncryptedBooks = false) {
  const cloud = new Cloud({
    device: name,
    fetch: s.fetch,
    persist: false,
    secrets: memorySecrets(),
    provider: s.provider,
    e2e: { WebSocket: s.Socket, flushDelay: 10, retryDelay: 20, settleDelay: 20 },
  })
  await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
  // The account as Shiro Cloud describes it once encrypted books are on.
  await cloud.refreshAccount()
  const backend = withCloud(new MemoryBackend({ projects: {} }), cloud)
  backend.noEncryptedBooks = noEncryptedBooks
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(createPinia())
  return app.runWithContext(() => ({
    cloud,
    backend,
    account: useAccountStore(),
    workspace: useWorkspaceStore(),
    encryption: useEncryptionStore(),
    ai: useAiStore(),
  }))
}

async function until(what: () => boolean | Promise<boolean>, ms = 5000) {
  const end = Date.now() + ms
  while (!(await what())) {
    if (Date.now() > end) throw new Error('Waited too long')
    await new Promise((r) => setTimeout(r, 10))
  }
}

type Device = Awaited<ReturnType<typeof device>>

/** Answers the setup dialog as the writer would: a passphrase, then the code kept. */
async function setUp(d: Device) {
  const asked = d.encryption.ready()
  await until(() => d.encryption.dialog === 'setup')
  const setup = await d.encryption.begin(PASSPHRASE)
  await setup.finish()
  d.encryption.close(true)
  expect(await asked).toBe(true)
  return setup.code
}

/** A new encrypted book with one scene, made as the create page makes it. */
async function makeBook(d: Device, title = 'Low Water') {
  const id = (await d.workspace.create({
    title,
    type: 'novel',
    language: 'en',
    storage: 'cloud',
    e2e: true,
  }))!
  const v = await Vault.open(await d.backend.fs(id))
  const ch = await v.createFolder(v.manuscript.id, 'Chapter 1')
  const sc = await v.createScene(ch.id, 'Arrival')
  await v.saveScene(sc.id, CANARY)
  await d.cloud.flush(id)
  return id
}

describe('Encrypted books on the screens', () => {
  beforeEach(() => localStorage.clear())

  it('offers them to a signed-in account, sets encryption up once, then makes a book', async () => {
    const s = e2eServer()
    const d = await device(s)
    expect(d.encryption.available).toBe(true)
    expect(await d.encryption.check()).toBe(false)
    await setUp(d)
    expect(d.encryption.unlocked).toBe(true)
    expect(d.encryption.isSetUp).toBe(true)
    // Ready again asks nothing.
    expect(await d.encryption.ready()).toBe(true)
    expect(d.encryption.dialog).toBeNull()

    const id = await makeBook(d)
    const listed = d.workspace.projects.find((p) => p.id === id)!
    expect(listed).toMatchObject({ title: 'Low Water', storage: 'cloud', e2e: true })
    expect(listed.locked).toBeUndefined()
    expect(JSON.stringify(s.held())).not.toContain('Low Water')
  })

  it('are listed and not opened by an app built without them (the iPhone app)', async () => {
    const s = e2eServer()
    const mac = await device(s, 'Mac')
    await setUp(mac)
    const id = await makeBook(mac)

    const iphone = await device(s, 'iPhone', true)
    await iphone.workspace.refresh()
    expect(iphone.encryption.available).toBe(false)
    expect(iphone.workspace.projects.find((p) => p.id === id)).toMatchObject({
      e2e: true,
      locked: true,
    })
    const opened = iphone.workspace.open(id)
    await until(() => iphone.encryption.dialog === 'elsewhere')
    iphone.encryption.close(false)
    expect(await opened).toBe(false)
    expect(iphone.workspace.currentId).toBeNull()
  })

  it('backing out of the setup makes nothing', async () => {
    const s = e2eServer()
    const d = await device(s)
    const asked = d.encryption.ready()
    await until(() => d.encryption.dialog === 'setup')
    d.encryption.close(false)
    expect(await asked).toBe(false)
    expect(d.encryption.unlocked).toBe(false)
    expect(await d.encryption.check(true)).toBe(false)
  })

  it('keeps Shiro’s hosted AI off in the book until the writer allows it there', async () => {
    const s = e2eServer()
    const d = await device(s)
    await setUp(d)
    const id = await makeBook(d)
    expect(await d.workspace.open(id)).toBe(true)
    expect(d.encryption.inSealedBook).toBe(true)
    expect(d.encryption.hostedOff).toBe(true)
    expect(d.ai.hostedAi).toBe(false)

    // Turning it on asks first; "Keep it off" changes nothing.
    const no = d.encryption.setHostedAi(true)
    await until(() => d.encryption.dialog === 'hostedAi')
    d.encryption.close(false)
    expect(await no).toBe(false)
    expect(d.encryption.hostedOff).toBe(true)

    const yes = d.encryption.setHostedAi(true)
    await until(() => d.encryption.dialog === 'hostedAi')
    d.encryption.close(true)
    expect(await yes).toBe(true)
    expect(d.encryption.hostedOff).toBe(false)
    expect(d.workspace.vault!.project.hostedAi).toBe(true)
    // Settings › Encryption reads the same switch, and turns it off without asking.
    expect(await d.encryption.bookAi(id)).toBe(true)
    expect(await d.encryption.setBookAi(id, false)).toBe(true)
    expect(d.encryption.hostedOff).toBe(true)
  })

  it('asks once in each book before readable pages are shared from it', async () => {
    const s = e2eServer()
    const d = await device(s)
    await setUp(d)
    const id = await makeBook(d)
    await d.workspace.open(id)

    const no = d.encryption.mayShare()
    await until(() => d.encryption.dialog === 'share')
    d.encryption.close(false)
    expect(await no).toBe(false)

    const yes = d.encryption.mayShare()
    await until(() => d.encryption.dialog === 'share')
    d.encryption.close(true)
    expect(await yes).toBe(true)
    // Told once: the next share goes through.
    expect(await d.encryption.mayShare()).toBe(true)
    expect(d.encryption.dialog).toBeNull()
  })

  it('asks the same before an encrypted book that is not open joins the author page', async () => {
    const s = e2eServer()
    const d = await device(s)
    await setUp(d)
    const id = await makeBook(d)
    const plain = (await d.workspace.create({
      title: 'Open Water',
      type: 'novel',
      language: 'en',
      storage: 'cloud',
    }))!
    // A readable book asks nothing.
    expect(await d.encryption.mayShareBooks([plain])).toBe(true)
    expect(d.encryption.dialog).toBeNull()

    const no = d.encryption.mayShareBooks([plain, id])
    await until(() => d.encryption.dialog === 'share')
    d.encryption.close(false)
    expect(await no).toBe(false)

    const yes = d.encryption.mayShareBooks([plain, id])
    await until(() => d.encryption.dialog === 'share')
    d.encryption.close(true)
    expect(await yes).toBe(true)
    // Written in the book: asked once, here and in the book itself.
    expect(await d.encryption.mayShareBooks([id])).toBe(true)
    await d.workspace.open(id)
    expect(await d.encryption.mayShare()).toBe(true)
    expect(d.encryption.dialog).toBeNull()
  })

  it('locks this device, lists the book as locked, and opens it again with the passphrase', async () => {
    const s = e2eServer()
    const d = await device(s)
    await setUp(d)
    const id = await makeBook(d)
    await d.workspace.open(id)
    await until(async () => (await d.encryption.lock()) === 'done')
    expect(d.encryption.unlocked).toBe(false)
    expect(d.workspace.currentId).toBeNull()
    const locked = d.workspace.projects.find((p) => p.id === id)!
    expect(locked).toMatchObject({ e2e: true, locked: true })
    expect(locked.title).not.toBe('Low Water')

    // Opening it asks to unlock; "Not now" opens nothing.
    const no = d.workspace.open(id)
    await until(() => d.encryption.dialog === 'unlock')
    d.encryption.close(false)
    expect(await no).toBe(false)

    const yes = d.workspace.open(id)
    await until(() => d.encryption.dialog === 'unlock')
    await expect(d.encryption.unlock({ passphrase: 'not the passphrase at all' })).rejects.toThrow()
    await d.encryption.unlock({ passphrase: PASSPHRASE })
    d.encryption.close(true)
    expect(await yes).toBe(true)
    expect(d.workspace.current).toMatchObject({ title: 'Low Water', e2e: true })
    const v = d.workspace.vault!
    await until(() => v.scenes().length === 1)
    expect(v.bodyOf(v.scenes()[0]!.id)).toContain(CANARY)
  })

  it('encrypts a readable cloud book from Publish › Storage, and removes encryption again', async () => {
    const s = e2eServer()
    const d = await device(s)
    const plain = (await d.workspace.create({
      title: 'Low Water',
      type: 'novel',
      language: 'en',
      storage: 'cloud',
    }))!
    const v0 = await Vault.open(await d.backend.fs(plain))
    const ch = await v0.createFolder(v0.manuscript.id, 'Chapter 1')
    await v0.saveScene((await v0.createScene(ch.id, 'Arrival')).id, CANARY)
    await d.cloud.flush(plain)
    await d.workspace.open(plain)

    // Encrypting sets encryption up first, here for the first time.
    const made = d.encryption.convert(true)
    await until(() => d.encryption.dialog === 'setup')
    const setup = await d.encryption.begin(PASSPHRASE)
    await setup.finish()
    d.encryption.close(true)
    const sealed = (await made)!
    expect(sealed).not.toBe(plain)
    expect(d.workspace.projects.map((p) => p.id)).toEqual([sealed])
    expect(d.workspace.projects[0]).toMatchObject({ title: 'Low Water', e2e: true })

    expect(await d.workspace.open(sealed)).toBe(true)
    const v1 = d.workspace.vault!
    expect(v1.bodyOf(v1.scenes()[0]!.id)).toContain(CANARY)

    const back = (await d.encryption.convert(false))!
    expect(d.workspace.projects.map((p) => p.id)).toEqual([back])
    expect(d.workspace.projects[0]!.e2e).toBeUndefined()
    expect(await d.workspace.open(back)).toBe(true)
    const v2 = d.workspace.vault!
    expect(v2.bodyOf(v2.scenes()[0]!.id)).toContain(CANARY)
  })
})
