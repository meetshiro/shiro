import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { BackendKey, type Backend, type UpdateState, type Updates } from '../src/backend/types'
import AboutPage from '../src/components/settings/AboutPage.vue'
import UpdateCard from '../src/components/shell/UpdateCard.vue'
import { createShiroI18n } from '../src/i18n'
import { QUIET_BEFORE_CARD_MS, useUpdatesStore } from '../src/stores/updates'
import { useUiStore } from '../src/stores/ui'
import { keepPlace, keptAddress, restorePlace, takePlace } from '../src/updates/place'
import { CHECK_EVERY_MS, CHECK_ON_RETURN_MS, webUpdates } from '../src/updates/web'

const json = (v: unknown, status = 200) =>
  new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })

/** A page as the web check sees it: visible or not, and the events it listens to. */
function page() {
  const heard = new Map<string, ((e: Event) => void)[]>()
  const target = {
    addEventListener: (name: string, cb: (e: Event) => void) =>
      void heard.set(name, [...(heard.get(name) ?? []), cb]),
    removeEventListener: () => undefined,
  }
  const doc = { visibilityState: 'visible' as DocumentVisibilityState, ...target }
  return {
    doc: doc as unknown as Document,
    win: target as unknown as Window,
    fire(name: string) {
      const e = { prevented: false, preventDefault: () => (e.prevented = true) }
      for (const cb of heard.get(name) ?? []) cb(e as unknown as Event)
      return e
    },
  }
}

describe('how an open tab learns of a new web build', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('asks at once, every 15 minutes in view, and when the tab comes back after 5', async () => {
    const p = page()
    let published = '20261110.0912'
    let asked = 0
    const seen: UpdateState[] = []
    const u = webUpdates({
      version: '20261110.0912',
      fetch: (async (url: string, init?: RequestInit) => {
        asked++
        expect(url).toBe('/version.json')
        expect(init?.cache).toBe('no-store')
        return json({ version: published, sha: 'abc' })
      }) as typeof fetch,
      document: p.doc,
      window: p.win,
    })
    u.watch((s) => seen.push(s))
    await vi.advanceTimersByTimeAsync(0)
    expect(asked).toBe(1)
    expect(seen).toEqual([{ status: 'none' }])

    // A deploy. Nothing until the next look.
    published = '20261110.1503'
    await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS - 1000)
    expect(asked).toBe(1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(asked).toBe(2)
    expect(seen.at(-1)).toEqual({ status: 'ready', version: '20261110.1503' })

    // Hidden, the tab does not ask; back in view, it asks if the last look is 5 minutes old.
    ;(p.doc as { visibilityState: string }).visibilityState = 'hidden'
    await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS)
    expect(asked).toBe(2)
    ;(p.doc as { visibilityState: string }).visibilityState = 'visible'
    p.fire('visibilitychange')
    await vi.advanceTimersByTimeAsync(0)
    expect(asked).toBe(3)
    p.fire('visibilitychange')
    await vi.advanceTimersByTimeAsync(CHECK_ON_RETURN_MS - 1000)
    expect(asked).toBe(3)
    u.stop()
  })

  it('takes anything but the expected file as no news', async () => {
    const p = page()
    const answers: (() => Response | Promise<Response>)[] = [
      // Before the first deploy that publishes the file, the address answers with the app's page.
      () =>
        new Response('<!doctype html><html></html>', { headers: { 'content-type': 'text/html' } }),
      () => json({ nope: true }),
      () => json({ version: 7 }),
      () => json({ message: 'gone' }, 404),
      () => Promise.reject(new TypeError('Failed to fetch')),
      () => json({ version: '20261110.0912' }),
    ]
    for (const answer of answers) {
      const u = webUpdates({
        version: '20261110.0912',
        fetch: (async () => answer()) as typeof fetch,
        document: p.doc,
        window: p.win,
      })
      expect(await u.check()).toEqual({ status: 'none' })
    }
  })

  it('offers a refresh at once when a part of the app can no longer be loaded', async () => {
    const p = page()
    const seen: UpdateState[] = []
    let published: unknown = { version: '20261201.0800' }
    const u = webUpdates({
      version: '20261110.0912',
      fetch: (async () => json(published)) as typeof fetch,
      document: p.doc,
      window: p.win,
    })
    u.watch((s) => seen.push(s))
    await vi.advanceTimersByTimeAsync(0)
    // Vite would throw from the failed import: the card takes it from here.
    expect(p.fire('vite:preloadError').prevented).toBe(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(seen.at(-1)).toEqual({ status: 'ready', version: '20261201.0800', broken: true })
    u.stop()

    // Even when the newest version cannot be read: only a reload can load that part again.
    const lost = page()
    published = '<html>'
    const v = webUpdates({
      version: '20261110.0912',
      fetch: (async () => new Response('<html>')) as typeof fetch,
      document: lost.doc,
      window: lost.win,
    })
    const last: UpdateState[] = []
    v.watch((s) => last.push(s))
    lost.fire('vite:preloadError')
    await vi.advanceTimersByTimeAsync(0)
    expect(last.at(-1)).toEqual({ status: 'ready', version: '20261110.0912', broken: true })
    v.stop()
  })

  it('reloads the page to take the update', async () => {
    const reload = vi.fn()
    const u = webUpdates({ version: '1', fetch: (async () => json({})) as typeof fetch, reload })
    expect(u.kind).toBe('refresh')
    await u.apply()
    expect(reload).toHaveBeenCalledOnce()
  })
})

describe('the place kept across a refresh', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    sessionStorage.clear()
  })

  function scene() {
    document.body.innerHTML = `
      <div class="ms"><div class="ProseMirror" contenteditable="true" tabindex="0">
        <p>The keeper climbed the stairs at dusk.</p>
        <p>The lamp <span contenteditable="false">Omar</span>was cold. <em>He lit it.</em></p>
        <p>Then he slept.</p>
      </div></div>`
    return {
      ms: document.querySelector<HTMLElement>('.ms')!,
      editor: document.querySelector<HTMLElement>('.ProseMirror')!,
    }
  }
  const caret = () => {
    const s = document.getSelection()!
    return `${(s.anchorNode as Text).data.slice(0, s.anchorOffset)}|${(s.anchorNode as Text).data.slice(s.anchorOffset)}`
  }

  it('puts the caret and the scroll back, counting only the writer’s own text', async () => {
    const { ms, editor } = scene()
    const em = editor.querySelector('em')!.firstChild as Text
    const range = document.createRange()
    range.setStart(em, 3)
    range.collapse(true)
    document.getSelection()!.removeAllRanges()
    document.getSelection()!.addRange(range)
    ms.scrollTop = 420
    keepPlace()

    // The reload: the same scene, drawn again, with a co-writer's name tag somewhere else.
    const fresh = scene()
    fresh.editor.querySelector('[contenteditable="false"]')!.remove()
    fresh.editor
      .querySelector('p')!
      .insertAdjacentHTML('afterbegin', '<span contenteditable="false">Ines is here</span>')
    expect(await restorePlace()).toBe(true)
    expect(caret()).toBe('He |lit it.')
    expect(fresh.ms.scrollTop).toBe(420)
    // Once: a later reload by hand starts where the app starts.
    expect(takePlace()).toBeNull()
  })

  it('waits for the scene’s text, and leaves another page alone', async () => {
    const { editor } = scene()
    const last = editor.querySelectorAll('p')[2]!.firstChild as Text
    const range = document.createRange()
    range.setStart(last, 4)
    range.collapse(true)
    document.getSelection()!.removeAllRanges()
    document.getSelection()!.addRange(range)
    keepPlace()
    const kept = sessionStorage.getItem('shiro.update.place')!

    // The editor is there before its text is.
    document.body.innerHTML =
      '<div class="ms"><div class="ProseMirror" tabindex="0"><p></p></div></div>'
    const waiting = restorePlace(document, sessionStorage, 2000)
    setTimeout(() => scene(), 150)
    expect(await waiting).toBe(true)
    expect(caret()).toContain('Then| he slept.')

    // The desktop app reopens the address it kept, when it is a route and a moment old.
    expect(keptAddress(sessionStorage)).toBeNull()
    sessionStorage.setItem(
      'shiro.update.place',
      kept.replace(/"path":"[^"]*"/, '"path":"#/project/p1/write/s1"'),
    )
    expect(keptAddress(sessionStorage)).toBe('#/project/p1/write/s1')
    sessionStorage.setItem(
      'shiro.update.place',
      kept.replace(/"at":\d+/, '"at":1').replace(/"path":"[^"]*"/, '"path":"#/x"'),
    )
    expect(keptAddress(sessionStorage)).toBeNull()
    sessionStorage.setItem('shiro.update.place', kept)

    // Kept for another address, or long ago: nothing moves.
    sessionStorage.setItem('shiro.update.place', kept.replace('"path":"', '"path":"/elsewhere'))
    expect(await restorePlace()).toBe(false)
    sessionStorage.setItem('shiro.update.place', kept.replace(/"at":\d+/, '"at":1'))
    expect(await restorePlace()).toBe(false)
  })
})

/** A platform's updates, driven by the test. */
function fakeUpdates(kind: Updates['kind'], version = '1.1.0') {
  let cb: (s: UpdateState) => void = () => undefined
  let state: UpdateState = { status: 'none' }
  const u = {
    kind,
    version,
    watch(f: (s: UpdateState) => void) {
      cb = f
      f(state)
      return () => undefined
    },
    check: vi.fn(async () => state),
    apply: vi.fn(async () => undefined),
    set(s: UpdateState) {
      state = s
      cb(s)
    },
  }
  return u
}

function app(updates: ReturnType<typeof fakeUpdates> | undefined, more: Partial<Backend> = {}) {
  const cloud = {
    state: reactive({ online: true }),
    waiting: 0,
    reachable: true,
    sendNow: vi.fn(),
  }
  const backend = { kind: 'web', updates, cloud, ...more } as unknown as Backend
  const pinia = createPinia()
  setActivePinia(pinia)
  const global = {
    plugins: [pinia, createShiroI18n('en')],
    provide: { [BackendKey]: backend },
    stubs: { DialogHeron: true, Transition: false },
  }
  return { backend, cloud, global, pinia }
}

describe('the update card', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
  })
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('waits for ten seconds without typing, then stays, out of focus mode, until Refresh', async () => {
    const u = fakeUpdates('refresh', '20261110.0912')
    const { global, cloud } = app(u)
    const w = mount(UpdateCard, { global, attachTo: document.body })
    const card = () => w.find('[data-testid="update-card"]')
    u.set({ status: 'ready', version: '20261110.1503' })
    await flushPromises()
    expect(card().exists()).toBe(false)

    // Typing keeps it away: each key starts the ten seconds again.
    await vi.advanceTimersByTimeAsync(QUIET_BEFORE_CARD_MS - 1000)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
    await vi.advanceTimersByTimeAsync(QUIET_BEFORE_CARD_MS - 1000)
    expect(card().exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(1000)
    expect(card().exists()).toBe(true)
    expect(card().text()).toContain('A new version of Shiro is ready')
    expect(card().text()).toContain('Your writing is saved. Refresh when it suits you.')
    // Once shown it stays: typing again does not hide it, and nothing closes it.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'b' }))
    await vi.advanceTimersByTimeAsync(1000)
    expect(card().exists()).toBe(true)
    expect(
      card()
        .findAll('button')
        .map((b) => b.text()),
    ).toEqual(['Refresh'])
    // In the window's bottom left corner, from the stylesheet (--corner-left): nothing read from
    // the page, so it is in the same place whatever is open.
    expect(card().attributes('style')).toBeUndefined()

    // Focus mode hides it until focus ends.
    const ui = useUiStore()
    ui.focus = true
    await flushPromises()
    expect(card().exists()).toBe(false)
    ui.focus = false
    await flushPromises()
    expect(card().exists()).toBe(true)

    // Offline, a reload would leave no app at all.
    cloud.state.online = false
    await flushPromises()
    const apply = () => w.find('[data-testid="update-apply"]')
    expect(apply().text()).toBe('Refresh when online')
    expect(apply().attributes('disabled')).toBeDefined()
    cloud.state.online = true
    await flushPromises()
    expect(apply().text()).toBe('Refresh')

    await apply().trigger('click')
    await vi.advanceTimersByTimeAsync(0)
    expect(cloud.sendNow).toHaveBeenCalled()
    expect(u.apply).toHaveBeenCalledOnce()
    // The place is kept for the page that comes next.
    expect(sessionStorage.getItem('shiro.update.place')).toBeTruthy()
    w.unmount()
  })

  it('cannot be put away: a newer version keeps it, and it goes only when nothing is due', async () => {
    const u = fakeUpdates('refresh')
    const { global } = app(u)
    const w = mount(UpdateCard, { global, attachTo: document.body })
    const card = () => w.find('[data-testid="update-card"]')
    u.set({ status: 'ready', version: '2' })
    await vi.advanceTimersByTimeAsync(QUIET_BEFORE_CARD_MS)
    expect(card().exists()).toBe(true)
    expect(w.find('[data-testid="update-later"]').exists()).toBe(false)
    // A newer one while it shows: still there, mid-sentence or not.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
    u.set({ status: 'ready', version: '3' })
    await flushPromises()
    expect(card().exists()).toBe(true)
    // Minutes later it is still there.
    await vi.advanceTimersByTimeAsync(60_000)
    expect(card().exists()).toBe(true)
    u.set({ status: 'none' })
    await flushPromises()
    expect(card().exists()).toBe(false)
    w.unmount()
  })

  it('says at once when a part of the app could not open', async () => {
    const u = fakeUpdates('refresh')
    const { global } = app(u)
    const w = mount(UpdateCard, { global, attachTo: document.body })
    u.set({ status: 'ready', version: '2', broken: true })
    await flushPromises()
    const card = w.find('[data-testid="update-card"]')
    expect(card.text()).toContain('This part of Shiro was updated')
    expect(card.text()).toContain('Refresh to open it.')
    expect(w.find('[data-testid="update-later"]').exists()).toBe(false)
    w.unmount()
  })

  it('on the Mac offers Restart and What’s new, and waits for what is not uploaded', async () => {
    const u = fakeUpdates('restart', '1.1.0')
    const opened: string[] = []
    const { global, cloud } = app(u, {
      kind: 'desktop',
      openExternal: (url) => void opened.push(url),
    })
    const w = mount(UpdateCard, { global, attachTo: document.body })
    u.set({ status: 'ready', version: '1.2.0' })
    await vi.advanceTimersByTimeAsync(QUIET_BEFORE_CARD_MS)
    const card = w.find('[data-testid="update-card"]')
    expect(card.text()).toContain('Shiro 1.2.0 is ready')
    expect(card.text()).toContain('It installs the next time you quit, or now with a restart.')
    await w.find('[data-testid="update-whats-new"]').trigger('click')
    expect(opened).toEqual(['https://meetshiro.com/whats-new/'])

    // Changes still going up: the button reads Saving…, for five seconds at most.
    cloud.waiting = 3
    const apply = w.find('[data-testid="update-apply"]')
    expect(apply.text()).toBe('Restart')
    await apply.trigger('click')
    await vi.advanceTimersByTimeAsync(1000)
    expect(apply.text()).toBe('Saving…')
    expect(u.apply).not.toHaveBeenCalled()
    cloud.waiting = 0
    await vi.advanceTimersByTimeAsync(200)
    expect(u.apply).toHaveBeenCalledOnce()
    // The app starts again as a new process: its place is kept where that one can read it.
    expect(sessionStorage.getItem('shiro.update.place')).toBeNull()
    expect(localStorage.getItem('shiro.update.place')).toBeTruthy()
    w.unmount()
  })

  it('says to move Shiro to Applications where it cannot update itself', async () => {
    const u = fakeUpdates('restart')
    const { global } = app(u, { kind: 'desktop' })
    const w = mount(UpdateCard, { global, attachTo: document.body })
    u.set({ status: 'unmovable' })
    await vi.advanceTimersByTimeAsync(QUIET_BEFORE_CARD_MS)
    const card = w.find('[data-testid="update-card"]')
    expect(card.text()).toContain('Move Shiro to your Applications folder to get updates')
    expect(w.find('[data-testid="update-apply"]').exists()).toBe(false)
    // It stays: the app cannot update until it is moved.
    expect(card.findAll('button')).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(w.find('[data-testid="update-card"]').exists()).toBe(true)
    w.unmount()
  })

  it('never shows where the platform takes no updates by itself', async () => {
    const { global } = app(undefined)
    const w = mount(UpdateCard, { global })
    await vi.advanceTimersByTimeAsync(QUIET_BEFORE_CARD_MS * 2)
    expect(w.find('[data-testid="update-card"]').exists()).toBe(false)
    expect(useUpdatesStore().available).toBe(false)
    w.unmount()
  })
})

describe('Settings, About', () => {
  it('shows the version, whether it is up to date, and looks on request', async () => {
    const u = fakeUpdates('restart', '1.1.0')
    const { global } = app(u, { kind: 'desktop' })
    const w = mount(AboutPage, { global })
    await flushPromises()
    expect(w.find('[data-testid="about-version"]').text()).toBe('Version 1.1.0')
    expect(w.find('[data-testid="about-status"]').text()).toBe('Up to date')
    u.check.mockImplementationOnce(async () => ({ status: 'ready', version: '1.2.0' }))
    await w.find('[data-testid="about-check"]').trigger('click')
    await flushPromises()
    expect(u.check).toHaveBeenCalledOnce()
    expect(w.find('[data-testid="about-status"]').text()).toBe('Shiro 1.2.0 is ready')
    expect(w.find('[data-testid="about-apply"]').text()).toBe('Restart')
  })

  it('says how a phone app updates', async () => {
    const { global } = app(undefined, { store: true })
    const w = mount(AboutPage, { global })
    await flushPromises()
    expect(w.text()).toContain('This app updates through its store.')
    expect(w.find('[data-testid="about-check"]').exists()).toBe(false)
  })
})
