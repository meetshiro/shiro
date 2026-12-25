import { expect, test, type Page } from '@playwright/test'

// Accounts (spec section 12): optional, signed in from the browser, and silent until then.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({
          locale: 'en',
          theme: 'paper',
          editor: { view: 'scene', viewChosen: true },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
})

const ACCOUNT = {
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines Marlowe',
  newsletter: 'off',
  locale: 'en',
  plan: 'free',
  storage: { used: 120e6, limit: 1e9 },
  createdAt: '2026-10-28T00:00:00Z',
}

/** Shiro Cloud's API, answered in the test. Returns every request the app made. */
async function cloud(
  page: Page,
  o: {
    typed?: boolean
    twoStep?: boolean
    exists?: boolean
    taken?: boolean
    /** Two weeks have passed without confirming: the app asks first thing. */
    must?: boolean
  } = {},
) {
  const seen: { method: string; path: string; body: unknown }[] = []
  let polls = 0
  let collected = false
  let mailAddress: string | null = null
  let mailMade = 0
  // Two-step sign-in (`o.twoStep` starts with it on): the authenticator's code is 111 222.
  let twoStep = !!o.twoStep
  let proven = false
  const RECOVERY = Array.from({ length: 10 }, (_, i) => `abcde-fgh${i}${i}`)
  let hasPassword = false
  // An account created with a password: its address waits for the code 246 810.
  let unconfirmed = false
  // `o.taken`: someone else proved the address since, and has an account of their own on it.
  let taken = !!o.taken
  let address = ACCOUNT.email
  const account = () => ({
    ...ACCOUNT,
    email: address,
    ...(twoStep ? { twoStep: true } : {}),
    ...(hasPassword ? { password: true } : {}),
    ...(unconfirmed ? { unconfirmed: true } : {}),
    ...(unconfirmed && taken ? { addressTaken: true } : {}),
    ...(unconfirmed && o.must ? { mustConfirm: true } : {}),
  })
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    const path = new URL(r.url()).pathname
    seen.push({ method: r.method(), path, body: r.postDataJSON() })
    const json = (v: unknown) => route.fulfill({ json: v })
    if (path === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2026-10-28T01:00:00Z' })
    if (path === '/v1/auth/sign-in/poll') {
      if (collected) return json({ state: 'expired' })
      // The link's page is approved after a moment, unless the test types the code (`o.typed`).
      return json(
        o.typed || ++polls < 2
          ? { state: 'waiting' }
          : { state: 'done', token: 'tok', account: ACCOUNT },
      )
    }
    // The code from the email is 654 321.
    if (path === '/v1/auth/sign-in/code') {
      const { code } = r.postDataJSON() as { code: string }
      if (code.replace(/\D/g, '') !== '654321') return json({ state: 'wrong', left: 4 })
      // An account with two-step sign-in is asked for its second step next.
      if (twoStep) {
        proven = true
        return json({ state: 'second' })
      }
      collected = true
      return json({ state: 'done', token: 'tok', account: ACCOUNT })
    }
    if (path === '/v1/auth/sign-in/second') {
      const { code } = r.postDataJSON() as { code: string }
      if (!proven) return json({ state: 'expired' })
      const recovered = RECOVERY.includes(code.trim().toLowerCase())
      if (!recovered && code.replace(/\D/g, '') !== '111222')
        return json({ state: 'wrong', left: 4 })
      collected = true
      return json({ state: 'done', token: 'tok', account: { ...ACCOUNT, twoStep: true } })
    }
    if (path === '/v1/two-step' && r.method() === 'GET')
      return json(
        twoStep ? { on: true, since: '2026-10-28T00:00:00Z', recoveryLeft: 10 } : { on: false },
      )
    if (path === '/v1/two-step/setup')
      return json({
        secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
        uri: 'otpauth://totp/Shiro:ines?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
        qr: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"><path d="M0 0h1v1H0z"/></svg>',
      })
    if (path === '/v1/two-step/on' || path === '/v1/two-step/off') {
      const { code } = r.postDataJSON() as { code: string }
      if (code.replace(/\D/g, '') !== '111222')
        return route.fulfill({ status: 400, json: { code: 'code', message: 'Not the code' } })
      twoStep = path.endsWith('/on')
      return twoStep ? json({ codes: RECOVERY }) : route.fulfill({ status: 204 })
    }
    if (path === '/v1/auth/sign-up') {
      // `o.exists`: the address already has an account, with another password.
      if (o.exists)
        return route.fulfill({ status: 409, json: { code: 'exists', message: 'Taken' } })
      hasPassword = true
      unconfirmed = true
      return json({ token: 'tok', account: account() })
    }
    if (path === '/v1/me/email/confirm') {
      const { code } = r.postDataJSON() as { code: string }
      if (code.replace(/\D/g, '') !== '246810') return json({ state: 'wrong', left: 4 })
      unconfirmed = false
      return json({ state: 'done', account: account() })
    }
    if (path === '/v1/me/email/code') {
      // An email on its way to the address: the account waits for it.
      taken = false
      return route.fulfill({ status: 204 })
    }
    // A mistyped address, changed before it is confirmed.
    if (path === '/v1/me/email') {
      const { email } = r.postDataJSON() as { email: string }
      if (email === 'marc@example.com')
        return route.fulfill({ status: 409, json: { code: 'exists', message: 'Taken' } })
      address = email
      taken = false
      return json(account())
    }
    // The email's link, confirmed in a browser somewhere else.
    if (path === '/test/confirm-link') {
      unconfirmed = false
      return route.fulfill({ status: 204 })
    }
    if (path === '/v1/me') return json(account())
    if (path === '/v1/devices')
      return json([
        { id: 'd1', name: 'Shiro in the browser', lastSeen: '2026-10-28T00:00:00Z', current: true },
      ])
    if (path === '/v1/projects')
      return json([
        {
          id: 'c1',
          title: 'Harbour Lights',
          type: 'novel',
          language: 'en',
          words: 12000,
          size: 1000,
          updatedAt: '2030-01-01T00:00:00Z',
        },
      ])
    if (path === '/v1/auth/sign-out') return route.fulfill({ status: 204 })
    if (path === '/v1/me/password') {
      const { current } = r.postDataJSON() as { current?: string }
      if (hasPassword && current !== 'heron over the still pond')
        return route.fulfill({ status: 401, json: { code: 'current', message: 'No' } })
      hasPassword = true
      return json(account())
    }
    // Email to Inbox: none until asked, a new one each time it is asked again.
    if (path === '/v1/inbox/address') {
      if (r.method() === 'POST') mailAddress = `k7m2x9qd4wtp3hz${++mailMade}@in.meetshiro.com`
      if (r.method() === 'DELETE') {
        mailAddress = null
        return route.fulfill({ status: 204 })
      }
      return json({ address: mailAddress })
    }
    if (path === '/v1/me/delete') return json({ deleteAt: '2026-12-07T10:00:00Z' })
    if (path === '/v1/me/delete/shared')
      return json([
        {
          id: 'c1',
          title: 'Harbour Lights',
          members: [{ id: 'u2', name: 'Marc', email: 'marc@example.com', role: 'coauthor' }],
        },
      ])
    return route.fulfill({ status: 404, json: { code: 'missing', message: path } })
  })
  return seen
}

test('a guest never reaches Shiro’s servers', async ({ page }) => {
  const seen = await cloud(page)
  await page.goto('/')
  // The router ignores hash changes until its first navigation is done, so let Home render first.
  await expect(page.getByTestId('new')).toBeVisible()
  // The avatar's menu has the help and a way to write to us, and nothing to sign out of.
  await page.getByTestId('account-button').click()
  const menu = page.getByTestId('account-menu')
  await expect(menu.getByTestId('account-help')).toHaveText('Help')
  await expect(menu.getByTestId('account-contact')).toHaveText('Contact us')
  await expect(menu.getByTestId('account-sign-out')).toHaveCount(0)
  // All settings closes the group of settings; What's new sits with the help.
  const settingsGroup = menu.getByTestId('account-all').locator('..')
  await expect(settingsGroup.getByTestId('account-link-shortcuts')).toBeVisible()
  const helpGroup = menu.getByTestId('account-help').locator('..')
  await expect(helpGroup.getByTestId('account-whats-new')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.goto('/#/settings/profile')
  await expect(page.getByTestId('sign-in-email')).toBeVisible()
  await expect(page.getByTestId('join')).toContainText('100 MB free, no card')
  // The reviewers' password sign-in stays behind a small link until asked for.
  await expect(page.getByLabel('Password', { exact: true })).toHaveCount(0)
  // The heading follows the sign-in page's switch.
  await expect(page.getByTestId('join-heading')).toHaveText('Create Your Account')
  await page.getByTestId('sign-in-mode').click()
  await expect(page.getByTestId('join-heading')).toHaveText('Welcome Back')
  await page.getByTestId('sign-in-mode').click()
  // A new account can have a password: the button creates it, the meter weighs it, the terms say so.
  await page.getByTestId('use-password').click()
  await expect(page.getByTestId('join-heading')).toHaveText('Create Your Account')
  await expect(page.getByTestId('sign-in-link')).toHaveText('Create account')
  await expect(page.getByText('By creating an account, you agree to the')).toBeVisible()
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  const pw = page.getByTestId('sign-in-password')
  await expect(pw).toHaveAttribute('autocomplete', 'new-password')
  await expect(pw).toHaveAttribute('placeholder', 'Choose a password')
  await pw.fill('password123')
  const meter = page.getByTestId('password-meter')
  await expect(meter).toHaveAttribute('data-ok', 'false')
  await expect(meter).toContainText('Too weak')
  // Refused here, so nothing reaches Shiro's servers.
  await page.getByTestId('sign-in-link').click()
  await expect(pw).toBeFocused()
  await pw.fill('heron over the still pond')
  await expect(meter).toHaveAttribute('data-ok', 'true')
  await expect(meter).toContainText('Strong')
  // Signing in, the password is the one there is, and a forgotten one is chosen again.
  await page.getByTestId('sign-in-mode').click()
  await expect(page.getByTestId('join-heading')).toHaveText('Welcome Back')
  await expect(page.getByTestId('sign-in-link')).toHaveText('Sign in with password')
  await expect(pw).toHaveValue('')
  await expect(pw).toHaveAttribute('autocomplete', 'current-password')
  await expect(pw).toHaveAttribute('placeholder', 'Your password')
  await expect(page.getByTestId('password-meter')).toHaveCount(0)
  await expect(page.getByText('By signing in, you agree to the')).toBeVisible()
  await page.getByTestId('forgot-password').click()
  await expect(page.getByTestId('sign-in-link')).toHaveText('Send me a link')
  await expect(page.getByLabel('New password')).toBeVisible()
  await expect(pw).toHaveAttribute('placeholder', 'Choose a new password')
  await page.goto('/#/p/sample/publish?section=storage')
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  expect(seen).toEqual([])
})

test('the email has the focus, and letters typed elsewhere land in it', async ({ page }) => {
  await cloud(page)
  await page.goto('/')
  await expect(page.getByTestId('new')).toBeVisible()
  await page.goto('/#/settings/profile')
  const email = page.getByTestId('sign-in-email')
  await expect(email).toBeFocused()
  // Switching between Create account and Sign in, either way, gives the email the focus again.
  await page.getByTestId('sign-in-mode').click()
  await expect(email).toBeFocused()
  await page.getByTestId('sign-in-mode').click()
  await expect(email).toBeFocused()
  // Clicked away, the letters still find the email.
  await page.getByTestId('join-heading').click()
  await expect(email).not.toBeFocused()
  await page.keyboard.type('ines@')
  await expect(email).toBeFocused()
  await expect(email).toHaveValue('ines@')
  // Shortcuts, Space and Enter keep their own meaning.
  await page.getByTestId('join-heading').click()
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Meta+a')
  await page.keyboard.press('Enter')
  await expect(email).toHaveValue('ines@')
  await page.keyboard.type('example.com')
  await expect(email).toHaveValue('ines@example.com')
})

test('signing in with a magic link: newsletter unticked, cloud projects appear, sign out', async ({
  page,
}) => {
  const seen = await cloud(page)
  await page.goto('/#/settings/profile')
  await expect(page.getByTestId('newsletter')).not.toBeChecked()
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  // The heading says what to do next. The wait leads with the link: it says it is waiting for
  // the click and shows the pairing code the link's page shows; the code is folded away.
  await expect(page.getByTestId('join-heading')).toHaveText('Check Your Email')
  await expect(page.getByTestId('join')).toContainText(
    'We sent a sign-in link to ines@example.com. Click it, and Shiro signs you in here.',
  )
  await expect(page.getByTestId('sign-in-live')).toHaveText('Waiting for you to click the link')
  await expect(page.getByTestId('sign-in-code-input')).toHaveCount(0)
  await expect(page.getByTestId('sign-in-waiting')).toContainText(
    'The page that opens will show 123 456. Approve only if it matches.',
  )
  await expect(page.getByTestId('sign-in-resend')).toBeDisabled()
  await expect(page.getByTestId('sign-in-code')).toHaveText('123 456')
  await expect(page.getByTestId('sign-in-mode')).toHaveCount(0)
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', { timeout: 10000 })
  expect(seen[0]).toMatchObject({
    path: '/v1/auth/sign-in',
    body: { method: 'email', email: 'ines@example.com', newsletter: false },
  })
  await expect(page.getByText('Shiro in the browser')).toBeVisible()
  // You closes onto Home, where the avatar now carries the account's initials.
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: /^Account/ })).toContainText('IM')

  await page.goto('/#/settings/plan')
  await expect(page.getByTestId('plan-name')).toHaveText('Free account')
  // The plan shows its storage at a glance; the detail is on Usage, beside Plan and billing.
  await expect(page.getByTestId('plan-glance-storage')).toContainText('120 MB of 1 GB')
  await page.getByTestId('plan-to-usage').click()
  await expect(page).toHaveURL(/#\/settings\/usage/)
  const storage = page.getByTestId('usage-card')
  await expect(storage).toContainText('120 MB')
  await expect(storage).toContainText('of 1 GB')

  await page.goto('/')
  await expect(page.getByText('Harbour Lights').first()).toBeVisible()

  // Signing out from the avatar's menu.
  await page.getByTestId('account-button').click()
  await page.getByTestId('account-sign-out').click()
  await expect(page.getByTestId('account-menu')).toHaveCount(0)
  await page.goto('/#/settings/profile')
  await expect(page.getByTestId('sign-in-email')).toBeVisible()
  expect(seen.some((s) => s.path === '/v1/auth/sign-out')).toBe(true)
})

test('email to Inbox: Profile gives a private address, a new one on request, and turns it off', async ({
  page,
}) => {
  const seen = await cloud(page)
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', { timeout: 10000 })

  const panel = page.getByTestId('inbox-mail')
  await expect(panel).toContainText('Email to Inbox')
  await expect(page.getByTestId('inbox-mail-address')).toHaveCount(0)
  await page.getByTestId('inbox-mail-get').click()
  const address = page.getByTestId('inbox-mail-address')
  await expect(address).toHaveText('k7m2x9qd4wtp3hz1@in.meetshiro.com')
  await expect(panel).toContainText('The subject becomes the title')
  await expect(page.getByTestId('inbox-mail-get')).toHaveCount(0)

  // A new address asks first: the one before stops working at once.
  await page.getByTestId('inbox-mail-rotate').click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText('The address you have now stops working at once.')
  await dialog.getByRole('button', { name: 'New address' }).click()
  await expect(address).toHaveText('k7m2x9qd4wtp3hz2@in.meetshiro.com')
  await expect(dialog).toHaveCount(0)

  await page.getByTestId('inbox-mail-off').click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Turn off' }).click()
  await expect(address).toHaveCount(0)
  await expect(page.getByTestId('inbox-mail-get')).toBeVisible()
  expect(
    seen.filter((c) => c.path === '/v1/inbox/address' && c.method !== 'GET').map((c) => c.method),
  ).toEqual(['POST', 'POST', 'DELETE'])
})

test('creating an account with a password signs in at once, and a card confirms the email', async ({
  page,
}) => {
  const seen = await cloud(page)
  await page.goto('/')
  await expect(page.getByTestId('new')).toBeVisible()
  await page.goto('/#/settings/profile')
  await page.getByTestId('use-password').click()
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-password').fill('heron over the still pond')
  await page.getByTestId('sign-in-link').click()
  // In at once: no email to wait for, no sign-in started.
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com')
  expect(seen.find((x) => x.path === '/v1/auth/sign-up')?.body).toMatchObject({
    email: 'ines@example.com',
    password: 'heron over the still pond',
    locale: 'en',
  })
  expect(seen.some((x) => x.path === '/v1/auth/sign-in')).toBe(false)
  // Profile says the address is not confirmed, and what waits for it.
  await expect(page.getByTestId('account-unconfirmed')).toHaveText(
    'Not confirmed yet. Sharing, hosted AI and two-step sign-in wait for it.',
  )
  await expect(page.getByTestId('two-step-turn-on')).toBeDisabled()
  // The code is asked in a dialog, opened from beside the address: the page stays a list.
  await page.getByTestId('account-confirm-email').click()
  const dialog = page.getByTestId('confirm-email-dialog')
  await expect(dialog).toContainText('Confirm your email')
  await expect(dialog).toContainText(
    'We sent a link to ines@example.com. Click it to confirm your address.',
  )
  // The link first, followed quietly: the code is folded under one line until asked for.
  await expect(dialog.getByTestId('confirm-email-code-open')).toBeVisible()
  await expect(dialog.getByTestId('sign-in-code-input')).toHaveCount(0)
  await dialog.getByTestId('confirm-email-code-open').click()
  await expect(dialog.getByTestId('sign-in-code-input')).toBeFocused()
  await dialog.getByTestId('sign-in-code-input').fill('000000')
  await expect(dialog.getByTestId('confirm-email-error')).toHaveText(
    'That is not the code. Check the email and try again.',
  )
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByTestId('account-password')).toHaveText('Change password')

  // Back in the app, the card waits in the corner: it takes no focus and stops nothing.
  await page.goto('/#/')
  const card = page.getByTestId('confirm-email-card')
  await expect(card).toContainText('Confirm your email')
  await expect(card).toContainText(
    'We sent a link to ines@example.com. Click it to confirm your address.',
  )
  await expect(card.getByTestId('confirm-email-code-open')).toBeVisible()
  await expect(card.getByTestId('sign-in-code-input')).toHaveCount(0)
  await expect(page.getByTestId('new')).toBeEnabled()
  // Home has no page to sit in: the card keeps beside the rail, clear of its search and account.
  await expect
    .poll(async () => {
      const box = (await card.boundingBox())!
      const search = (await page.getByTestId('project-search').boundingBox())!
      return box.x >= search.x + search.width
    })
    .toBe(true)
  // The code, asked for: a wrong one is said under the boxes, and typed over.
  await card.getByTestId('confirm-email-code-open').click()
  await card.getByTestId('sign-in-code-input').fill('000000')
  await expect(card.getByTestId('confirm-email-error')).toHaveText(
    'That is not the code. Check the email and try again.',
  )
  await expect(card.getByTestId('sign-in-code-input')).toHaveValue('')
  // A new email, then not again for a moment.
  await card.getByTestId('confirm-email-resend').click()
  await expect(card).toContainText('Sent. Check your inbox.')
  await expect(card.getByTestId('confirm-email-resend')).toBeDisabled()
  expect(seen.filter((x) => x.path === '/v1/me/email/code')).toHaveLength(1)
  // Later puts the card off for a day: not back when Shiro opens again, back once the day is over.
  await card.getByTestId('confirm-email-later').click()
  await expect(card).toHaveCount(0)
  await page.reload()
  await expect(page.getByTestId('new')).toBeVisible()
  await expect(card).toHaveCount(0)
  await page.evaluate(() => localStorage.setItem('shiro.confirmEmailLater', String(Date.now() - 1)))
  await page.reload()
  await expect(card).toBeVisible()
  // The right code confirms the address: the card goes, and Profile no longer asks.
  await card.getByTestId('confirm-email-code-open').click()
  await card.getByTestId('sign-in-code-input').fill('246 810')
  await expect(card).toHaveCount(0)
  await expect(page.getByText('Your email is confirmed.')).toBeVisible()
  await page.goto('/#/settings/profile')
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com')
  await expect(page.getByTestId('account-unconfirmed')).toHaveCount(0)
  await expect(page.getByTestId('two-step-turn-on')).toBeEnabled()
})

test('the email is confirmed from Profile, in a dialog', async ({ page }) => {
  const seen = await cloud(page)
  await page.goto('/')
  await expect(page.getByTestId('new')).toBeVisible()
  await page.goto('/#/settings/profile')
  await page.getByTestId('use-password').click()
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-password').fill('heron over the still pond')
  await page.getByTestId('sign-in-link').click()
  await page.getByTestId('account-confirm-email').click()
  const dialog = page.getByTestId('confirm-email-dialog')
  // A letter mistyped at sign-up is put right here: an address that has an account is not
  // taken, any other gets the code.
  await dialog.getByTestId('confirm-email-change').click()
  await dialog.getByTestId('confirm-email-address').fill('marc@example.com')
  await dialog.getByTestId('confirm-email-change-go').click()
  await expect(dialog.getByTestId('confirm-email-error')).toHaveText(
    'That address already has an account.',
  )
  await dialog.getByTestId('confirm-email-address').fill('ines.marlowe@example.com')
  await dialog.getByTestId('confirm-email-change-go').click()
  await expect(dialog).toContainText('We sent a link to ines.marlowe@example.com.')
  await expect(dialog.getByTestId('confirm-email-change-form')).toHaveCount(0)
  expect(seen.filter((x) => x.path === '/v1/me/email').map((x) => x.body)).toEqual([
    { email: 'marc@example.com' },
    { email: 'ines.marlowe@example.com' },
  ])
  // A new email from here too, then the code: the dialog closes by itself.
  await dialog.getByTestId('confirm-email-resend').click()
  await expect(dialog).toContainText('Sent. Check your inbox.')
  await dialog.getByTestId('confirm-email-code-open').click()
  await dialog.getByTestId('sign-in-code-input').fill('246 810')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Your email is confirmed.')).toBeVisible()
  // Nothing is left to confirm: the line, its button and the card are gone.
  await expect(page.getByTestId('account-unconfirmed')).toHaveCount(0)
  await expect(page.getByTestId('account-confirm-email')).toHaveCount(0)
  await expect(page.getByTestId('two-step-turn-on')).toBeEnabled()
  await page.goto('/#/')
  await expect(page.getByTestId('new')).toBeVisible()
  await expect(page.getByTestId('confirm-email-card')).toHaveCount(0)
})

test('an address someone else proved meanwhile: the account keeps its books and asks for one', async ({
  page,
}) => {
  await cloud(page, { taken: true })
  await page.goto('/')
  await expect(page.getByTestId('new')).toBeVisible()
  await page.goto('/#/settings/profile')
  await page.getByTestId('use-password').click()
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-password').fill('heron over the still pond')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com')
  await page.goto('/#/')
  // The card says what happened, and leads to the dialog rather than waiting for a link.
  const card = page.getByTestId('confirm-email-card')
  await expect(card).toContainText('ines@example.com was confirmed on another account.')
  await expect(card.getByTestId('confirm-email-code-open')).toHaveCount(0)
  await card.getByTestId('confirm-email-fix').click()
  const dialog = page.getByTestId('confirm-email-dialog')
  await expect(dialog.getByTestId('confirm-email-taken')).toContainText(
    'If that was you, have the email sent there again and confirm',
  )
  // Another address can be named at once; or the same one, if it was the writer all along.
  await expect(dialog.getByTestId('confirm-email-address')).toBeVisible()
  await dialog.getByTestId('confirm-email-same').click()
  await expect(dialog).toContainText('We sent a link to ines@example.com.')
  await dialog.getByTestId('confirm-email-code-open').click()
  await dialog.getByTestId('sign-in-code-input').fill('246 810')
  await expect(dialog).toHaveCount(0)
  await expect(card).toHaveCount(0)
  await expect(page.getByText('Your email is confirmed.')).toBeVisible()
})

test('the email’s link, clicked somewhere else, takes the card away by itself', async ({
  page,
}) => {
  await cloud(page)
  await page.goto('/')
  await expect(page.getByTestId('new')).toBeVisible()
  await page.goto('/#/settings/profile')
  await page.getByTestId('use-password').click()
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-password').fill('heron over the still pond')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com')
  await page.goto('/#/')
  const card = page.getByTestId('confirm-email-card')
  await expect(card.getByTestId('confirm-email-code-open')).toBeVisible()
  // Confirmed on the link's page, in another browser: the app asks now and then, and sees it.
  await page.evaluate(() => fetch('https://api.meetshiro.com/test/confirm-link'))
  await expect(card).toHaveCount(0, { timeout: 15_000 })
  await page.goto('/#/settings/profile')
  await expect(page.getByTestId('account-unconfirmed')).toHaveCount(0)
})

test('two weeks without confirming: the app asks first thing, and still lets the books out', async ({
  page,
}) => {
  await cloud(page, { must: true })
  await page.goto('/')
  await expect(page.getByTestId('new')).toBeVisible()
  await page.goto('/#/settings/profile')
  await page.getByTestId('use-password').click()
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-password').fill('heron over the still pond')
  await page.getByTestId('sign-in-link').click()
  // The dialog opens by itself, says why, and is not put away by a key.
  const dialog = page.getByTestId('confirm-email-dialog')
  await expect(dialog.getByTestId('confirm-email-must')).toHaveText(
    'It has been two weeks. Confirm your email to go on with this account.',
  )
  await page.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Close' })).toHaveCount(0)
  // One way past it, named for what it is for; the card then has nothing to put off.
  await dialog.getByTestId('confirm-email-export-first').click()
  await expect(dialog).toHaveCount(0)
  await page.goto('/#/')
  const card = page.getByTestId('confirm-email-card')
  await expect(card).toBeVisible()
  await expect(card.getByTestId('confirm-email-later')).toHaveCount(0)
  // The next time Shiro opens, it asks again; the code ends it.
  await page.reload()
  await expect(dialog).toBeVisible()
  await dialog.getByTestId('confirm-email-code-open').click()
  await dialog.getByTestId('sign-in-code-input').fill('246 810')
  await expect(dialog).toHaveCount(0)
  await expect(card).toHaveCount(0)
})

test('an address that has an account is not given a second one', async ({ page }) => {
  const seen = await cloud(page, { exists: true })
  await page.goto('/')
  await expect(page.getByTestId('new')).toBeVisible()
  await page.goto('/#/settings/profile')
  await page.getByTestId('use-password').click()
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-password').fill('heron over the still pond')
  await page.getByTestId('sign-in-link').click()
  await expect(
    page.getByText('This address already has an account. Sign in instead.'),
  ).toBeVisible()
  await expect(page.getByTestId('sign-in-email')).toBeVisible()
  await expect(page.getByTestId('confirm-email-card')).toHaveCount(0)

  // A forgotten password is chosen again through the email, and the wait says what it confirms.
  await page.getByTestId('sign-in-mode').click()
  await page.getByTestId('forgot-password').click()
  await page.getByTestId('sign-in-password').fill('kingfisher by the reeds')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('join-heading')).toHaveText('Check Your Email')
  await expect(
    page.getByText(
      'We sent a link to ines@example.com. Click it: your new password is set, and Shiro signs you in here.',
    ),
  ).toBeVisible()
  expect(seen.find((x) => x.path === '/v1/auth/sign-in')?.body).toMatchObject({
    method: 'email',
    email: 'ines@example.com',
    password: 'kingfisher by the reeds',
  })
})

test('adding a password in Profile, then changing it', async ({ page }) => {
  const seen = await cloud(page, { typed: true })
  await page.goto('/')
  await expect(page.getByTestId('new')).toBeVisible()
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('join-heading')).toHaveText('Check Your Email')
  await page.getByTestId('sign-in-code-open').click()
  await page.getByTestId('sign-in-code-input').fill('654 321')
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', { timeout: 10000 })
  // An account made by proving its address has nothing left to confirm.
  await expect(page.getByTestId('account-unconfirmed')).toHaveCount(0)
  await expect(page.getByTestId('confirm-email-card')).toHaveCount(0)

  // Signed in without one, Profile offers to add one.
  await page.getByTestId('account-password').click()
  await expect(page.getByTestId('password-current')).toHaveCount(0)
  await expect(page.getByTestId('password-new')).toHaveAttribute('placeholder', 'Choose a password')
  await page.getByTestId('password-new').fill('heron over the still pond')
  await page.getByRole('button', { name: 'Save password' }).click()
  await expect(page.getByText('Password saved.')).toBeVisible()
  await expect(page.getByTestId('account-password')).toHaveText('Change password')
  // Changing it asks for the current one.
  await page.getByTestId('account-password').click()
  await expect(page.getByTestId('password-current')).toHaveAttribute('placeholder', 'Your password')
  await expect(page.getByTestId('password-new')).toHaveAttribute(
    'placeholder',
    'Choose a new password',
  )
  await page.getByTestId('password-current').fill('not the right one')
  await page.getByTestId('password-new').fill('kingfisher by the reeds')
  await page.getByRole('button', { name: 'Save password' }).click()
  await expect(page.getByText('That is not your current password.')).toBeVisible()
  await page.getByTestId('password-current').fill('heron over the still pond')
  await page.getByRole('button', { name: 'Save password' }).click()
  await expect(page.getByText('Password saved.')).toBeVisible()
  expect(seen.filter((x) => x.path === '/v1/me/password').map((x) => x.body)).toEqual([
    { password: 'heron over the still pond' },
    { password: 'kingfisher by the reeds', current: 'not the right one' },
    { password: 'kingfisher by the reeds', current: 'heron over the still pond' },
  ])
})

test('signing in with the code from the email, typed in the app', async ({ page }) => {
  const seen = await cloud(page, { typed: true })
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  // The code is folded under the wait; opening it hides the link's button and live line.
  await page.getByTestId('sign-in-code-open').click()
  await expect(page.getByTestId('sign-in-live')).toHaveCount(0)
  const code = page.getByTestId('sign-in-code-input')
  await expect(code).toBeFocused()
  // A wrong code sends itself on the sixth digit, is said, and typed over.
  await code.fill('000000')
  await expect(page.getByRole('alert')).toHaveText(
    'That is not the code. Check the email and try again.',
  )
  await expect(code).toHaveValue('')
  await expect(page.getByTestId('sign-in-waiting')).toBeVisible()
  // The right one signs in here, pasted as the email shows it.
  await code.fill('654 321')
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', { timeout: 10000 })
  expect(seen.filter((s) => s.path === '/v1/auth/sign-in/code').map((s) => s.body)).toEqual([
    { request: 'r1', code: '000000' },
    { request: 'r1', code: '654321' },
  ])
})

test('two-step sign-in: turned on in Profile with a code from the app, recovery codes shown once', async ({
  page,
}) => {
  const seen = await cloud(page)
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toBeVisible({ timeout: 10000 })

  // Off: a switch. Turning it on is three steps in a dialog: the key for the app, as a picture
  // and (behind "Can't scan?") as text, then the code from the app, then the recovery codes.
  await page.getByTestId('two-step-turn-on').click()
  await expect(page.getByTestId('two-step-steps')).toHaveText('Step 1 of 3')
  await expect(page.locator('.two-step-dialog img')).toHaveAttribute('src', /^data:image\/svg\+xml/)
  await page.getByTestId('two-step-show-key').click()
  await expect(page.getByTestId('two-step-secret')).toHaveText(
    'GEZD GNBV GY3T QOJQ GEZD GNBV GY3T QOJQ',
  )
  await page.getByTestId('two-step-next').click()
  const code = page.getByTestId('two-step-code')
  await expect(code).toBeFocused()
  // A wrong code locks nothing, and is typed over; the sixth digit sends it, with no button.
  await code.fill('000000')
  await expect(page.getByTestId('two-step-error')).toHaveText(
    'That is not the code. Check the app and try again.',
  )
  await expect(page.getByTestId('two-step-turn-off')).toHaveCount(0)
  await code.fill('111 222')
  // The recovery codes, once, on a slip: Done waits until they are saved somewhere.
  await expect(page.getByTestId('two-step-codes').locator('li')).toHaveCount(10)
  await expect(page.getByTestId('two-step-codes')).toContainText('abcde-fgh00')
  await expect(page.getByTestId('two-step-saved')).toBeDisabled()
  await page.getByTestId('two-step-saved-box').check()
  await page.getByTestId('two-step-saved').click()
  await expect(page.getByTestId('two-step-codes')).toHaveCount(0)
  await expect(page.getByTestId('two-step-on')).toContainText('On since')
  await expect(page.getByTestId('two-step-left')).toHaveText('10 recovery codes left')

  // Turning it off takes a code too.
  await page.getByTestId('two-step-turn-off').click()
  await page.getByTestId('two-step-code').fill('111222')
  await page.getByTestId('two-step-confirm').click()
  await expect(page.getByTestId('two-step-turn-on')).toBeVisible()
  expect(seen.filter((s) => s.path.startsWith('/v1/two-step/')).map((s) => s.path)).toEqual([
    '/v1/two-step/setup',
    '/v1/two-step/on',
    '/v1/two-step/on',
    '/v1/two-step/off',
  ])
})

test('two-step sign-in: the second step is asked after the email’s code', async ({ page }) => {
  await cloud(page, { typed: true, twoStep: true })
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  // The code from the email sends itself when it is full.
  await page.getByTestId('sign-in-code-open').click()
  await page.getByTestId('sign-in-code-input').fill('654321')
  // The address is proven: the wait turns to the second step, with no pairing code beside it.
  await expect(page.getByTestId('join-heading')).toHaveText('Two-Step Sign-In')
  const step = page.getByTestId('sign-in-second-input')
  await expect(step).toBeFocused()
  await expect(page.getByTestId('sign-in-code')).toHaveCount(0)
  // Six boxes, like the email's code: the sixth digit sends it, with no button to press.
  await expect(page.getByTestId('sign-in-second-go')).toHaveCount(0)
  await step.fill('000000')
  await expect(page.getByRole('alert')).toHaveText(
    'That is not the code. Check the app and try again.',
  )
  // A code pasted with its space still fills the six boxes.
  await step.fill('111 222')
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', { timeout: 10000 })
  await expect(page.getByTestId('two-step-on')).toBeVisible()
})

test('two-step sign-in: a recovery code is asked behind its own link, not in the app’s field', async ({
  page,
}) => {
  await cloud(page, { typed: true, twoStep: true })
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await page.getByTestId('sign-in-code-open').click()
  await page.getByTestId('sign-in-code-input').fill('654321')
  // The app's code first: digits, and what the device offers.
  const step = page.getByTestId('sign-in-second-input')
  await expect(step).toBeFocused()
  await expect(step).toHaveAttribute('inputmode', 'numeric')
  await expect(step).toHaveAttribute('autocomplete', 'one-time-code')
  await page.getByTestId('sign-in-second-recovery').click()
  // A recovery code: letters too, nothing offered, its own words when it is wrong.
  await expect(step).toBeFocused()
  await expect(step).not.toHaveAttribute('inputmode', 'numeric')
  await expect(step).toHaveAttribute('autocomplete', 'off')
  await step.fill('zzzzz-zzzzz')
  await step.press('Enter')
  await expect(page.getByRole('alert')).toHaveText(
    'That recovery code does not work. Check it, or try one you have not used.',
  )
  // Back to the app and over again: the way is open both ways.
  await page.getByTestId('sign-in-second-app').click()
  await expect(step).toHaveAttribute('inputmode', 'numeric')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.getByTestId('sign-in-second-recovery').click()
  await step.fill('abcde-fgh33')
  await step.press('Enter')
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', { timeout: 10000 })
})

test('deleting the account: shared projects handed over, typed email, signed out, the date', async ({
  page,
}) => {
  const seen = await cloud(page)
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toBeVisible({ timeout: 10000 })

  await page.getByTestId('delete-account').click()
  const go = page.getByTestId('confirm')
  await expect(go).toBeDisabled()
  await page.getByTestId('delete-email').fill('someone@example.com')
  await expect(go).toBeDisabled()
  await page.getByTestId('delete-email').fill('Ines@example.com')
  // A project shared with Marc: hand it over or erase it before the account can go.
  await expect(page.getByTestId('delete-shared')).toContainText('Harbour Lights')
  await expect(go).toBeDisabled()
  await page.getByTestId('delete-shared-c1').click()
  await page.getByRole('option', { name: 'Erase it' }).click()
  await expect(page.getByTestId('delete-shared')).toContainText('can download it')
  await page.getByTestId('delete-shared-c1').click()
  await page.getByRole('option', { name: 'Hand it to Marc' }).click()
  await go.click()

  await expect(page.getByTestId('deleting')).toContainText('December 7, 2026')
  await expect(page.getByTestId('sign-in-email')).toBeVisible()
  expect(seen.find((s) => s.path === '/v1/me/delete')).toMatchObject({
    method: 'POST',
    body: { confirm: 'Ines@example.com', shared: { c1: 'u2' } },
  })
})

test('Offline mode keeps the app from reaching Shiro’s servers', async ({ page }) => {
  const seen = await cloud(page)
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toBeVisible({ timeout: 10000 })
  await page.getByTestId('offline-mode').click()
  await expect(page.getByTestId('offline-mode')).toHaveAttribute('aria-checked', 'true')
  const before = seen.length
  await page.goto('/')
  await expect(page.getByText('Harbour Lights').first()).toBeVisible()
  expect(seen.length).toBe(before)
})

test('the wait opens a known inbox, and the code once back in the window', async ({ page }) => {
  await cloud(page, { typed: true })
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@gmail.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('sign-in-open-inbox')).toHaveText('Open Gmail')
  await expect(page.getByTestId('sign-in-code-input')).toHaveCount(0)
  // Leaving the window and coming back still signed out: the email was read elsewhere.
  await page.evaluate(() => {
    window.dispatchEvent(new Event('blur'))
    window.dispatchEvent(new Event('focus'))
  })
  await expect(page.getByTestId('sign-in-code-input')).toBeFocused()
  await expect(page.getByTestId('sign-in-open-inbox')).toHaveCount(0)
})
