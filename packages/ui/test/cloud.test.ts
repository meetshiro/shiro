import {
  CloudError,
  HUMAN_HEADER,
  inboxDocName,
  MemoryFs,
  privateDocName,
  projectMaps,
  textsOf,
  Vault,
  Y,
  type PasskeyCreationOptions,
} from '@shiro/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryBackend } from '../src/backend/memory'
import type { Backend } from '../src/backend/types'
import { Cloud, type CloudOptions, type SyncProvider } from '../src/cloud/cloud'
import { proofTriesLeft } from '../src/cloud/passkeys'
import { withCloud } from '../src/cloud/backend'
import { fakePasskeys, memorySecrets, server } from './cloud-server'

describe('Shiro Cloud in the app', () => {
  beforeEach(() => localStorage.clear())

  it('reaches no server for a guest', async () => {
    const s = server()
    const cloud = new Cloud({
      device: 'Test',
      fetch: s.fetch,
      persist: false,
      secrets: memorySecrets(),
    })
    await cloud.restore()
    expect(cloud.signedIn).toBe(false)
    expect(await cloud.projects()).toEqual([])
    expect(s.calls).toEqual([])
  })

  it('signs in by polling until the writer finishes in the browser', async () => {
    const s = server()
    const secrets = memorySecrets()
    const cloud = new Cloud({ device: 'Test', fetch: s.fetch, persist: false, secrets })
    const opened: string[] = []
    const a = await cloud.signIn(
      'email',
      { email: 'ines@example.com', locale: 'en', open: (u) => opened.push(u) },
      undefined,
      1,
    )
    expect(a?.email).toBe('ines@example.com')
    expect(await secrets.get('shiro.session')).toBe('tok')
    expect(s.calls.filter((c) => c.endsWith('/poll'))).toHaveLength(2)
    // A second launch restores the session from the keychain.
    const again = new Cloud({ device: 'Test', fetch: s.fetch, persist: false, secrets })
    await again.restore()
    expect(again.state.account?.name).toBe('Ines')
  })

  it('takes the email’s link in the browser that asked for it, with nothing to confirm', async () => {
    const s = server()
    const secrets = memorySecrets()
    const make = () => new Cloud({ device: 'Test', fetch: s.fetch, persist: false, secrets })
    s.signIn.pollsToWait = Infinity
    const asked = make()
    const stop = new AbortController()
    const waiting = asked.signIn(
      'email',
      { email: 'ines@example.com', locale: 'en' },
      stop.signal,
      1,
    )
    await new Promise((r) => setTimeout(r, 10))
    // The sign-in is remembered by the app, so a second tab of the same browser knows it.
    expect(asked.pendingSignIn).toMatchObject({ request: 'r1', method: 'email', code: '123 456' })

    // A tab that never asked (another browser has no such memory) cannot take a link.
    localStorage.clear()
    const stranger = new Cloud({
      device: 'Test',
      fetch: s.fetch,
      persist: false,
      secrets: memorySecrets(),
    })
    expect(await stranger.claimSignIn('l1')).toBeNull()
    expect(s.calls.filter((c) => c.endsWith('/claim'))).toEqual([])
    stop.abort()
    await waiting

    // The link opens a new tab of the browser that asked: signed in at once, with no poll.
    const first = make()
    const going = first.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 5)
    await new Promise((r) => setTimeout(r, 2))
    const tab = make()
    expect(await tab.claimSignIn('not-its-link')).toBeNull()
    expect(await tab.claimSignIn('l1')).toMatchObject({ email: 'ines@example.com' })
    expect(tab.pendingSignIn).toBeNull()
    // The tab that asked is told the sign-in is over, and finds the session the other one wrote.
    expect((await going)?.email).toBe('ines@example.com')
    expect(first.signedIn).toBe(true)
  })

  it('signs in with the code from the email, typed where the sign-in was asked', async () => {
    const s = server()
    const secrets = memorySecrets()
    const cloud = new Cloud({ device: 'Test', fetch: s.fetch, persist: false, secrets })
    // Nothing was asked: there is no sign-in for a code to finish.
    expect(await cloud.signInWithCode('654321')).toBeNull()
    s.signIn.pollsToWait = Infinity
    const waiting = cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 5)
    await new Promise((r) => setTimeout(r, 2))
    // A wrong code says how many tries are left, and the wait goes on.
    expect(await cloud.signInWithCode('000 000')).toEqual({ left: 4 })
    expect(cloud.signedIn).toBe(false)
    expect(cloud.pendingSignIn).not.toBeNull()
    // The right one signs in here, as it is typed or as the email shows it.
    expect(await cloud.signInWithCode('654 321')).toMatchObject({ email: 'ines@example.com' })
    expect(await secrets.get('shiro.session')).toBe('tok')
    expect(cloud.pendingSignIn).toBeNull()
    // The wait finds the sign-in done, and stops.
    expect((await waiting)?.email).toBe('ines@example.com')

    // A device whose clock runs ahead of Shiro Cloud's still waits, and still takes the code.
    const ahead = new Cloud({
      device: 'Test',
      fetch: s.fetch,
      persist: false,
      secrets: memorySecrets(),
    })
    s.signIn.minutes = -30
    const late = ahead.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 5)
    await new Promise((r) => setTimeout(r, 2))
    expect(ahead.pendingSignIn).toMatchObject({ request: 'r1' })
    expect(await ahead.signInWithCode('654321')).toMatchObject({ email: 'ines@example.com' })
    await late
    s.signIn.minutes = 15

    // Too many wrong codes end the sign-in: it is forgotten, and a new one has to be asked.
    const again = new Cloud({
      device: 'Test',
      fetch: s.fetch,
      persist: false,
      secrets: memorySecrets(),
    })
    const stop = new AbortController()
    const asked = again.signIn(
      'email',
      { email: 'ines@example.com', locale: 'en' },
      stop.signal,
      1e6,
    )
    await new Promise((r) => setTimeout(r, 2))
    for (const left of [4, 3, 2, 1]) expect(await again.signInWithCode('1')).toEqual({ left })
    expect(await again.signInWithCode('1')).toBeNull()
    expect(again.pendingSignIn).toBeNull()
    stop.abort()
    await asked
  })

  it('signs in the browser that opened the link, when it is not the one that asked', async () => {
    const s = server()
    const asked = new Cloud({
      device: 'Test',
      fetch: s.fetch,
      persist: false,
      secrets: memorySecrets(),
    })
    s.signIn.pollsToWait = Infinity
    const stop = new AbortController()
    const waiting = asked.signIn(
      'email',
      { email: 'ines@example.com', locale: 'en' },
      stop.signal,
      1e6,
    )
    await new Promise((r) => setTimeout(r, 2))
    // Another browser: no memory of the request, only the link.
    localStorage.clear()
    const secrets = memorySecrets()
    const other = new Cloud({ device: 'Test', fetch: s.fetch, persist: false, secrets })
    expect(await other.claimSignIn('l1')).toBeNull()
    expect(await other.signInLinkOwner('not-a-link')).toBeNull()
    // Looking says whose it is and changes nothing; entering signs this browser in, once.
    expect(await other.signInLinkOwner('l1')).toBe('ines@example.com')
    expect(other.signedIn).toBe(false)
    expect(await other.enterWithLink('l1')).toMatchObject({ email: 'ines@example.com' })
    expect(await secrets.get('shiro.session')).toBe('tok')
    expect(await other.enterWithLink('l1')).toBeNull()
    expect(await other.signInLinkOwner('l1')).toBeNull()
    stop.abort()
    await waiting
    expect(asked.signedIn).toBe(false)
  })

  it('asks for the second step of an account with two-step sign-in, whichever way it got there', async () => {
    const s = server()
    s.signIn.twoStep = true
    s.signIn.pollsToWait = Infinity
    const make = (secrets = memorySecrets()) =>
      new Cloud({ device: 'Test', fetch: s.fetch, persist: false, secrets })

    // The email's code proves the address; the app is then asked for the second step.
    const cloud = make()
    const waiting = cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 5)
    await new Promise((r) => setTimeout(r, 2))
    expect(cloud.state.secondStep).toBe(false)
    expect(await cloud.signInWithCode('654321')).toBe('second')
    expect(cloud.state.secondStep).toBe(true)
    expect(cloud.signedIn).toBe(false)
    expect(cloud.pendingSignIn).toMatchObject({ request: 'r1', second: true })
    // A wrong code may be typed again; the right one signs in, and the wait ends.
    expect(await cloud.signInSecondStep('000000')).toEqual({ left: 4 })
    expect(await cloud.signInSecondStep('111 222')).toMatchObject({ email: 'ines@example.com' })
    expect(cloud.state.secondStep).toBe(false)
    expect((await waiting)?.email).toBe('ines@example.com')

    // The link opened elsewhere, a device approved, a provider finished: the wait learns it.
    const device = make()
    const stop = new AbortController()
    const asked = device.signIn(
      'email',
      { email: 'ines@example.com', locale: 'en' },
      stop.signal,
      2,
    )
    s.signIn.proven = true
    await new Promise((r) => setTimeout(r, 15))
    expect(device.state.secondStep).toBe(true)
    // A reload asks for it again at once.
    const reloaded = make()
    void reloaded.resumeSignIn(stop.signal, 1e6)
    expect(reloaded.state.secondStep).toBe(true)
    expect(await reloaded.signInSecondStep('111222')).toMatchObject({ email: 'ines@example.com' })
    stop.abort()
    await asked

    // The link in the browser that asked, and in another: both are asked.
    localStorage.clear()
    const tab = make()
    // Its own wait, given up at the end: a sign-in started on a signal already given up is not
    // kept at all.
    const wait = new AbortController()
    const going = tab.signIn('email', { email: 'ines@example.com', locale: 'en' }, wait.signal, 1e6)
    await new Promise((r) => setTimeout(r, 2))
    expect(await tab.claimSignIn('l1')).toBe('second')
    expect(tab.state.secondStep).toBe(true)
    const other = make()
    expect(await other.enterWithLink('l1')).toBe('second')
    expect(await other.enterWithLink('l1', '000000')).toEqual({ left: 4 })
    expect(await other.enterWithLink('l1', '111222')).toMatchObject({ email: 'ines@example.com' })
    wait.abort()
    await going
    // Giving up forgets the second step with the sign-in.
    tab.forgetSignIn()
    expect(tab.state.secondStep).toBe(false)
  })

  it('goes on waiting for a sign-in after a reload, and collects one finished meanwhile', async () => {
    const s = server()
    const secrets = memorySecrets()
    const make = () => new Cloud({ device: 'Test', fetch: s.fetch, persist: false, secrets })
    s.signIn.pollsToWait = 3
    const before = make()
    const stop = new AbortController()
    const asked = before.signIn(
      'email',
      { email: 'ines@example.com', locale: 'en' },
      stop.signal,
      1e6,
    )
    await new Promise((r) => setTimeout(r, 5))
    // The page is reloaded while the email is on its way: leaving is not giving up.
    stop.abort()
    expect(await asked).toBeNull()
    const after = make()
    await after.restore()
    expect(after.signedIn).toBe(false)
    expect(after.pendingSignIn?.email).toBe('ines@example.com')
    expect((await after.resumeSignIn(undefined, 1))?.email).toBe('ines@example.com')
    expect(after.pendingSignIn).toBeNull()

    // Google took the tab itself (the web): back in the app, the session is there at launch.
    localStorage.clear()
    await secrets.remove('shiro.session')
    s.signIn.pollsToWait = 1
    const tab = make()
    const left = new AbortController()
    const opened: string[] = []
    void tab.signIn(
      'google',
      { locale: 'en', here: true, open: (u) => opened.push(u) },
      left.signal,
      1e6,
    )
    await new Promise((r) => setTimeout(r, 5))
    left.abort()
    expect(opened).toEqual(['https://api.test/v1/auth/oauth/google/start?token=l1'])
    expect(tab.pendingSignIn?.here).toBe(true)
    const back = make()
    await back.restore()
    expect(back.state.account?.email).toBe('ines@example.com')

    // And a tab that came back without finishing does not wait for it: the form again.
    localStorage.clear()
    await secrets.remove('shiro.session')
    s.signIn.pollsToWait = Infinity
    const gone = new AbortController()
    void make().signIn('google', { locale: 'en', here: true }, gone.signal, 1e6)
    await new Promise((r) => setTimeout(r, 5))
    gone.abort()
    const again = make()
    await again.restore()
    expect(again.signedIn).toBe(false)
    expect(again.pendingSignIn).toBeNull()
  })

  it('sends a fresh human check with each sign-in and account made, and with nothing else', async () => {
    const s = server()
    const seen: { path: string; human: string | null }[] = []
    const watched = ((input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname.replace(/^\/v1/, '')
      seen.push({ path, human: new Headers(init?.headers).get(HUMAN_HEADER) })
      return s.fetch(input, init)
    }) as typeof fetch
    let n = 0
    const human = async () => `token-${++n}`
    const cloud = new Cloud({
      device: 'Test',
      fetch: watched,
      persist: false,
      secrets: memorySecrets(),
      human,
    })
    await cloud.signUp('ines@example.com', 'heron over the still pond', { locale: 'en' })
    await cloud.signOut()
    await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    expect(seen.filter((c) => c.human)).toEqual([
      { path: '/auth/sign-up', human: 'token-1' },
      { path: '/auth/sign-in', human: 'token-2' },
    ])
    // The waiting and everything after carry none.
    expect(seen.some((c) => c.path.endsWith('/poll') && c.human === null)).toBe(true)
  })

  it('creates an account with a password at once, and confirms its address afterwards', async () => {
    const s = server()
    const secrets = memorySecrets()
    const cloud = new Cloud({ device: 'Test', fetch: s.fetch, persist: false, secrets })
    const a = await cloud.signUp('ines@example.com', 'heron over the still pond', { locale: 'en' })
    // Signed in without a wait: no sign-in was started, nothing is polled.
    expect(a).toMatchObject({ email: 'ines@example.com', password: true, unconfirmed: true })
    expect(await secrets.get('shiro.session')).toBe('tok')
    expect(cloud.pendingSignIn).toBeNull()
    expect(s.calls).toEqual(['POST /auth/sign-up'])

    // The code from the email, typed here: a wrong one says how many tries are left.
    expect(await cloud.confirmEmail('000 000')).toEqual({ left: 4 })
    expect(cloud.state.account?.unconfirmed).toBe(true)
    expect(await cloud.confirmEmail('246 810')).toMatchObject({ email: 'ines@example.com' })
    expect(cloud.state.account?.unconfirmed).toBeUndefined()
    // The next launch knows it too.
    const again = new Cloud({ device: 'Test', fetch: s.fetch, persist: false, secrets })
    await again.restore()
    expect(again.state.account?.unconfirmed).toBeUndefined()

    // A code that is over asks for a new email.
    const other = server()
    const late = new Cloud({
      device: 'Test',
      fetch: other.fetch,
      persist: false,
      secrets: memorySecrets(),
    })
    await late.signUp('ines@example.com', 'heron over the still pond', { locale: 'en' })
    for (const left of [4, 3, 2, 1]) expect(await late.confirmEmail('1')).toEqual({ left })
    expect(await late.confirmEmail('1')).toBeNull()
    expect(await late.confirmEmail('246810')).toBeNull()
    await late.api.sendEmailCode()
    expect(await late.confirmEmail('246810')).toMatchObject({ email: 'ines@example.com' })
  })

  it('changes a mistyped address before it is confirmed, and hears what waits for the code', async () => {
    const s = server()
    const cloud = new Cloud({
      device: 'Test',
      fetch: s.fetch,
      persist: false,
      secrets: memorySecrets(),
    })
    await cloud.signUp('inse@example.com', 'heron over the still pond', { locale: 'en' })
    await expect(cloud.changeEmail('taken@example.com')).rejects.toMatchObject({ code: 'exists' })
    expect(await cloud.changeEmail('ines@example.com')).toMatchObject({
      email: 'ines@example.com',
      unconfirmed: true,
    })
    expect(cloud.state.account?.email).toBe('ines@example.com')

    // Shiro Cloud refuses what waits for the address to be confirmed: the app is told, each
    // time, so it can ask for the code.
    expect(cloud.state.unconfirmedStops).toBe(0)
    await expect(
      cloud.api.invite('p1', 'marc@example.com', { role: 'coauthor' }),
    ).rejects.toMatchObject({
      status: 403,
      code: 'unconfirmed',
    })
    expect(cloud.state.unconfirmedStops).toBe(1)
    await cloud.confirmEmail('246 810')
    expect(cloud.state.account?.unconfirmed).toBeUndefined()
  })

  it('says when the address already has an account', async () => {
    const s = server()
    s.signIn.exists = true
    const cloud = new Cloud({
      device: 'Test',
      fetch: s.fetch,
      persist: false,
      secrets: memorySecrets(),
    })
    await expect(
      cloud.signUp('ines@example.com', 'heron over the still pond', { locale: 'en' }),
    ).rejects.toMatchObject({ status: 409, code: 'exists' })
    expect(cloud.signedIn).toBe(false)
  })

  it('forgets a sign-in the writer cancelled, and one past its time', async () => {
    const s = server()
    s.signIn.pollsToWait = Infinity
    const cloud = new Cloud({
      device: 'Test',
      fetch: s.fetch,
      persist: false,
      secrets: memorySecrets(),
    })
    const stop = new AbortController()
    void cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, stop.signal, 1e6)
    await new Promise((r) => setTimeout(r, 5))
    stop.abort()
    cloud.forgetSignIn()
    expect(cloud.pendingSignIn).toBeNull()
    localStorage.setItem(
      'shiro.signIn',
      JSON.stringify({
        request: 'r1',
        method: 'email',
        code: '1',
        expiresAt: '2020-01-01T00:00:00Z',
      }),
    )
    expect(cloud.pendingSignIn).toBeNull()
    expect(localStorage.getItem('shiro.signIn')).toBeNull()
  })

  it('signs out at once while a project is not synced, keeping the device copy', async () => {
    const s = server()
    let synced = false
    const cloud = new Cloud({
      device: 'Test',
      fetch: s.fetch,
      persist: false,
      secrets: memorySecrets(),
      provider: (o) => ({
        ...s.provider(o),
        get isSynced() {
          return synced
        },
      }),
    })
    await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    const local = new MemoryFs()
    await Vault.create(local, { title: 'Low Water', type: 'novel', language: 'en' })
    synced = true
    const id = await cloud.moveToCloud(local, { title: 'Low Water', type: 'novel', language: 'en' })
    await cloud.fs(id)
    // Offline, or still connecting: what changed here may not be on the server, yet signing out
    // does not wait. The device copy stays for the next sign-in here.
    synced = false
    expect(await cloud.signOut()).toBe('done')
    expect(cloud.signedIn).toBe(false)
  })

  it('does not delete or leave a project while this device holds changes not sent', async () => {
    const s = server()
    let synced = true
    const cloud = new Cloud({
      device: 'Test',
      fetch: s.fetch,
      persist: false,
      secrets: memorySecrets(),
      provider: (o) => ({
        ...s.provider(o),
        get isSynced() {
          return synced
        },
      }),
    })
    await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    const local = new MemoryFs()
    await Vault.create(local, { title: 'Low Water', type: 'novel', language: 'en' })
    const id = await cloud.moveToCloud(local, { title: 'Low Water', type: 'novel', language: 'en' })
    synced = false
    await expect(
      (cloud as unknown as { settle(id: string, ms: number): Promise<void> }).settle(id, 50),
    ).rejects.toThrow(/have not reached Shiro Cloud/)
    synced = true
    await (cloud as unknown as { settle(id: string, ms: number): Promise<void> }).settle(id, 50)
  })

  it('moves a local project to the cloud and lists it beside local ones', async () => {
    const s = server()
    const cloud = new Cloud({
      device: 'Test',
      fetch: s.fetch,
      persist: false,
      secrets: memorySecrets(),
      provider: s.provider,
    })
    await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    const local = new MemoryFs()
    const v = await Vault.create(local, { title: 'Low Water', type: 'novel', language: 'en' })
    const ch = await v.createFolder(v.manuscript.id, 'Chapter 1')
    const sc = await v.createScene(ch.id, 'Arrival')
    await v.saveScene(sc.id, 'The tide went out and did not come back.')
    await local.writeBytes('Notes/map.png', new Uint8Array([137, 80, 78, 71]))
    const id = await cloud.moveToCloud(local, { title: 'Low Water', type: 'novel', language: 'en' })
    expect(s.blobs.size).toBe(1)
    // Another device opens the same project from the server's copy.
    const other = new Cloud({
      device: 'Phone',
      fetch: s.fetch,
      persist: false,
      secrets: memorySecrets(),
      provider: s.provider,
    })
    await other.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    await other.projects()
    const opened = await Vault.open(await other.fs(id))
    expect(opened.project.title).toBe('Low Water')
    expect(opened.bodyOf(opened.scenes()[0]!.id)).toContain('did not come back')

    const backend = withCloud(new MemoryBackend({ projects: {} }), cloud)
    const list = await backend.list()
    expect(list.map((p) => [p.title, p.storage])).toEqual([['Low Water', 'cloud']])
    const fresh = await backend.create({
      title: 'Salt',
      type: 'novel',
      language: 'en',
      storage: 'cloud',
    })
    expect((await Vault.open(await backend.fs(fresh!))).project.title).toBe('Salt')
  })

  it('lists a book open here by the title it has now, before Shiro Cloud knows it', async () => {
    const s = server()
    const cloud = new Cloud({
      device: 'Test',
      fetch: s.fetch,
      persist: false,
      secrets: memorySecrets(),
      provider: s.provider,
    })
    await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    const id = await cloud.create({ title: 'Sans titre', type: 'novel', language: 'fr' })
    const v = await Vault.create(await cloud.fs(id), {
      title: 'Sans titre',
      type: 'novel',
      language: 'fr',
    })
    await v.saveProject({ title: 'This is it' })
    expect((await cloud.projects()).find((p) => p.id === id)?.title).toBe('This is it')
  })

  it('says a cloud Carnet’s pages and its page last open on Home, as this device saw them', async () => {
    const s = server()
    const cloud = new Cloud({
      device: 'Test',
      fetch: s.fetch,
      persist: false,
      secrets: memorySecrets(),
      provider: s.provider,
    })
    await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    const id = await cloud.create({ title: 'Garden', type: 'carnet', language: 'en' })
    // Not opened here yet: the card has no pages to count.
    expect((await cloud.projects()).find((p) => p.id === id)).not.toHaveProperty('pages')
    cloud.noteCarnet(id, 12, { id: 'p1', name: 'Plan' })
    expect((await cloud.projects()).find((p) => p.id === id)).toMatchObject({
      pages: 12,
      lastPage: { id: 'p1', name: 'Plan' },
    })
    // No page is open: the one last open stays.
    cloud.noteCarnet(id, 13)
    expect((await cloud.projects()).find((p) => p.id === id)).toMatchObject({
      pages: 13,
      lastPage: { id: 'p1', name: 'Plan' },
    })
  })

  it('keeps the personal inbox’s files in the cloud, for another device to read', async () => {
    const s = server()
    const make = () =>
      new Cloud({
        device: 'Test',
        fetch: s.fetch,
        persist: false,
        secrets: memorySecrets(),
        provider: s.provider,
      })
    const cloud = make()
    await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    const fs = (await cloud.inbox())!
    await fs.writeBytes('Inbox/assets/lamp.png', new Uint8Array([137, 80, 78, 71]))
    await cloud.flushInbox()
    expect([...s.blobs.keys()].filter((k) => k.startsWith('inbox/'))).toHaveLength(1)
    const other = make()
    await other.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    const there = (await other.inbox())!
    expect(await there.readBytes('Inbox/assets/lamp.png')).toEqual(
      new Uint8Array([137, 80, 78, 71]),
    )
  })

  it('gives every text of a book, its writer’s private document and the inbox a key of its own', async () => {
    // docs/sync/formats.md: no text is ever kept under its path, with or without Shiro Cloud.
    const s = server()
    const cloud = new Cloud({
      device: 'Test',
      fetch: s.fetch,
      persist: false,
      secrets: memorySecrets(),
      provider: s.provider,
    })
    await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    const id = await cloud.create({ title: 'Low Water', type: 'novel', language: 'en' })
    const fs = await cloud.fs(id)
    const v = await Vault.create(fs, { title: 'Low Water', type: 'novel', language: 'en' })
    const ch = await v.createFolder(v.manuscript.id, 'One')
    const sc = await v.createScene(ch.id, 'Arrival', undefined, 'The tide went out.\n')
    await fs.write('.shiro/drafts/later.md', 'Later.\n')
    const inbox = (await cloud.inbox())!
    await inbox.write('Inbox/A thought.md', 'Gulls.\n')
    const own = (name: string) => {
      const keys = [...projectMaps(s.docs.get(name)!).files.keys()]
      expect(keys.length).toBeGreaterThan(0)
      return keys.every((k) => k.startsWith('\u0000'))
    }
    expect(own(id)).toBe(true)
    expect(own(privateDocName(id, 'u1'))).toBe(true)
    expect(own(inboxDocName('u1'))).toBe(true)
    expect(textsOf(s.docs.get(id)!).get(sc.path)?.toString()).toContain('The tide went out.')
    // A book this device did not make is never marked by it: Shiro Cloud raises those.
    const other = new Cloud({
      device: 'Other',
      fetch: s.fetch,
      persist: false,
      secrets: memorySecrets(),
      provider: s.provider,
    })
    await other.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    await other.projects()
    const before = Y.encodeStateVector(s.docs.get(id)!)
    await other.fs(id)
    expect(Y.encodeStateVector(s.docs.get(id)!)).toEqual(before)
  })

  it('keeps every device feature of the desktop backend', () => {
    // Listing every key here makes a new Backend member fail the typecheck until it is added.
    const keys: Record<keyof Backend, true> = {
      sourceKnown: true,
      kind: true,
      demo: true,
      cloudOnly: true,
      list: true,
      fs: true,
      create: true,
      newProjectLocation: true,
      pickNewProjectLocation: true,
      openFolder: true,
      touch: true,
      watch: true,
      location: true,
      reveal: true,
      groups: true,
      startSeries: true,
      addBook: true,
      joinSeries: true,
      secrets: true,
      hardware: true,
      local: true,
      fetch: true,
      getPage: true,
      pickImport: true,
      saveFile: true,
      saveFolder: true,
      keepAwake: true,
      notify: true,
      cloud: true,
      openExternal: true,
      signInHere: true,
      humanCheck: true,
      openWindow: true,
      closeWindow: true,
      desk: true,
      forget: true,
      store: true,
      appStore: true,
      localApi: true,
      mcpProcess: true,
      oauth: true,
      appData: true,
      panelUrl: true,
      speech: true,
      dictation: true,
      shared: true,
      captureLinks: true,
      widgets: true,
      native: true,
      handoff: true,
      backups: true,
      updates: true,
      storeUrl: true,
      noEncryptedBooks: true,
      opensOffline: true,
    }
    const base = Object.fromEntries(
      Object.keys(keys).map((k) => [k, k === 'kind' ? 'desktop' : () => {}]),
    ) as unknown as Backend
    const cloud = new Cloud({ device: 'Test', fetch: server().fetch, persist: false })
    const backend = withCloud(base, cloud) as unknown as Record<string, unknown>
    expect(Object.keys(keys).filter((k) => backend[k] === undefined)).toEqual([])
  })

  it('is cloud only without a device backend (web and phones), so books cannot be made locally', () => {
    const cloud = new Cloud({ device: 'Test', fetch: server().fetch, persist: false })
    expect(withCloud(null, cloud).cloudOnly).toBe(true)
    const base = { kind: 'desktop', list: async () => [] } as unknown as Backend
    expect(withCloud(base, cloud).cloudOnly).toBe(false)
  })

  it('in Offline mode, opens only projects kept on the device', async () => {
    const s = server()
    const cloud = new Cloud({
      device: 'Test',
      fetch: s.fetch,
      persist: false,
      secrets: memorySecrets(),
      provider: s.provider,
    })
    await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    const id = await cloud.create({ title: 'Never opened', type: 'novel', language: 'en' })
    const calls = s.calls.length
    const fresh = new Cloud({
      device: 'Test',
      fetch: s.fetch,
      persist: false,
      secrets: memorySecrets(),
      provider: s.provider,
    })
    fresh.setOfflineMode(true)
    await expect(fresh.fs(id)).rejects.toThrow('never kept offline')
    expect(s.calls.length).toBe(calls)
  })

  it('offers Offline mode only on desktop, and ends one left on in a browser or phone', () => {
    const s = server()
    const make = () =>
      new Cloud({ device: 'Test', fetch: s.fetch, persist: false, secrets: memorySecrets() })
    const desktop = make()
    desktop.setOfflineMode(true)
    withCloud(new MemoryBackend({ projects: {} }), desktop)
    expect(desktop.state.offlineMode).toBe(true)
    desktop.setOfflineMode(false)
    const web = make()
    web.setOfflineMode(true)
    withCloud(null, web)
    expect(web.state.offlineMode).toBe(false)
  })

  it('connects an open project again once Offline mode is off, and sends what was written', async () => {
    const s = server()
    let made = 0
    // A connection that can end: both sides exchange what they have, then follow each other.
    const provider = (o: { name: string; document: Y.Doc }): SyncProvider => {
      made++
      const shared = s.docs.get(o.name) ?? new Y.Doc()
      s.docs.set(o.name, shared)
      Y.applyUpdate(shared, Y.encodeStateAsUpdate(o.document), 'device')
      Y.applyUpdate(o.document, Y.encodeStateAsUpdate(shared), 'server')
      const up = (u: Uint8Array, origin: unknown) =>
        origin !== 'server' && Y.applyUpdate(shared, u, 'device')
      const down = (u: Uint8Array, origin: unknown) =>
        origin !== 'device' && Y.applyUpdate(o.document, u, 'server')
      o.document.on('update', up)
      shared.on('update', down)
      const destroy = () => {
        o.document.off('update', up)
        shared.off('update', down)
      }
      return { on: () => undefined, unsyncedChanges: 0, isSynced: true, destroy }
    }
    const cloud = new Cloud({
      device: 'Test',
      fetch: s.fetch,
      persist: false,
      secrets: memorySecrets(),
      provider,
    })
    await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    const about = { title: 'Low Water', type: 'novel', language: 'en' } as const
    const id = await cloud.create(about)
    const v = await Vault.create(await cloud.fs(id), about)
    const sc = await v.createScene(v.manuscript.id, 'Arrival')
    const onServer = () => textsOf(s.docs.get(id)!).get(sc.path)?.toString() ?? ''
    await v.saveScene(sc.id, 'Written online.')
    expect(onServer()).toContain('Written online.')
    const before = made

    cloud.setOfflineMode(true)
    await v.saveScene(sc.id, 'Written online. Written in Offline mode.')
    expect(onServer()).not.toContain('Offline mode')
    expect(cloud.state.sync?.status).toBe('offline')

    cloud.setOfflineMode(false)
    expect(made).toBeGreaterThan(before)
    expect(cloud.state.sync?.status).not.toBe('offline')
    expect(onServer()).toContain('Written in Offline mode.')
    await v.saveScene(sc.id, 'Written online. Written in Offline mode. Written after.')
    expect(onServer()).toContain('Written after.')

    // The same when Offline mode was turned off without a network, once the network is back.
    window.dispatchEvent(new Event('offline'))
    cloud.setOfflineMode(true)
    cloud.setOfflineMode(false)
    await v.saveScene(sc.id, 'Written with no network.')
    expect(onServer()).not.toContain('no network')
    window.dispatchEvent(new Event('online'))
    expect(onServer()).toContain('Written with no network.')
    expect(cloud.state.sync?.status).not.toBe('offline')
  })

  it('does not open a book that Shiro Cloud has not sent yet, and writes nothing into it', async () => {
    const s = server()
    const options = { device: 'Test', fetch: s.fetch, persist: false, firstSyncMs: 20 }
    const one = new Cloud({ ...options, secrets: memorySecrets(), provider: s.provider })
    await one.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    const about = { title: 'Marée basse', type: 'novel', language: 'fr' } as const
    const id = await one.create(about)
    const real = (await Vault.create(await one.fs(id), about)).project
    // A second device, which never opened the book. Shiro Cloud is slow: the connection is made,
    // nothing comes.
    const slow = (): SyncProvider => ({
      on: () => undefined,
      unsyncedChanges: 0,
      isSynced: false,
      destroy: () => undefined,
    })
    const two = new Cloud({ ...options, secrets: memorySecrets(), provider: slow })
    await two.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    await expect(two.fs(id)).rejects.toThrow('has not sent this project yet')
    const file = () => textsOf(s.docs.get(id)!).get('.shiro/project.json')!.toString()
    expect(JSON.parse(file())).toMatchObject({ id: real.id, language: 'fr' })
    // Once it answers, the book opens as it is.
    const quick = new Cloud({ ...options, secrets: memorySecrets(), provider: s.provider })
    await quick.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    const v = await Vault.open(await quick.fs(id))
    expect(v.project).toMatchObject({ id: real.id, language: 'fr' })
  })

  it('waits longer for a long book once the connection is made', async () => {
    const s = server()
    const options = { device: 'Test', fetch: s.fetch, persist: false, firstSyncMs: 20 }
    const one = new Cloud({ ...options, secrets: memorySecrets(), provider: s.provider })
    await one.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    const about = { title: 'Marée basse', type: 'novel', language: 'fr' } as const
    const id = await one.create(about)
    await Vault.create(await one.fs(id), about)
    // A second device: connected at once, the book comes whole well after `firstSyncMs`.
    const slow: CloudOptions['provider'] = (o) => {
      let synced = false
      const heard: Record<string, ((e: unknown) => void)[]> = {}
      setTimeout(() => heard.status?.forEach((cb) => cb({ status: 'connected' })), 1)
      setTimeout(() => {
        Y.applyUpdate(o.document, Y.encodeStateAsUpdate(s.docs.get(o.name)!))
        synced = true
        heard.synced?.forEach((cb) => cb({ state: true }))
      }, 80)
      return {
        on: (event, cb) => void (heard[event] ??= []).push(cb),
        get isSynced() {
          return synced
        },
        unsyncedChanges: 0,
        destroy: () => undefined,
      }
    }
    const two = new Cloud({
      ...options,
      connectedSyncMs: 2000,
      secrets: memorySecrets(),
      provider: slow,
    })
    await two.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    const v = await Vault.open(await two.fs(id))
    expect(v.project).toMatchObject({ language: 'fr' })
  })

  it('reaches no Shiro server in Offline mode, whatever part of the app asks', async () => {
    const s = server()
    const cloud = new Cloud({
      device: 'Test',
      fetch: s.fetch,
      persist: false,
      secrets: memorySecrets(),
      provider: s.provider,
    })
    await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    const id = await cloud.create({ title: 'Low Water', type: 'novel', language: 'en' })
    await cloud.fs(id)
    cloud.setOfflineMode(true)
    const before = s.calls.length
    // A version listed before the mode was turned on; a name changed in Settings.
    await expect(cloud.api.historyText(id, 'h1')).rejects.toMatchObject({ code: 'offline' })
    await cloud.updateAccount({ name: 'Ines B.' }).catch(() => undefined)
    expect(s.calls.slice(before)).toEqual([])
    cloud.setOfflineMode(false)
    await cloud.projects()
    expect(s.calls.length).toBeGreaterThan(before)
  })
})

describe('passkeys in the app', () => {
  beforeEach(() => localStorage.clear())

  /** Shiro Cloud with one passkey on the account (`cred-1`), and an app that can run passkeys. */
  function withPasskeys(o: { held?: boolean; autofill?: boolean } = {}) {
    const s = server()
    if (o.held !== false)
      s.passkeys.list.push({
        id: 'pk0',
        credentialId: 'cred-1',
        name: 'iCloud Keychain',
        synced: true,
        createdAt: '2026-11-01T00:00:00Z',
        createdOn: 'web',
        lastUsedAt: null,
      })
    const { runner, fake } = fakePasskeys({ autofill: o.autofill })
    const secrets = memorySecrets()
    const cloud = new Cloud({
      device: 'Test',
      fetch: s.fetch,
      persist: false,
      secrets,
      provider: s.provider,
      passkeys: runner,
    })
    return { s, cloud, fake, secrets }
  }
  const signedIn = async (cloud: Cloud) =>
    cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)

  it('asks Shiro Cloud nothing and shows nothing when the host runs no passkeys', async () => {
    const s = server()
    const cloud = new Cloud({ device: 'Test', fetch: s.fetch, persist: false })
    expect(await cloud.checkPasskeys()).toBe(false)
    expect(cloud.state.passkeys).toBeNull()
    expect(s.calls).toEqual([])
  })

  it('shows passkeys only where the host runs them, Shiro Cloud names an RP ID, and the page may use it', async () => {
    const { s, cloud } = withPasskeys()
    expect(await cloud.checkPasskeys()).toBe(true)
    expect(cloud.state.passkeys).toBe('localhost')
    // Asked once, however many parts of the app ask.
    expect(await cloud.checkPasskeys()).toBe(true)
    expect(s.calls).toEqual(['GET /auth/providers'])

    // A server that takes no passkeys (an older one, or one without the setting).
    const old = withPasskeys()
    old.s.passkeys.rpId = undefined
    expect(await old.cloud.checkPasskeys()).toBe(false)
    // A page that is not under the RP ID: a build served from anywhere else shows nothing.
    const elsewhere = withPasskeys()
    elsewhere.s.passkeys.rpId = 'meetshiro.com'
    expect(await elsewhere.cloud.checkPasskeys()).toBe(false)
    expect(elsewhere.cloud.state.passkeys).toBeNull()
  })

  it('signs in with a passkey by the button, never asking for a second step', async () => {
    const { s, cloud, fake, secrets } = withPasskeys()
    s.signIn.twoStep = true
    await cloud.checkPasskeys()
    const a = await cloud.signInWithPasskey({ locale: 'en' })
    expect(a).toMatchObject({ email: 'ines@example.com' })
    // Kept as after any other sign-in: the token, the account, no sign-in waiting.
    expect(await secrets.get('shiro.session')).toBe('tok')
    expect(cloud.state.account?.email).toBe('ines@example.com')
    expect(cloud.state.secondStep).toBe(false)
    expect(cloud.pendingSignIn).toBeNull()
    expect(fake.calls).toEqual(['get'])
    expect(s.calls).toEqual([
      'GET /auth/providers',
      'POST /auth/passkey/options',
      'POST /auth/passkey',
    ])
    // The provider hears the account as Shiro has it, under the passkey's own user id.
    expect(fake.signals).toEqual([
      {
        kind: 'details',
        rpId: 'localhost',
        userId: 'aGFuZGxl',
        name: 'ines@example.com',
        displayName: 'Ines',
      },
    ])
    // A second launch restores the session.
    const again = new Cloud({ device: 'Test', fetch: s.fetch, persist: false, secrets })
    await again.restore()
    expect(again.signedIn).toBe(true)
  })

  it('signs in with a passkey picked in the email field’s autofill', async () => {
    const { cloud, fake } = withPasskeys()
    await cloud.checkPasskeys()
    expect(await cloud.passkeyAutofill()).toBe(true)
    const going = cloud.signInWithPasskey({ locale: 'en', autofill: true })
    await new Promise((r) => setTimeout(r, 1))
    expect(fake.waiting).toBe(true)
    expect(cloud.signedIn).toBe(false)
    fake.pick()
    expect(await going).toMatchObject({ email: 'ines@example.com' })
    expect(fake.calls).toEqual(['autofill'])
    // Options that came back after the request was no longer wanted start nothing.
    const late = withPasskeys()
    await late.cloud.checkPasskeys()
    expect(
      await late.cloud.signInWithPasskey({ locale: 'en', autofill: true, live: () => false }),
    ).toBeNull()
    expect(late.fake.calls).toEqual([])
  })

  it('says when Shiro Cloud does not know the passkey, and tells the provider', async () => {
    const { cloud, fake } = withPasskeys()
    await cloud.checkPasskeys()
    fake.use = 'cred-removed'
    expect(await cloud.signInWithPasskey({ locale: 'en' })).toBe('unknown')
    expect(cloud.signedIn).toBe(false)
    expect(fake.signals).toEqual([
      { kind: 'unknown', rpId: 'localhost', credentialId: 'cred-removed' },
    ])
  })

  it('refuses a passkey that does not verify', async () => {
    const { cloud, fake } = withPasskeys()
    await cloud.checkPasskeys()
    fake.signature = 'bad'
    await expect(cloud.signInWithPasskey({ locale: 'en' })).rejects.toMatchObject({
      status: 400,
      code: 'passkey',
    })
    expect(cloud.signedIn).toBe(false)
    expect(fake.signals).toEqual([])
  })

  it('takes the second step of the sign-in asked here with a passkey', async () => {
    const { s, cloud, fake } = withPasskeys()
    s.signIn.twoStep = true
    s.signIn.pollsToWait = Infinity
    await cloud.checkPasskeys()
    const waiting = cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 5)
    await new Promise((r) => setTimeout(r, 2))
    expect(await cloud.signInWithCode('654321')).toBe('second')
    // The account has a passkey: the app may offer it, and a reload remembers that.
    expect(cloud.state.secondPasskey).toBe(true)
    expect(cloud.pendingSignIn).toMatchObject({ second: true, passkey: true })
    const reloaded = new Cloud({ device: 'Test', fetch: s.fetch, persist: false })
    void reloaded.resumeSignIn(new AbortController().signal, 1e6)
    expect(reloaded.state.secondPasskey).toBe(true)
    // A passkey that does not verify counts as a wrong code; the right one signs in.
    fake.signature = 'bad'
    expect(await cloud.secondStepWithPasskey()).toEqual({ left: 4 })
    fake.signature = 'sig'
    expect(await cloud.secondStepWithPasskey()).toMatchObject({ email: 'ines@example.com' })
    expect(cloud.state.secondStep).toBe(false)
    expect(cloud.state.secondPasskey).toBe(false)
    expect((await waiting)?.email).toBe('ines@example.com')
    // The options named the account's passkeys.
    expect(fake.given[0]).toMatchObject({
      challenge: 'c-second',
      allowCredentials: [{ id: 'cred-1' }],
    })
  })

  it('takes the second step on the link’s page with a passkey', async () => {
    const { s, cloud } = withPasskeys()
    s.signIn.twoStep = true
    await cloud.checkPasskeys()
    expect(await cloud.enterWithLink('l1')).toBe('second')
    expect(cloud.state.secondPasskey).toBe(true)
    expect(await cloud.enterWithLink('l1', { passkey: true })).toMatchObject({
      email: 'ines@example.com',
    })
    expect(s.calls.slice(-2)).toEqual([
      'POST /auth/sign-in/second/options',
      'POST /auth/sign-in/enter',
    ])
    // An account without a passkey is asked for its code only.
    const plain = withPasskeys({ held: false })
    plain.s.signIn.twoStep = true
    expect(await plain.cloud.enterWithLink('l1')).toBe('second')
    expect(plain.cloud.state.secondPasskey).toBe(false)
  })

  it('lists the account’s passkeys and the proofs adding one takes', async () => {
    const { cloud } = withPasskeys()
    await signedIn(cloud)
    const list = await cloud.passkeys()
    expect(list).toEqual({
      passkeys: [
        {
          id: 'pk0',
          credentialId: 'cred-1',
          name: 'iCloud Keychain',
          synced: true,
          createdAt: '2026-11-01T00:00:00Z',
          createdOn: 'web',
          lastUsedAt: null,
        },
      ],
      proofs: ['passkey', 'email'],
      most: 20,
    })
  })

  it('adds a passkey with the emailed code, with the authenticator’s code, and with a passkey', async () => {
    // The emailed code: the account has no two-step sign-in and no passkey yet.
    const first = withPasskeys({ held: false })
    await signedIn(first.cloud)
    await first.cloud.checkPasskeys()
    expect((await first.cloud.passkeys()).proofs).toEqual(['email'])
    await first.cloud.api.sendPasskeyCode()
    // A wrong code is refused as a proof, with the tries that code has left.
    const wrong = await first.cloud.addPasskey({ emailCode: '000000' }).catch((e) => e)
    expect(wrong).toBeInstanceOf(CloudError)
    expect(wrong).toMatchObject({ status: 403, code: 'proof' })
    expect(proofTriesLeft(wrong)).toBe(4)
    const made = await first.cloud.addPasskey({ emailCode: '135 790' })
    expect(made).toMatchObject({ id: 'pk1', name: 'iCloud Keychain', createdOn: 'web' })
    expect(first.fake.calls).toEqual(['create'])
    expect(first.fake.given[0]).toMatchObject({ challenge: 'c-register', user: { id: 'aGFuZGxl' } })
    // The account counts it at once.
    expect(first.cloud.state.account?.passkeys).toBe(1)

    // The authenticator's code, on an account with two-step sign-in.
    const coded = withPasskeys({ held: false })
    coded.s.signIn.twoStep = true
    await signedIn(coded.cloud)
    expect(await coded.cloud.addPasskey({ code: '111 222' })).toMatchObject({ id: 'pk1' })

    // One of the account's passkeys: its sheet, then the one that makes the new passkey.
    const keyed = withPasskeys()
    await signedIn(keyed.cloud)
    await keyed.cloud.checkPasskeys()
    await expect(keyed.cloud.addPasskey({ passkey: true })).resolves.toMatchObject({ id: 'pk1' })
    expect(keyed.fake.calls).toEqual(['get', 'create'])
    expect(keyed.s.calls).toContain('POST /passkeys/proof')
  })

  it('keeps the proof when the sheet that makes the passkey is closed, and refuses when the email cannot go', async () => {
    const { s, cloud, fake } = withPasskeys({ held: false })
    await signedIn(cloud)
    await cloud.checkPasskeys()
    await cloud.api.sendPasskeyCode()
    const hold: { options?: PasskeyCreationOptions } = {}
    fake.refuse = 'notAllowed'
    await expect(cloud.addPasskey({ emailCode: '135790' }, hold)).rejects.toMatchObject({
      reason: 'notAllowed',
    })
    expect(hold.options).toBeTruthy()
    // A provider that already holds one of the account's passkeys says so, and the options stay.
    fake.refuse = 'exists'
    await expect(cloud.addPasskey({ emailCode: 'ignored' }, hold)).rejects.toMatchObject({
      reason: 'exists',
    })
    expect(hold.options).toBeTruthy()
    // Pressed again: the same options, no second proof.
    const before = s.calls.filter((c) => c === 'POST /passkeys/options').length
    s.passkeys.mailDown = true
    await expect(cloud.addPasskey({ emailCode: 'ignored' }, hold)).rejects.toMatchObject({
      status: 503,
      code: 'mail',
    })
    expect(s.calls.filter((c) => c === 'POST /passkeys/options').length).toBe(before)
    expect(s.passkeys.list).toEqual([])
    // The options were spent on it: they are dropped, and the next press gives the proof again.
    expect(hold.options).toBeUndefined()
    s.passkeys.mailDown = false
    // The emailed code went with them: it is over.
    const over = await cloud.addPasskey({ emailCode: '135790' }, hold).catch((e) => e)
    expect(over).toMatchObject({ code: 'proof' })
    expect(proofTriesLeft(over)).toBe(0)
    await cloud.api.sendPasskeyCode()
    await expect(cloud.addPasskey({ emailCode: '135790' }, hold)).resolves.toMatchObject({
      id: 'pk1',
    })
  })

  it('drops options Shiro Cloud no longer takes, so the proof is asked again', async () => {
    const { s, cloud, fake } = withPasskeys()
    await signedIn(cloud)
    await cloud.checkPasskeys()
    const hold: { options?: PasskeyCreationOptions } = {}
    fake.refuse = 'notAllowed'
    fake.refuseOn = 'create'
    await expect(cloud.addPasskey({ passkey: true }, hold)).rejects.toMatchObject({
      reason: 'notAllowed',
    })
    // Replaced meanwhile (options asked in another tab), or already used.
    s.passkeys.proven = false
    await expect(cloud.addPasskey({ passkey: true }, hold)).rejects.toMatchObject({
      status: 400,
      code: 'passkey',
    })
    expect(hold.options).toBeUndefined()
    // Pressed again: the passkey's sheet proves it, then the one that makes the new passkey.
    await expect(cloud.addPasskey({ passkey: true }, hold)).resolves.toMatchObject({ id: 'pk1' })
    expect(fake.calls).toEqual(['get', 'create', 'create', 'get', 'create'])
  })

  it('answers each refused proof as Shiro Cloud says it', async () => {
    // The authenticator's code: wrong, then held for the hour. No tries are named.
    const coded = withPasskeys({ held: false })
    coded.s.signIn.twoStep = true
    await signedIn(coded.cloud)
    for (let i = 0; i < 5; i++) {
      const wrong = await coded.cloud.addPasskey({ code: '000000' }).catch((e) => e)
      expect(wrong).toMatchObject({ status: 403, code: 'proof' })
      expect(proofTriesLeft(wrong)).toBeUndefined()
    }
    await expect(coded.cloud.addPasskey({ code: '111222' })).rejects.toMatchObject({
      status: 429,
      code: 'too_many',
    })
    // With two-step sign-in on, the emailed code is not a proof for this account.
    await expect(coded.cloud.api.sendPasskeyCode()).rejects.toMatchObject({
      status: 409,
      code: 'two_step',
    })

    // A passkey that does not prove it is the writer.
    const keyed = withPasskeys()
    await signedIn(keyed.cloud)
    await keyed.cloud.checkPasskeys()
    keyed.fake.signature = 'bad'
    const failed = await keyed.cloud.addPasskey({ passkey: true }).catch((e) => e)
    expect(failed).toBeInstanceOf(CloudError)
    expect(failed).toMatchObject({ status: 403, code: 'proof' })
    expect(proofTriesLeft(failed)).toBeUndefined()

    // The emailed code: five wrong ones, and it is over until a new one is sent.
    const emailed = withPasskeys({ held: false })
    await signedIn(emailed.cloud)
    await emailed.cloud.checkPasskeys()
    await emailed.cloud.api.sendPasskeyCode()
    const lefts: unknown[] = []
    for (let i = 0; i < 5; i++)
      lefts.push(
        proofTriesLeft(await emailed.cloud.addPasskey({ emailCode: '000000' }).catch((e) => e)),
      )
    expect(lefts).toEqual([4, 3, 2, 1, 0])
    expect(
      proofTriesLeft(await emailed.cloud.addPasskey({ emailCode: '135790' }).catch((e) => e)),
    ).toBe(0)
    await emailed.cloud.api.sendPasskeyCode()
    await expect(emailed.cloud.addPasskey({ emailCode: '135790' })).resolves.toMatchObject({
      id: 'pk1',
    })

    // The most an account holds, a credential already on an account, and no passkey to prove with.
    const full = withPasskeys()
    full.s.passkeys.most = 1
    await signedIn(full.cloud)
    await full.cloud.checkPasskeys()
    await expect(full.cloud.addPasskey({ passkey: true })).rejects.toMatchObject({
      status: 409,
      code: 'most',
    })
    full.s.passkeys.most = 20
    full.s.passkeys.elsewhere = ['cred-new']
    await expect(full.cloud.addPasskey({ passkey: true })).rejects.toMatchObject({
      status: 409,
      code: 'exists',
    })
    full.s.passkeys.list = []
    await expect(full.cloud.addPasskey({ passkey: true })).rejects.toMatchObject({
      status: 409,
      code: 'none',
    })
  })

  it('refuses a passkey whose sign counter went back', async () => {
    const { cloud, fake } = withPasskeys()
    await cloud.checkPasskeys()
    fake.signature = 'cloned'
    await expect(cloud.signInWithPasskey({ locale: 'en' })).rejects.toMatchObject({
      status: 400,
      code: 'passkey_cloned',
    })
    expect(cloud.signedIn).toBe(false)
  })

  it('stops offering the passkey for the second step once the account holds none', async () => {
    const { s, cloud } = withPasskeys()
    s.signIn.twoStep = true
    s.signIn.pollsToWait = Infinity
    await cloud.checkPasskeys()
    void cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1e6)
    await new Promise((r) => setTimeout(r, 2))
    expect(await cloud.signInWithCode('654321')).toBe('second')
    expect(cloud.state.secondPasskey).toBe(true)
    // Removed on another device meanwhile.
    s.passkeys.list = []
    await expect(cloud.secondStepWithPasskey()).rejects.toMatchObject({ status: 409, code: 'none' })
    expect(cloud.state.secondStep).toBe(true)
    expect(cloud.state.secondPasskey).toBe(false)
    expect(cloud.pendingSignIn?.passkey).toBeUndefined()
    cloud.forgetSignIn()

    // The link's page the same way.
    const link = withPasskeys()
    link.s.signIn.twoStep = true
    await link.cloud.checkPasskeys()
    expect(await link.cloud.enterWithLink('l1')).toBe('second')
    link.s.passkeys.list = []
    await expect(link.cloud.enterWithLink('l1', { passkey: true })).rejects.toMatchObject({
      code: 'none',
    })
    expect(link.cloud.state.secondPasskey).toBe(false)
  })

  it('tells the provider every passkey the account holds after a passkey sign-in, whole or not at all', async () => {
    const { s, cloud, fake } = withPasskeys()
    s.passkeys.list.push({ ...s.passkeys.list[0]!, id: 'pk9', credentialId: 'cred-9' })
    await cloud.checkPasskeys()
    await cloud.signInWithPasskey({ locale: 'en', accepted: () => cloud.passkeys() })
    await new Promise((r) => setTimeout(r, 1))
    expect(fake.signals.filter((x) => x.kind === 'accepted')).toEqual([
      {
        kind: 'accepted',
        rpId: 'localhost',
        userId: 'aGFuZGxl',
        credentialIds: ['cred-1', 'cred-9'],
      },
    ])
    // A list that could not be loaded says nothing.
    const unloaded = withPasskeys()
    await unloaded.cloud.checkPasskeys()
    await unloaded.cloud.signInWithPasskey({ locale: 'en', accepted: async () => null })
    await new Promise((r) => setTimeout(r, 1))
    expect(unloaded.fake.signals.map((x) => x.kind)).toEqual(['details'])
    // Nor does one where a passkey comes without its credential id (an older Shiro Cloud).
    const older = withPasskeys()
    older.s.passkeys.list.push({ ...older.s.passkeys.list[0]!, id: 'pk9', credentialId: 'cred-9' })
    older.s.passkeys.withoutId = ['pk9']
    await older.cloud.checkPasskeys()
    await older.cloud.signInWithPasskey({ locale: 'en', accepted: () => older.cloud.passkeys() })
    await new Promise((r) => setTimeout(r, 1))
    expect(older.fake.signals.map((x) => x.kind)).toEqual(['details'])
  })

  it('renames and removes a passkey, and tells the provider it is gone', async () => {
    const { s, cloud, fake } = withPasskeys()
    s.passkeys.list.push({ ...s.passkeys.list[0]!, id: 'pk9', credentialId: 'cred-9' })
    await signedIn(cloud)
    await cloud.checkPasskeys()
    expect(await cloud.renamePasskey('pk0', 'Mac at home')).toMatchObject({ name: 'Mac at home' })
    await expect(cloud.renamePasskey('pk0', '  ')).rejects.toMatchObject({
      status: 400,
      code: 'name',
    })
    await cloud.removePasskey('pk0', 'cred-1')
    expect(s.passkeys.list.map((p) => p.id)).toEqual(['pk9'])
    expect(fake.signals).toEqual([{ kind: 'unknown', rpId: 'localhost', credentialId: 'cred-1' }])
    await expect(cloud.removePasskey('pk0', 'cred-1')).rejects.toMatchObject({
      status: 404,
      code: 'passkey',
    })
    // Without its credential id (an older Shiro Cloud) nothing can be told.
    await cloud.removePasskey('pk9')
    expect(cloud.state.account?.passkeys).toBeUndefined()
    expect(fake.signals).toHaveLength(1)
  })

  it('tells the provider nothing where passkeys do not show', async () => {
    const { s, cloud, fake } = withPasskeys()
    s.passkeys.rpId = 'meetshiro.com'
    await signedIn(cloud)
    await cloud.checkPasskeys()
    await cloud.removePasskey('pk0', 'cred-1')
    expect(fake.signals).toEqual([])
  })

  it('turns two-step sign-in off and makes new recovery codes with a passkey', async () => {
    const { s, cloud, fake } = withPasskeys()
    s.signIn.twoStep = true
    await signedIn(cloud)
    await cloud.checkPasskeys()
    expect(await cloud.renewRecoveryCodes({ passkey: true })).toEqual(['aaaaa-bbbbb'])
    fake.signature = 'bad'
    await expect(cloud.turnOffTwoStep({ passkey: true })).rejects.toBeInstanceOf(CloudError)
    expect(s.signIn.twoStep).toBe(true)
    fake.signature = 'sig'
    await cloud.turnOffTwoStep({ passkey: true })
    expect(s.signIn.twoStep).toBe(false)
    expect(fake.calls).toEqual(['get', 'get', 'get'])
    // The code still works as before.
    s.signIn.twoStep = true
    await cloud.turnOffTwoStep('111222')
    expect(s.signIn.twoStep).toBe(false)
  })
})
