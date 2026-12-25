import {
  bookKeysFromRaw,
  CloudError,
  E2ECardMismatchError,
  e2eB64,
  e2eFromB64,
  MemoryFs,
  passphraseWrapIsCurrent,
  sha256,
  unwrapWithPassphrase,
  Vault,
  wrapWithPassphrase,
  type CloudApi,
} from '@shiro/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { withCloud } from '../src/cloud/backend'
import { Cloud } from '../src/cloud/cloud'
import {
  E2EDowngradedError,
  E2EKeyReplacedError,
  E2ELockedError,
  E2EWrongSecretError,
  passphraseProblem,
} from '../src/cloud/e2e-keys'
import { sealedFiles } from '../src/cloud/e2e-book'
import { memorySecrets } from './cloud-server'
import { e2eServer } from './e2e-server'

const PASSPHRASE = 'tide pools at low water, 1987'
const CANARY = 'The heron stood where the ferry used to land.'

type Server = ReturnType<typeof e2eServer>

function app(s: Server, name: string, secrets: ReturnType<typeof memorySecrets>) {
  return new Cloud({
    device: name,
    fetch: s.fetch,
    persist: false,
    secrets,
    provider: s.provider,
    e2e: { WebSocket: s.Socket, flushDelay: 10, retryDelay: 20, settleDelay: 20 },
  })
}

async function device(s: Server, name = 'Test', secrets = memorySecrets()) {
  const cloud = app(s, name, secrets)
  await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
  return cloud
}

async function until(what: () => boolean | Promise<boolean>, ms = 5000) {
  const end = Date.now() + ms
  while (!(await what())) {
    if (Date.now() > end) throw new Error('Waited too long')
    await new Promise((r) => setTimeout(r, 10))
  }
}

/** A device with encryption set up and one encrypted book holding a scene and a picture. */
async function withBook(s: Server) {
  const a = await device(s)
  const setup = await a.e2e.setUp(PASSPHRASE)
  await setup.finish()
  const backend = withCloud(null, a)
  const id = (await backend.create({
    title: 'Low Water',
    type: 'novel',
    language: 'en',
    storage: 'cloud',
    e2e: true,
  }))!
  const v = await Vault.open(await a.fs(id))
  const ch = await v.createFolder(v.manuscript.id, 'Chapter 1')
  const sc = await v.createScene(ch.id, 'Arrival')
  await v.saveScene(sc.id, CANARY)
  await v.fs.writeBytes('Notes/map.png', new Uint8Array([137, 80, 78, 71, 1, 2, 3]))
  await a.flush(id)
  return { a, id, v, scene: sc.id, code: setup.code, backend }
}

describe('End-to-end encrypted books in the app', () => {
  beforeEach(() => localStorage.clear())

  it('asks for a passphrase of twelve characters and five unrelated words', () => {
    expect(passphraseProblem('short one')).toBe('short')
    expect(passphraseProblem('aaaaaaaaaaaaaa')).toBe('weak')
    // Long enough by its characters, and found at once by anyone who holds the wrapped key.
    expect(passphraseProblem('elizabeth1985')).toBe('weak')
    expect(passphraseProblem('correct horse battery staple')).toBe('weak')
    expect(passphraseProblem(PASSPHRASE)).toBeNull()
  })

  it('keeps the title, the text and the files of an encrypted book from Shiro Cloud', async () => {
    const s = e2eServer()
    const { a, id } = await withBook(s)
    expect(a.isE2E(id)).toBe(true)
    // Shiro Cloud holds a placeholder for the title, the log, and one sealed file.
    expect(s.projects[0]!.title).toBe('Encrypted book')
    expect(s.logs.get(id)!.length).toBeGreaterThan(0)
    expect(s.files.size).toBe(1)
    expect(s.blobs.size).toBe(0)
    expect(s.docs.size).toBe(0)
    const held = s.held()
    for (const plain of ['Low Water', 'heron', 'Arrival', 'Chapter 1', 'map.png'])
      expect(held).not.toContain(plain)
    // The device that made it lists it under its own title, from the card.
    const [mine] = await a.projects()
    expect(mine).toMatchObject({ title: 'Low Water', e2e: true, storage: 'cloud' })
    expect(mine!.locked).toBeUndefined()
  })

  it('opens the book on a second device only once it is unlocked', async () => {
    const s = e2eServer()
    const { id, code } = await withBook(s)
    const b = await device(s, 'Phone')
    expect(await b.e2e.status()).toBe(true)
    expect(await b.projects()).toMatchObject([{ title: 'Encrypted book', locked: true, e2e: true }])
    await expect(b.fs(id)).rejects.toBeInstanceOf(E2ELockedError)
    await expect(b.e2e.unlock({ passphrase: 'not the passphrase at all' })).rejects.toBeInstanceOf(
      E2EWrongSecretError,
    )
    expect(b.e2e.state.failures).toBe(1)
    await b.e2e.unlock({ passphrase: PASSPHRASE })
    expect(b.e2e.state.failures).toBe(0)
    expect((await b.projects())[0]).toMatchObject({ title: 'Low Water', e2e: true })
    const v = await Vault.open(await b.fs(id))
    expect(v.bodyOf(v.scenes()[0]!.id)).toContain('heron')
    expect([...(await v.fs.readBytes('Notes/map.png'))]).toEqual([137, 80, 78, 71, 1, 2, 3])
    // The recovery code opens it too, on a third device.
    const c = await device(s, 'Tablet')
    await c.e2e.unlock({ code })
    expect((await c.projects())[0]!.title).toBe('Low Water')
  })

  it('sends what one device writes to the other, encrypted', async () => {
    const s = e2eServer()
    const { a, id, v, scene } = await withBook(s)
    const b = await device(s, 'Phone')
    await b.e2e.unlock({ passphrase: PASSPHRASE })
    await b.projects()
    const fs = await b.fs(id)
    await v.saveScene(scene, `${CANARY} The tide was out.`)
    await a.flush(id)
    await until(async () => (await Vault.open(fs)).bodyOf(scene).includes('tide was out'))
    expect(s.held()).not.toContain('tide was out')
  })

  it('counts a file as sent when Shiro Cloud already holds its id and keeps what it has', async () => {
    const keys = await bookKeysFromRaw(crypto.getRandomValues(new Uint8Array(32)))
    const data = new Uint8Array([1, 2, 3])
    const refusing = (status: number, code: string) =>
      sealedFiles(
        {
          putE2EFile: () => Promise.reject(new CloudError(status, code, 'refused')),
        } as unknown as CloudApi,
        'b1',
        keys,
      )
    await expect(refusing(409, 'e2e_file').put(await sha256(data), data)).resolves.toBeUndefined()
    // Anything else is still a failure, and the file waits.
    await expect(refusing(413, 'storage').put(await sha256(data), data)).rejects.toBeInstanceOf(
      CloudError,
    )
  })

  it('tells Shiro Cloud which stored files the book still uses', async () => {
    const s = e2eServer()
    const { id } = await withBook(s)
    await until(() => !!s.refs.get(id))
    expect(s.refs.get(id)!.ids).toHaveLength(1)
    expect(s.files.has(`${id}/${s.refs.get(id)!.ids[0]}`)).toBe(true)
  })

  it('keeps a restore point before a large removal and brings the book back to it', async () => {
    const s = e2eServer()
    const { a, id, v } = await withBook(s)
    for (let i = 0; i < 30; i++) await v.fs.write(`Notes/n${i}.md`, `Note ${i}`)
    await a.flush(id)
    // The device agrees with Shiro Cloud: from here a large removal is measured.
    await until(() => (s.refs.get(id)?.seq ?? 0) === s.logs.get(id)!.length)
    await new Promise((r) => setTimeout(r, 60))
    for (let i = 0; i < 30; i++) await v.fs.remove(`Notes/n${i}.md`)
    await a.flush(id)
    await until(() => s.checkpoints.some((c) => c.kind === 'pre-drop'))
    expect(await v.fs.exists('Notes/n3.md')).toBe(false)
    const days = await a.e2eDays(id)
    expect(days).toHaveLength(1)
    const drop = s.checkpoints.find((c) => c.kind === 'pre-drop')!
    const r = await a.e2eRestore(id, drop.id)
    expect(r.written).toBe(30)
    expect(await v.fs.read('Notes/n3.md')).toBe('Note 3')
    // Today's state was kept first, so the bring-back can be undone the same way.
    expect(s.checkpoints.some((c) => c.kind === 'manual')).toBe(true)
  })

  it('locks: forgets the key and closes the book, but never over changes not sent', async () => {
    const s = e2eServer()
    const { a, id, v, scene } = await withBook(s)
    await until(() => !!s.refs.get(id))
    a.setOfflineMode(true)
    await v.saveScene(scene, `${CANARY} Written with no network.`)
    expect(await a.lockE2E()).toBe('waiting')
    expect(a.e2e.state.unlocked).toBe(true)
    a.setOfflineMode(false)
    await a.flush(id)
    await until(async () => (await a.lockE2E()) === 'done')
    expect(a.e2e.state.unlocked).toBe(false)
    expect((await a.projects())[0]).toMatchObject({ title: 'Encrypted book', locked: true })
    await expect(a.fs(id)).rejects.toBeInstanceOf(E2ELockedError)
    await a.e2e.unlock({ passphrase: PASSPHRASE })
    const again = await Vault.open(await a.fs(id))
    expect(again.bodyOf(scene)).toContain('Written with no network.')
  })

  it('makes an encrypted book of a readable cloud book, and a readable one again', async () => {
    const s = e2eServer()
    const a = await device(s)
    await (await a.e2e.setUp(PASSPHRASE)).finish()
    const local = new MemoryFs()
    const v = await Vault.create(local, { title: 'Salt', type: 'novel', language: 'en' })
    const ch = await v.createFolder(v.manuscript.id, 'Chapter 1')
    const sc = await v.createScene(ch.id, 'Arrival')
    await v.saveScene(sc.id, CANARY)
    await local.writeBytes('Notes/map.png', new Uint8Array([9, 8, 7]))
    const p = { title: 'Salt', type: 'novel' as const, language: 'en' as const }
    const plain = await a.moveToCloud(local, p)
    expect(a.isE2E(plain)).toBe(false)
    const sealed = await a.convert(plain, { ...p, e2e: true })
    expect(a.isE2E(sealed)).toBe(true)
    expect(s.projects.map((x) => x.id)).toEqual([sealed])
    expect(s.files.size).toBe(1)
    const opened = await Vault.open(await a.fs(sealed))
    expect(opened.bodyOf(opened.scenes()[0]!.id)).toContain('heron')
    expect([...(await opened.fs.readBytes('Notes/map.png'))]).toEqual([9, 8, 7])
    expect((await a.projects())[0]).toMatchObject({ title: 'Salt', e2e: true })
    const back = await a.convert(sealed, { ...p, e2e: false })
    expect(a.isE2E(back)).toBe(false)
    const readable = await Vault.open(await a.fs(back))
    expect(readable.bodyOf(readable.scenes()[0]!.id)).toContain('heron')
  })

  it('tells Shiro Cloud nothing readable about the book: no compile, no path of a lost file', async () => {
    const s = e2eServer()
    const { a, id, backend } = await withBook(s)
    const plain = (await backend.create({
      title: 'Open Water',
      type: 'novel',
      language: 'en',
      storage: 'cloud',
    }))!
    const said = () => s.calls.filter((c) => /\/(events|blobs\/resolve|blobs\/keep)$/.test(c))
    // An export's file name holds the title, and a restored text names the book's own files.
    await a.compiled(id, { preset: 'ebook', format: 'epub', name: 'Low Water.epub' })
    expect(a.lostFiles(id)).toBeNull()
    expect(said()).toEqual([])
    // A readable cloud book still says both (this stand-in for Shiro Cloud answers neither).
    await a
      .compiled(plain, { preset: 'ebook', format: 'epub', name: 'Open Water.epub' })
      .catch(() => undefined)
    await a
      .lostFiles(plain)!
      .resolve(['Notes/map.png'])
      .catch(() => undefined)
    expect(said()).toEqual([
      `POST /projects/${plain}/events`,
      `POST /projects/${plain}/blobs/resolve`,
    ])
  })

  it('never opens readable a book it has known as encrypted, whatever Shiro Cloud says later', async () => {
    const s = e2eServer()
    const secrets = memorySecrets()
    const a = await device(s, 'Test', secrets)
    const setup = await a.e2e.setUp(PASSPHRASE)
    await setup.finish()
    const id = (await withCloud(null, a).create({
      title: 'Low Water',
      type: 'novel',
      language: 'en',
      storage: 'cloud',
      e2e: true,
    }))!
    const v = await Vault.open(await a.fs(id))
    await v.saveScene((await v.createScene(v.manuscript.id, 'Arrival')).id, CANARY)
    await a.flush(id)
    const row = s.projects.find((p) => p.id === id)!
    const sealed = { e2e: row.e2e, key: row.key }

    // Shiro Cloud stops saying the book is encrypted. The app starts again on the same device.
    delete row.e2e
    row.title = 'Low Water'
    const b = app(s, 'Test', secrets)
    await b.restore()
    expect(await b.projects()).toMatchObject([{ id, e2e: true }])
    expect(b.isE2E(id)).toBe(true)
    await expect(b.fs(id)).rejects.toBeInstanceOf(E2EDowngradedError)
    expect(b.state.downgraded?.id).toBe(id)
    // Its pen name still goes in the card, never to the row.
    const patches = () => s.calls.filter((c) => c.startsWith('PATCH')).length
    const before = patches()
    await b.setPenName(id, 'I. Marchetti')
    expect(patches()).toBe(before)
    expect(row.penName).toBeUndefined()

    // The same for a row that lost its key, and for a device that lost its list of rows.
    Object.assign(row, { e2e: true })
    delete row.key
    const c = app(s, 'Test', secrets)
    await c.restore()
    await c.projects()
    await expect(c.fs(id)).rejects.toBeInstanceOf(E2EDowngradedError)
    Object.assign(row, sealed)
    const d = app(s, 'Test', secrets)
    await d.restore()
    await d.projects()
    localStorage.removeItem('shiro.cloudProjects')
    await expect(d.fs(id)).rejects.toBeInstanceOf(E2EDowngradedError)

    // Nothing of the book ever reached the readable side of Shiro Cloud.
    expect(s.docs.size).toBe(0)
    expect(s.blobs.size).toBe(0)
    expect(s.held()).not.toContain('heron')
  })

  it('makes a cheaper wrap again at the next unlock with the passphrase', async () => {
    const s = e2eServer()
    const { code } = await withBook(s)
    const wraps = async () =>
      (await (await s.fetch('https://x/v1/e2e/keys')).json()) as {
        version: number
        passphrase: string
      }
    // The wrap as an earlier version made it: the same passphrase, a cost a guesser pays less for.
    const first = await wraps()
    expect(passphraseWrapIsCurrent(e2eFromB64(first.passphrase))).toBe(true)
    const raw = await unwrapWithPassphrase(e2eFromB64(first.passphrase), PASSPHRASE)
    const cheap = e2eB64(await wrapWithPassphrase(raw, PASSPHRASE, { memory: 19, passes: 2 }))
    await s.fetch('https://x/v1/e2e/keys', {
      method: 'PUT',
      body: JSON.stringify({ ...first, passphrase: cheap }),
    })
    // The recovery code holds no passphrase to wrap with: the wrap stays.
    const byCode = await device(s, 'Tablet')
    await byCode.e2e.unlock({ code })
    expect((await wraps()).passphrase).toBe(cheap)
    // The passphrase does: the wrap is made again at today's cost, and opens as before.
    const b = await device(s, 'Phone')
    await b.e2e.unlock({ passphrase: PASSPHRASE })
    const now = await wraps()
    expect(now.version).toBe(first.version + 1)
    expect(passphraseWrapIsCurrent(e2eFromB64(now.passphrase))).toBe(true)
    expect(await unwrapWithPassphrase(e2eFromB64(now.passphrase), PASSPHRASE)).toEqual(raw)
    const c = await device(s, 'Laptop')
    await c.e2e.unlock({ passphrase: PASSPHRASE })
    expect((await wraps()).version).toBe(now.version)
  })

  it('changes the passphrase with the current one, and the old one stops opening the key', async () => {
    const s = e2eServer()
    const { a, id } = await withBook(s)
    // A browser cannot read its key out: the current passphrase is asked.
    expect(a.e2e.needsCurrent).toBe(true)
    const next = 'another long thing to remember 42'
    await a.e2e.changePassphrase(next, { passphrase: PASSPHRASE })
    const b = await device(s, 'Phone')
    await expect(b.e2e.unlock({ passphrase: PASSPHRASE })).rejects.toBeInstanceOf(
      E2EWrongSecretError,
    )
    await b.e2e.unlock({ passphrase: next })
    // The list as Shiro Cloud gives it now: the book's key wrapped by the new account key.
    await b.projects()
    await b.projects()
    expect((await Vault.open(await b.fs(id))).project.title).toBe('Low Water')
  })

  it('replaces the keys: the book opens with the new passphrase, and another device asks again (EE-18)', async () => {
    const s = e2eServer()
    const { a, id, scene } = await withBook(s)
    const b = await device(s, 'Phone')
    await b.e2e.unlock({ passphrase: PASSPHRASE })
    const keyBefore = s.projects.find((p) => p.id === id)!.key
    const next = 'seven gulls argue over the harbour wall'
    const r = await a.e2e.replaceKeys(next, { passphrase: PASSPHRASE })
    expect(r.code).toMatch(/^([0-9A-Z]{4}-){5}[0-9A-Z]{4}$/)
    // Nothing is stored before the writer has the new code.
    expect(s.projects.find((p) => p.id === id)!.key).toBe(keyBefore)
    await r.finish()
    expect(s.projects.find((p) => p.id === id)!.key).not.toBe(keyBefore)
    // The old passphrase no longer opens the account key Shiro Cloud holds.
    const wraps = await (a as unknown as { api: CloudApi }).api.e2eKeys()
    await expect(unwrapWithPassphrase(e2eFromB64(wraps.passphrase), PASSPHRASE)).rejects.toThrow()
    // The other device finds its key replaced, forgets it, and opens with the new passphrase.
    await b.e2e.status(true)
    expect(b.e2e.state.replaced).toBe(true)
    expect(b.e2e.state.unlocked).toBe(false)
    await b.e2e.unlock({ passphrase: next })
    // The list as Shiro Cloud gives it now: the book's key wrapped by the new account key.
    await b.projects()
    await until(async () => (await Vault.open(await b.fs(id))).bodyOf(scene).includes('heron'))
    expect(E2EKeyReplacedError).toBeTypeOf('function')
  })

  it('refuses a book answered with another book’s key and card (EE-22)', async () => {
    const s = e2eServer()
    const { a } = await withBook(s)
    const backend = withCloud(null, a)
    const other = (await backend.create({
      title: 'High Water',
      type: 'novel',
      language: 'en',
      storage: 'cloud',
      e2e: true,
    }))!
    await a.flush(other)
    const [first, second] = s.projects
    // Shiro Cloud lists the second book with the first one's key and card.
    second!.key = first!.key
    second!.card = first!.card
    const c = await device(s, 'Laptop')
    await c.e2e.unlock({ passphrase: PASSPHRASE })
    await c.projects()
    await expect(c.fs(second!.id)).rejects.toBeInstanceOf(E2ECardMismatchError)
    expect(c.state.mismatched?.id).toBe(second!.id)
    // The first book opens as ever.
    await expect(c.fs(first!.id)).resolves.toBeTruthy()
  })
})
