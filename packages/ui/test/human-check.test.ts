import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { BackendKey } from '../src/backend/types'
import { withCloud } from '../src/cloud/backend'
import { Cloud } from '../src/cloud/cloud'
import SignInPanel from '../src/components/settings/SignInPanel.vue'
import { createShiroI18n } from '../src/i18n'
import { memorySecrets, server } from './cloud-server'

type Asking = { lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'; asking(on: boolean): void }

function panel(
  humanCheck?: (el: HTMLElement, o: Asking) => () => void,
  web: {
    human?: () => Promise<string | undefined>
    signInHere?: (url: string) => void
    mode?: 'join' | 'return'
    /** Each call that reaches Shiro Cloud: its path and the check it carries. */
    calls?: { path: string; human: string | null }[]
  } = {},
) {
  const to = server().fetch
  const cloud = new Cloud({
    device: 'Test',
    fetch: async (url, init) => {
      const path = new URL(String(url)).pathname.replace('/v1', '')
      web.calls?.push({ path, human: new Headers(init?.headers).get('x-shiro-human') })
      if (path !== '/auth/password') return to(url, init)
      // As Shiro Cloud does: a password without a passing check is refused.
      const ok = new Headers(init?.headers).get('x-shiro-human') === 'token'
      return new Response(
        JSON.stringify(ok ? { code: 'password', message: 'x' } : { code: 'human', message: 'x' }),
        { status: ok ? 401 : 403, headers: { 'content-type': 'application/json' } },
      )
    },
    persist: false,
    secrets: memorySecrets(),
    human: web.human,
  })
  const backend = withCloud(null, cloud)
  if (humanCheck) backend.humanCheck = humanCheck
  if (web.signInHere) backend.signInHere = web.signInHere
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { render: () => null } }],
  })
  return mount(SignInPanel, {
    props: web.mode ? { mode: web.mode } : {},
    attachTo: document.body,
    global: {
      plugins: [createPinia(), createShiroI18n('fr'), router],
      provide: { [BackendKey]: backend },
    },
  })
}

const dialog = () => document.querySelector<HTMLElement>('[data-testid="human-check"]')
const open = () => dialog()?.hasAttribute('data-open') ?? false

/** Opens the password under the email and fills both. */
async function typePassword(w: ReturnType<typeof panel>) {
  await w.find('[data-testid="sign-in-email"]').setValue('ines@example.com')
  await w.find('[aria-expanded="false"]').trigger('click')
  await flushPromises()
  await w.find('[data-testid="sign-in-password"]').setValue('heron over the still pond')
}

/** A web check whose box Cloudflare wants clicked, and whose answer the test gives. */
function asksForAClick() {
  let o!: Asking
  let answer!: (token: string | undefined) => void
  const shown: { el: HTMLElement; lang: string }[] = []
  let removed = 0
  return {
    check: (el: HTMLElement, opts: Asking) => {
      o = opts
      shown.push({ el, lang: opts.lang })
      return () => removed++
    },
    human: () => new Promise<string | undefined>((r) => (answer = r)),
    ask: () => o.asking(true),
    answer: (token: string | undefined) => {
      o.asking(false)
      answer(token)
    },
    shown,
    removed: () => removed,
  }
}

describe('the human check in the sign-in form', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('starts unseen as soon as the form shows, and goes with the form', async () => {
    const c = asksForAClick()
    const w = panel(c.check)
    await flushPromises()
    expect(c.shown).toHaveLength(1)
    expect(c.shown[0]!.lang).toBe('fr')
    expect(dialog()!.contains(c.shown[0]!.el)).toBe(true)
    expect(open()).toBe(false)
    expect(dialog()!.inert).toBe(true)
    w.unmount()
    expect(c.removed()).toBe(1)
  })

  it('opens a dialog only when Cloudflare wants a click on a sign-in asked here', async () => {
    const c = asksForAClick()
    const left: string[] = []
    const w = panel(c.check, { human: c.human, signInHere: (url) => left.push(url) })
    await flushPromises()
    // Cloudflare wants a click before anyone asked to sign in: nothing shows yet.
    c.ask()
    await flushPromises()
    expect(open()).toBe(false)
    // Continue with Google: now the dialog asks for the click.
    await w.find('.providers button').trigger('click')
    await flushPromises()
    expect(open()).toBe(true)
    expect(dialog()!.inert).toBe(false)
    expect(dialog()!.textContent).toContain('Une vérification rapide')
    // The box is ticked: the dialog goes, and Google takes the tab.
    c.answer('token')
    await flushPromises()
    expect(open()).toBe(false)
    expect(left).toHaveLength(1)
  })

  it('keeps the box through an email sign-in, whose wait takes the form’s place', async () => {
    const c = asksForAClick()
    const w = panel(c.check, { human: c.human })
    await flushPromises()
    c.ask()
    await w.find('[data-testid="sign-in-email"]').setValue('ines@example.com')
    await w.find('form').trigger('submit')
    await flushPromises()
    // The wait shows at once, but the box it asks a click on is the one the form started.
    expect(w.find('[data-testid="sign-in-waiting"]').exists()).toBe(true)
    expect(open()).toBe(true)
    expect(c.removed()).toBe(0)
    expect(dialog()!.contains(c.shown[0]!.el)).toBe(true)
    // The box is ticked: the dialog goes, and the email is on its way.
    c.answer('token')
    await flushPromises()
    expect(open()).toBe(false)
    expect(w.find('[data-testid="sign-in-code"]').exists()).toBe(true)
    expect(w.find('[data-testid="sign-in-error"]').exists()).toBe(false)
  })

  it('gives the sign-in up when the dialog is cancelled, and Google does not open', async () => {
    const c = asksForAClick()
    const left: string[] = []
    const w = panel(c.check, { human: c.human, signInHere: (url) => left.push(url) })
    await flushPromises()
    c.ask()
    await w.find('.providers button').trigger('click')
    await flushPromises()
    expect(open()).toBe(true)
    const cancel = [...dialog()!.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Annuler',
    )!
    cancel.click()
    await flushPromises()
    expect(open()).toBe(false)
    // The box answers late: the sign-in was given up, so nothing more happens.
    c.answer('token')
    await flushPromises()
    expect(left).toHaveLength(0)
    expect(w.find('form').exists()).toBe(true)
  })

  for (const [mode, path] of [
    ['return', '/auth/password'],
    ['join', '/auth/sign-up'],
  ] as const)
    it(`asks for the click on a password too (${path})`, async () => {
      const c = asksForAClick()
      const calls: { path: string; human: string | null }[] = []
      const w = panel(c.check, { human: c.human, mode, calls })
      await flushPromises()
      c.ask()
      await typePassword(w)
      expect(open()).toBe(false)
      await w.find('form').trigger('submit')
      await flushPromises()
      expect(open()).toBe(true)
      c.answer('token')
      await flushPromises()
      expect(open()).toBe(false)
      expect(calls.filter((x) => x.path === path)).toEqual([{ path, human: 'token' }])
    })

  for (const [mode, path] of [
    ['return', '/auth/password'],
    ['join', '/auth/sign-up'],
  ] as const)
    it(`sends nothing once the dialog is cancelled (${path})`, async () => {
      const c = asksForAClick()
      const calls: { path: string; human: string | null }[] = []
      const w = panel(c.check, { human: c.human, mode, calls })
      await flushPromises()
      c.ask()
      await typePassword(w)
      await w.find('form').trigger('submit')
      await flushPromises()
      const cancel = [...dialog()!.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === 'Annuler',
      )!
      cancel.click()
      await flushPromises()
      expect(open()).toBe(false)
      c.answer('token')
      await flushPromises()
      expect(calls.filter((x) => x.path === path)).toEqual([])
      expect(w.find('[data-testid="sign-in-error"]').exists()).toBe(false)
    })

  it('says nothing of the first try when the password is sent twice', async () => {
    const waiting: ((t: string | undefined) => void)[] = []
    const calls: { path: string; human: string | null }[] = []
    // As the web's check does: a newer sign-in sends the one before on without an answer.
    const human = () => {
      for (const w of waiting.splice(0)) w(undefined)
      return new Promise<string | undefined>((r) => waiting.push(r))
    }
    const w = panel(() => () => {}, { human, mode: 'return', calls })
    await flushPromises()
    await typePassword(w)
    await w.find('form').trigger('submit')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.find('[data-testid="sign-in-error"]').exists()).toBe(false)
    for (const r of waiting.splice(0)) r('token')
    await flushPromises()
    expect(calls.filter((x) => x.path === '/auth/password')).toEqual([
      { path: '/auth/password', human: 'token' },
    ])
  })

  it('shows nothing where the app has no check (desktop, phone)', async () => {
    panel()
    await flushPromises()
    expect(dialog()).toBeNull()
  })
})
