import { createHash } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'

// Focus mode's scenes and sound: the ensō in the corner holds every setting, and a tab on the
// page's edge the ones a writer changes mid-session.

/** Opens one of the tab's menus: the pointer comes near the page, the tab shows. */
async function menu(page: Page, name: 'type' | 'sound' | 'backdrop' | 'sprint') {
  const r = (await page.getByTestId('focus-page').boundingBox())!
  await page.mouse.move(r.x + r.width / 2, r.y + 80)
  await page.getByTestId(`focus-tab-${name}`).click()
  await expect(page.getByTestId(`focus-pop-${name}`)).toBeVisible()
}

/** Opens one part of the ensō's ring: the nook (a column of its own), the sound, the page or the
 *  writing. */
async function enso(page: Page, part: 'nook' | 'sound' | 'page' | 'writing') {
  const button = page.getByTestId('focus-enso')
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click()
  await page.getByTestId(`focus-enso-${part}`).click()
  await expect(page.getByTestId('focus-enso-panel')).toHaveAttribute('data-name', part)
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
}

/**
 * Signs in on a Shiro Cloud plan (Core, the smallest): Far waters, Hacker, Synthwave, Monet and
 * After hours come with every plan, and narrow to one backdrop without one (docs/extras.md).
 */
async function onPlan(page: Page, plan = 'cloud-core') {
  const account = {
    id: 'u1',
    email: 'ines@example.com',
    name: 'Ines Marlowe',
    newsletter: 'off',
    locale: 'en',
    plan,
    storage: { used: 120e6, limit: 20e9 },
    createdAt: '2026-10-28T00:00:00Z',
  }
  let polls = 0
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = new URL(r.url()).pathname
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    if (path === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2026-10-28T01:00:00Z' })
    if (path === '/v1/auth/sign-in/poll')
      return json(++polls < 2 ? { state: 'waiting' } : { state: 'done', token: 'tok', account })
    if (path === '/v1/me') return json(account)
    if (path === '/v1/devices' || path === '/v1/projects' || path === '/v1/invites') return json([])
    return json({ code: 'missing', message: path }, 404)
  })
  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill(account.email)
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText(account.email, { timeout: 10000 })
}

async function enterFocus(page: Page) {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByRole('button', { name: 'Focus mode' }).click()
  await expect(page.getByRole('navigation', { name: 'Lens' })).toHaveCount(0)
}

test('focus opens on The Heron, and the ensō changes the scene', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await enterFocus(page)
  const ambience = page.getByTestId('focus-ambience')
  await expect(ambience.locator('canvas')).toBeVisible()

  await menu(page, 'backdrop')
  const panel = page.getByTestId('focus-panel')
  await expect(panel).toBeVisible()
  await expect(panel.getByRole('radiogroup', { name: 'Backdrops' }).getByRole('radio')).toHaveCount(
    7,
  )
  await panel.getByTestId('focus-scene-moon').click()
  await expect(panel.getByTestId('focus-scene-moon')).toHaveAttribute('aria-checked', 'true')
  // The moon is a night scene: the text over it turns light.
  await expect(page.locator('.shell')).toHaveClass(/ambient-light/)

  // Esc closes the panel first, and only then leaves focus.
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(page.getByRole('navigation', { name: 'Lens' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('navigation', { name: 'Lens' })).toBeVisible()
  expect(errors).toEqual([])
})

test('the browser leaving full screen on its Esc leaves focus; a file picker does not', async ({
  page,
}) => {
  await enterFocus(page)
  const full = () => page.evaluate(() => !!document.fullscreenElement)
  await expect.poll(full).toBe(true)

  // A picker opening over the page takes it out of full screen: focus stays, in the window.
  await menu(page, 'backdrop')
  await page.getByTestId('focus-change').click()
  await page.getByTestId('focus-chooser').getByTestId('focus-nook-my-space').click()
  await menu(page, 'backdrop')
  const chooser = page.waitForEvent('filechooser')
  await page.getByTestId('focus-add-background').click()
  await page.evaluate(() => document.exitFullscreen())
  await expect.poll(full).toBe(false)
  await (await chooser).setFiles([])
  await expect(page.getByRole('navigation', { name: 'Lens' })).toHaveCount(0)
  // Then Esc closes the menu, and the next one leaves focus.
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('focus-panel')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('navigation', { name: 'Lens' })).toBeVisible()

  // The browser's own Esc, which the page never hears, leaves full screen: focus goes with it.
  await page.getByRole('button', { name: 'Focus mode' }).click()
  await expect.poll(full).toBe(true)
  await page.evaluate(() => document.exitFullscreen())
  await expect(page.getByRole('navigation', { name: 'Lens' })).toBeVisible()
})

test('the glass behind the text follows its fader, and the choice is kept', async ({ page }) => {
  await enterFocus(page)
  const glass = page.getByTestId('focus-page')
  const alpha = () =>
    glass.evaluate((el) => {
      // A colour as the browser resolves it: rgba(), or color(srgb …) from color-mix.
      const c = getComputedStyle(el).backgroundColor
      const a = /[,/]\s*([\d.]+)\s*\)$/.exec(c)
      return a ? Number(a[1]) : 1
    })
  await expect(glass).toHaveAttribute('data-tint', 'glass')
  await enso(page, 'page')
  await expect.poll(alpha).toBeCloseTo(0.66, 1)
  await page.getByTestId('focus-veil').fill('0')
  await expect.poll(alpha).toBe(0)
  await page.getByTestId('focus-veil').fill('90')
  await expect.poll(alpha).toBeCloseTo(0.9, 1)

  // Left in focus, Shiro opens in focus again, with the glass as it was.
  await page.reload()
  await expect(page.getByTestId('focus-ambience')).toBeVisible()
  await expect.poll(alpha).toBeCloseTo(0.9, 1)
})

test('a plain page is focus as it was, and the choice is kept', async ({ page }) => {
  await enterFocus(page)
  await menu(page, 'sound')
  await page.getByTestId('focus-hush').click()
  await expect(page.getByTestId('focus-hush')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await menu(page, 'backdrop')
  await page.getByTestId('focus-change').click()
  await page.getByTestId('focus-nook-plain').click()
  await expect(page.getByTestId('focus-chooser')).toHaveCount(0)
  await expect(page.getByTestId('focus-ambience')).toHaveCount(0)

  await page.reload()
  await expect(page.getByTestId('focus-tab')).toBeAttached()
  await expect(page.getByTestId('focus-ambience')).toHaveCount(0)
  await menu(page, 'backdrop')
  await page.getByTestId('focus-change').click()
  await page.getByTestId('focus-nook-still-water').click()
  await expect(page.getByTestId('focus-ambience')).toBeVisible()
  await menu(page, 'sound')
  await expect(page.getByTestId('focus-hush')).toHaveAttribute('aria-pressed', 'true')
})

test('typing in focus settles each letter like ink', async ({ page }) => {
  await enterFocus(page)
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await text
    .locator('p')
    .first()
    .click({ position: { x: 4, y: 4 } })
  await page.keyboard.press('End')
  await page.keyboard.type(' still')
  await expect(text.locator('.typed-ink').first()).toBeAttached()
})

test('while the writer types, only the controls go: the page and the text stay', async ({
  page,
}) => {
  await enterFocus(page)
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await text
    .locator('p')
    .first()
    .click({ position: { x: 4, y: 4 } })
  await page.keyboard.press('End')
  await page.keyboard.type(' still')
  await expect(page.locator('.shell.typing')).toBeAttached({ timeout: 5000 })
  const opacity = (sel: string) =>
    page
      .locator(sel)
      .first()
      .evaluate((el) => getComputedStyle(el).opacity)
  expect(await opacity('.shell')).toBe('1')
  await expect(text).toBeVisible()
  await expect.poll(() => opacity('[data-testid="focus-tab"]')).toBe('0')
  await expect.poll(() => opacity('[data-testid="focus-enso"]')).toBe('0')
})

test('the ensō spreads four leaves; each opens all of its part, and Esc folds them back', async ({
  page,
}) => {
  await enterFocus(page)
  await page.getByTestId('focus-enso').click()
  const ring = page.getByTestId('focus-enso-ring')
  await expect(ring.getByRole('menuitem')).toHaveText(['Writing', 'Sound', 'Page', 'Nook'])
  await enso(page, 'writing')
  const panel = page.getByTestId('focus-enso-panel')
  await expect(panel.getByTestId('focus-sprint')).toBeVisible()
  await expect(panel.getByTestId('focus-typewriter')).toBeVisible()
  await enso(page, 'sound')
  await expect(panel.getByTestId('focus-hush')).toBeVisible()
  await expect(panel.getByTestId('focus-keys')).toBeVisible()
  // Esc closes the part, then the ring, and only then leaves focus.
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(ring).toBeAttached()
  await page.keyboard.press('Escape')
  await expect(ring).toHaveCount(0)
  await page.waitForTimeout(300)
  await expect(page.getByTestId('focus-enso')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('navigation', { name: 'Lens' })).toBeVisible()
})

test('the Sound menu has a Keys level and a choice of keystroke sound, kept after leaving', async ({
  page,
}) => {
  await enterFocus(page)
  await menu(page, 'sound')
  const pop = page.getByTestId('focus-pop-sound')
  await expect(pop.getByTestId('focus-keys-level')).toBeVisible()
  const keys = pop.getByTestId('focus-keys')
  await expect(keys.getByRole('radio')).toHaveText([
    'Typewriter',
    'Mechanical',
    'Laptop',
    'Wood',
    'Brush',
    'Drops',
    'Tuned',
    'Felt',
    'None',
  ])
  await keys.getByRole('radio', { name: 'Typewriter' }).click()
  await expect(keys.getByRole('radio', { name: 'Typewriter' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await keys.getByRole('radio', { name: 'None' }).click()
  await expect(pop.getByTestId('focus-keys-level')).toBeDisabled()
  await keys.getByRole('radio', { name: 'Laptop', exact: true }).click()
  await expect(pop.getByTestId('focus-keys-level')).toBeEnabled()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await enterFocus(page)
  await menu(page, 'sound')
  await expect(
    page.getByTestId('focus-keys').getByRole('radio', { name: 'Laptop', exact: true }),
  ).toHaveAttribute('aria-checked', 'true')
})

test('a Heron backdrop plays its own track, and says so when it cannot be downloaded', async ({
  page,
}) => {
  // Shiro's mirror, standing in: one tiny valid file would fail the checksum, so the download
  // either fails (refused) or is served the real bytes the app checks.
  let refuse = true
  await page.route('https://focus.meetshiro.com/**', (r) =>
    refuse ? r.abort() : r.fulfill({ status: 404, body: '' }),
  )
  await enterFocus(page)
  await menu(page, 'backdrop')
  await page.getByTestId('focus-scene-reeds').click()
  await page.keyboard.press('Escape')
  await menu(page, 'sound')
  const note = page.getByTestId('focus-track')
  await expect(note).toHaveText('Green reeds could not be downloaded. Playing First light.')
  refuse = false
  await page.getByTestId('focus-retry').click()
  // A file that is not the one Shiro published is refused too.
  await expect(note).toHaveText('Green reeds could not be downloaded. Playing First light.')
  // The scene that plays the track in the app needs nothing downloaded.
  await page.keyboard.press('Escape')
  await menu(page, 'backdrop')
  await page.getByTestId('focus-scene-morning-mist').click()
  await page.keyboard.press('Escape')
  await menu(page, 'sound')
  await expect(note).toHaveText('First light')
})

test('a writing sprint starts from the tab on the page and fills round its button', async ({
  page,
}) => {
  await enterFocus(page)
  await menu(page, 'sprint')
  await expect(page.getByTestId('focus-today')).toContainText('Today')
  await page.getByTestId('focus-sprint-15').click()
  await expect(page.getByTestId('focus-sprint')).toContainText('14:5')
  await expect(page.getByTestId('focus-sprint-ring')).toBeAttached()
  // The heron stands on the page and wades along it while the sprint runs.
  await expect(page.getByTestId('focus-heron')).toBeVisible()
  await page.getByTestId('focus-sprint-end').click()
  await expect(page.getByTestId('focus-sprint-ring')).toHaveCount(0)
})

test('focus is the page and the ensō, for writing only, and says what was written', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByTestId('mode-menu').click()
  await page.getByTestId('posture-read').click()
  await expect(page.getByTestId('mode-menu')).toContainText('Read')
  await page.getByRole('button', { name: 'Focus mode' }).click()
  await expect(page.getByTestId('focus-esc-hint')).toBeVisible()
  // Focus always writes: no mode menu, and the selection keeps only its formatting.
  await expect(page.getByTestId('mode-menu')).toHaveCount(0)
  const text = page.getByRole('textbox', { name: /^Text of/ })
  await text
    .locator('p')
    .first()
    .dblclick({ position: { x: 8, y: 6 } })
  const bar = page.getByRole('toolbar', { name: 'Shiro' })
  await expect(bar.getByRole('button', { name: 'Bold' })).toBeVisible()
  await expect(bar.getByRole('button', { name: /Ask Shiro/ })).toHaveCount(0)
  await page.keyboard.press('End')
  await page.keyboard.type(' and the river kept going')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('focus-exit-line')).toHaveText(/^\d+ words/)
  // Leaving gives back the mode the writer was in.
  await expect(page.getByTestId('mode-menu')).toContainText('Read')
})

test('Leave and Saved sit top right, the book shows no count, and the font can change', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write')
  await page.getByRole('button', { name: 'Focus mode' }).click()
  const corner = page.getByTestId('focus-corner')
  const box = (await corner.boundingBox())!
  const view = page.viewportSize()!
  expect(box.y).toBeLessThan(40)
  expect(box.x + box.width).toBeGreaterThan(view.width - 40)
  const save = page.getByTestId('focus-save')
  await expect(save).toHaveAttribute('data-tone', 'good')
  // The header's check, with its tooltip.
  await expect(save.locator('.lucide-check')).toBeVisible()
  await save.hover()
  await expect(page.getByTestId('tooltip')).toContainText(
    'Shiro saves a second after you stop typing.',
  )
  await page.mouse.move(0, 0)
  await expect(page.getByTestId('book-title-page')).toBeVisible()
  await expect(page.locator('.scope-count')).toHaveCount(0)

  // Still Water has no font of its own: the editor's, until the writer picks one of the set.
  const font = () =>
    page
      .locator('.main')
      .first()
      .evaluate((el) => getComputedStyle(el).getPropertyValue('--manuscript-font').trim())
  await menu(page, 'type')
  await expect(page.getByTestId('focus-font-editor')).toHaveAttribute('aria-checked', 'true')
  await page.getByTestId('focus-font-lora').click()
  await expect.poll(font).toContain('Lora')
  await page.getByTestId('focus-font-editor').click()
  await expect.poll(font).not.toContain('Lora')
  await page.keyboard.press('Escape')

  await corner.getByTestId('focus-leave').click()
  await expect(page.getByRole('navigation', { name: 'Lens' })).toBeVisible()
})

test('the page moves and resizes, keeps its place in each nook, and goes back', async ({
  page,
}) => {
  await enterFocus(page)
  const glass = page.getByTestId('focus-page')
  const box = async () => (await glass.boundingBox())!
  const before = await box()
  const grip = page.getByTestId('focus-page-move')
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2)
  // Near the page, its four corners show; no squares on its sides.
  await expect(page.getByTestId('focus-page-bottom-right')).toHaveCSS('opacity', '1')
  await expect(page.getByTestId('focus-page-right')).toHaveCSS('border-top-width', '0px')
  const g = (await grip.boundingBox())!
  // The whole band above the text moves the page, not only the pill in its middle.
  expect(g.width).toBeGreaterThan(before.width / 2)
  await page.mouse.move(g.x + 40, g.y + g.height / 2)
  await page.mouse.down()
  await page.mouse.move(g.x + 40 + 100, g.y + g.height / 2, { steps: 4 })
  await page.mouse.move(g.x + 40 + 200, g.y + g.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect.poll(async () => Math.round((await box()).x - before.x)).toBeGreaterThan(150)
  const moved = await box()

  await page.getByTestId('focus-page-right').focus()
  await page.keyboard.press('Shift+ArrowLeft')
  await expect.poll(async () => Math.round((await box()).width)).toBeLessThan(moved.width - 32)

  await page.reload()
  await expect.poll(async () => Math.round((await box()).x - before.x)).toBeGreaterThan(150)

  await enso(page, 'page')
  await page.getByTestId('focus-tint-paper').click()
  await expect(glass).toHaveAttribute('data-tint', 'paper')
  await page.getByTestId('focus-page-reset').click()
  await expect(glass).toHaveAttribute('data-tint', 'glass')
  await expect.poll(async () => Math.round((await box()).x)).toBe(Math.round(before.x))
})

test('the chooser shows a nook behind while pointed at, filters, and picks', async ({ page }) => {
  await enterFocus(page)
  await menu(page, 'backdrop')
  await page.getByTestId('focus-change').click()
  const chooser = page.getByTestId('focus-chooser')
  await expect(chooser).toBeVisible()
  await expect(chooser.getByTestId('focus-nook-still-water')).toHaveClass(/on/)
  // Pointing at the plain page shows it behind; leaving it brings the nook back.
  await chooser.getByTestId('focus-nook-plain').hover()
  await expect(page.getByTestId('focus-ambience').locator('canvas')).toHaveCount(0)
  await chooser.getByTestId('focus-chooser-search').hover()
  await expect(page.getByTestId('focus-ambience').locator('canvas')).toBeVisible()

  await chooser.getByTestId('focus-mood-night').click()
  await expect(chooser.getByTestId('focus-nook-still-water')).toBeVisible()
  await expect(chooser.getByTestId('focus-nook-my-space')).toHaveCount(0)
  await chooser.getByTestId('focus-mood-all').click()
  await chooser.getByTestId('focus-chooser-search').fill('zzz')
  await expect(chooser).toContainText('No nook matches')
  await chooser.getByTestId('focus-chooser-search').fill('')
  await chooser.getByTestId('focus-nook-my-space').click()
  await expect(chooser).toHaveCount(0)

  // The nook left behind is one click away.
  await menu(page, 'backdrop')
  await expect(page.getByTestId('focus-nook-name')).toHaveText('My space')
  await page.getByTestId('focus-recent-still-water').click()
  await expect(page.getByTestId('focus-nook-name')).toHaveText('The Heron')
})

test('the ensō’s Nook is a column of every nook: it shows one behind, filters, and stays open', async ({
  page,
}) => {
  await enterFocus(page)
  await enso(page, 'nook')
  const column = page.getByTestId('focus-enso-panel')
  // Up the right edge, from under the corner's Leave to just over the ring's leaves.
  // Read once it has come to rest: it rises a few pixels as it opens.
  const leaf = (await page.getByTestId('focus-enso-nook').boundingBox())!
  await expect
    .poll(async () => {
      const at = (await column.boundingBox())!
      return at.y + at.height
    })
    .toBeLessThanOrEqual(leaf.y)
  const box = (await column.boundingBox())!
  expect(box.x + box.width).toBeGreaterThan(1440 - 40)
  expect(box.y).toBeLessThan(80)
  await expect(column.getByTestId('focus-nook-name')).toHaveText('The Heron')
  await expect(
    column.getByRole('radiogroup', { name: 'Backdrops' }).getByRole('radio'),
  ).toHaveCount(7)
  await expect(column.getByTestId('focus-nook-still-water')).toHaveClass(/\bon\b/)

  // Pointing at the plain page shows it behind, the page faded; leaving brings both back.
  await column.getByTestId('focus-nook-plain').hover()
  await expect(page.getByTestId('focus-ambience').locator('canvas')).toHaveCount(0)
  await expect(page.locator('.shell')).toHaveClass(/peeking/)
  await column.getByTestId('focus-nook-search').hover()
  await expect(page.getByTestId('focus-ambience').locator('canvas')).toBeVisible()
  await expect(page.locator('.shell')).not.toHaveClass(/peeking/)

  await column.getByTestId('focus-mood-night').click()
  await expect(column.getByTestId('focus-nook-still-water')).toBeVisible()
  await expect(column.getByTestId('focus-nook-my-space')).toHaveCount(0)
  await column.getByTestId('focus-mood-all').click()
  await column.getByTestId('focus-nook-search').fill('zzz')
  await expect(column).toContainText('No nook matches')
  await column.getByTestId('focus-nook-search').fill('')

  // A click stays in the nook, and the column stays open on it.
  await column.getByTestId('focus-nook-my-space').click()
  await expect(column.getByTestId('focus-nook-name')).toHaveText('My space')
  await expect(column.getByTestId('focus-nook-my-space')).toHaveClass(/\bon\b/)
  await expect(page.locator('.shell')).not.toHaveClass(/peeking/)

  // Esc closes the column, then the ring.
  await page.keyboard.press('Escape')
  await expect(column).toHaveCount(0)
  await expect(page.getByTestId('focus-enso-ring')).toBeAttached()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('focus-enso-ring')).toHaveCount(0)
})

// ------------------------------------------------------------------ the gallery

/** A collection the Shiro team published, served the way Shiro Cloud does. */
async function gallery(page: Page, opts: { tamper?: boolean } = {}) {
  const { createHash } = await import('node:crypto')
  const { deflateSync } = await import('node:zlib')
  // A small green picture, a page that animates, and a second of silence.
  const png = (() => {
    const crc = (b: Buffer) => {
      let c = ~0
      for (const x of b) {
        c ^= x
        for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
      }
      return ~c >>> 0
    }
    const chunk = (type: string, data: Buffer) => {
      const len = Buffer.alloc(4)
      len.writeUInt32BE(data.length)
      const td = Buffer.concat([Buffer.from(type), data])
      const c = Buffer.alloc(4)
      c.writeUInt32BE(crc(td))
      return Buffer.concat([len, td, c])
    }
    const w = 32
    const h = 20
    const ihdr = Buffer.alloc(13)
    ihdr.writeUInt32BE(w, 0)
    ihdr.writeUInt32BE(h, 4)
    ihdr.set([8, 2, 0, 0, 0], 8)
    const raw = Buffer.alloc((w * 3 + 1) * h)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) raw.set([40, 90 + y * 4, 80], y * (w * 3 + 1) + 1 + x * 3)
    return Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', ihdr),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0)),
    ])
  })()
  const page_ = Buffer.from('<p id="lights">lights passing</p>')
  const wav = (() => {
    const n = 8000
    const b = Buffer.alloc(44 + n * 2)
    b.write('RIFF', 0)
    b.writeUInt32LE(36 + n * 2, 4)
    b.write('WAVEfmt ', 8)
    b.writeUInt32LE(16, 16)
    b.writeUInt16LE(1, 20)
    b.writeUInt16LE(1, 22)
    b.writeUInt32LE(8000, 24)
    b.writeUInt32LE(16000, 28)
    b.writeUInt16LE(2, 32)
    b.writeUInt16LE(16, 34)
    b.write('data', 36)
    b.writeUInt32LE(n * 2, 40)
    return b
  })()
  const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex')
  const blobs = new Map([png, page_, wav].map((b) => [sha(b), b]))
  const files = {
    'cover.png': { sha256: sha(png), bytes: png.length },
    'scenes/lights.html': { sha256: sha(page_), bytes: page_.length },
    'music/sleeper.wav': { sha256: sha(wav), bytes: wav.length },
  }
  const collection = {
    id: 'night-train',
    version: 1,
    name: { en: 'Night train', fr: 'Train de nuit' },
    description: { en: 'Windows passing in the dark' },
    author: 'Shiro',
    cover: 'cover.png',
    scenes: [
      { id: 'station', name: 'Station', kind: 'image', file: 'cover.png' },
      { id: 'lights', name: 'Lights', kind: 'html', file: 'scenes/lights.html' },
    ],
    music: [{ id: 'sleeper', title: 'Sleeper', file: 'music/sleeper.wav' }],
    keys: 'wood',
    typing: 'ink',
  }
  const listing = {
    id: 'L1',
    type: 'collection',
    name: 'collection:night-train',
    title: 'Night train',
    titleFr: 'Train de nuit',
    description: 'Windows passing in the dark',
    descriptionFr: null,
    kind: 'collection',
    tier: 'official',
    status: 'official',
    runsCode: true,
    version: 1,
    installs: 3,
  }
  const seen: string[] = []
  await page.route('https://api.meetshiro.com/v1/public/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    seen.push(path)
    if (path === '/v1/public/gallery') return route.fulfill({ json: [listing] })
    if (path === '/v1/public/gallery/L1/collection')
      return route.fulfill({ json: { listing, collection, files } })
    const m = /^\/v1\/public\/focus\/files\/([0-9a-f]{64})$/.exec(path)
    const body = m && blobs.get(m[1]!)
    if (!body) return route.fulfill({ status: 404, json: { code: 'not_found' } })
    return route.fulfill({
      body: opts.tamper && m![1] === sha(page_) ? Buffer.from('<p>something else</p>') : body,
      contentType: 'application/octet-stream',
    })
  })
  return { seen }
}

/** Extras on its Nooks shelf, from the chooser of nooks: Change, then Find more nooks. */
async function openExtrasFromFocus(page: Page) {
  await menu(page, 'backdrop')
  await page.getByTestId('focus-change').click()
  await page.getByTestId('focus-chooser-more').click()
  return page.getByTestId('extras')
}

test('Extras installs a nook in one click, keeps it offline, and removes it', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const { seen } = await gallery(page)
  await enterFocus(page)
  // Find more nooks opens Extras on its Nooks shelf, over focus.
  const extras = await openExtrasFromFocus(page)
  await expect(extras.getByTestId('extras-tab-retreats')).toHaveAttribute('aria-selected', 'true')
  // Signed out, nothing is asked of Shiro Cloud until the writer clicks.
  expect(seen).toEqual([])
  await extras.getByTestId('extras-see-online').click()
  const card = extras.getByTestId('extras-card-listing:L1')
  await expect(card).toContainText('Night train')
  await expect(card.locator('img')).toBeVisible()
  await card.click()
  const detail = extras.getByTestId('extras-detail')
  await expect(detail).toContainText('2 backdrops')
  await expect(detail).toContainText('1 track')

  await detail.getByTestId('extras-action-get').click()
  // The heron carries it to Yours, which lights once.
  await expect(
    extras.getByRole('status').filter({ hasText: 'Night train is in Yours.' }),
  ).toBeAttached()
  await expect(extras.getByTestId('extras-tab-yours')).toHaveClass(/\blit\b/)
  // Installed, it is ready to use now: focus picks it and Extras closes.
  await detail.getByTestId('extras-action-use-now').click()
  await expect(extras).toHaveCount(0)
  await expect(page.getByTestId('focus-ambience').locator('img.media')).toBeVisible()
  await menu(page, 'backdrop')
  const panel = page.getByTestId('focus-panel')
  await page.getByTestId('focus-change').click()
  const chooser = page.getByTestId('focus-chooser')
  await expect(chooser.getByTestId('focus-nook-night-train')).toHaveClass(/\bon\b/)
  await page.keyboard.press('Escape')
  await expect(chooser).toHaveCount(0)
  await menu(page, 'backdrop')
  await expect(panel.getByRole('radiogroup', { name: 'Backdrops' }).getByRole('radio')).toHaveCount(
    2,
  )
  await panel.getByTestId('focus-scene-lights').click()
  await expect(page.getByTestId('focus-ambience').locator('iframe.page')).toHaveAttribute(
    'sandbox',
    'allow-scripts',
  )

  // Offline after a reload, it is still there: everything is kept on the device.
  await page.unrouteAll()
  await page.route('https://api.meetshiro.com/**', (r) => r.abort())
  await page.reload()
  await expect(page.getByTestId('focus-ambience').locator('iframe.page')).toBeAttached()
  await openExtrasFromFocus(page)
  await extras.getByTestId('extras-see-online').click()
  await expect(extras.getByTestId('extras-offline')).toContainText('You’re offline')
  // What was read before is shown with its date, and what is on this device stays.
  await expect(extras.getByTestId('extras-offline')).toContainText('As of')
  // Installed from that listing, the two are one card.
  await expect(extras.getByTestId('extras-card-retreat:night-train')).toBeVisible()

  // Back online, Remove takes it off the device and focus goes back to The Heron.
  await page.unrouteAll()
  await gallery(page)
  await extras.getByRole('button', { name: 'Try again' }).click()
  await extras.getByTestId('extras-card-retreat:night-train').click()
  await detail.getByTestId('extras-action-remove').click()
  await expect(detail.getByTestId('extras-action-get')).toBeVisible()
  await extras.getByTestId('extras-close').click()
  await menu(page, 'backdrop')
  await page.getByTestId('focus-change').click()
  await expect(chooser.getByTestId('focus-nook-night-train')).toHaveCount(0)
  await expect(chooser.getByTestId('focus-nook-still-water')).toHaveClass(/\bon\b/)
  expect(seen).toContain('/v1/public/gallery/L1/collection')
  expect(errors).toEqual([])
})

test('a nook whose file does not match its checksum is not installed', async ({ page }) => {
  await gallery(page, { tamper: true })
  await page.goto('/#/p/sample/write?scene=SAMPLE0101&extras=nooks')
  const extras = page.getByTestId('extras')
  await extras.getByTestId('extras-see-online').click()
  await extras.getByTestId('extras-card-listing:L1').click()
  const detail = extras.getByTestId('extras-detail')
  await detail.getByTestId('extras-action-get').click()
  await expect(detail.getByRole('alert')).toHaveText(/did not pass Shiro’s checks/)
  await expect(detail.getByTestId('extras-action-get')).toBeVisible()
})

// ------------------------------------------------------------------ the community

test('a signed-in writer shares a collection from a folder, and reports another', async ({
  page,
}, info) => {
  const { mkdirSync, writeFileSync } = await import('node:fs')
  const { join } = await import('node:path')
  const CORS = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  }
  const account = {
    id: 'u1',
    email: 'ines@example.com',
    name: 'Ines Marlowe',
    newsletter: 'off',
    locale: 'en',
    plan: 'free',
    storage: { used: 0, limit: 1e9 },
    createdAt: '2026-10-28T00:00:00Z',
  }
  const harbour = {
    id: 'L2',
    type: 'collection',
    name: 'collection:harbour',
    title: 'Harbour',
    titleFr: null,
    description: 'Boats at rest',
    descriptionFr: null,
    kind: 'collection',
    tier: 'community',
    status: 'community',
    author: { name: 'Tom' },
    mine: false,
    runsCode: false,
    version: 1,
    installs: 2,
  }
  const uploads: string[] = []
  const reports: unknown[] = []
  let shared: unknown = null
  let mine: unknown[] = []
  let polls = 0
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = new URL(r.url()).pathname
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    if (path === '/v1/auth/sign-in')
      return json({ request: 'r1', code: '123 456', expiresAt: '2026-10-28T01:00:00Z' })
    if (path === '/v1/auth/sign-in/poll')
      return json(++polls < 2 ? { state: 'waiting' } : { state: 'done', token: 'tok', account })
    if (path === '/v1/me') return json(account)
    if (['/v1/devices', '/v1/projects', '/v1/invites', '/v1/skills', '/v1/plugins'].includes(path))
      return json([])
    if (path === '/v1/public/gallery') return json([harbour])
    if (path === '/v1/public/gallery/L2/collection')
      return json({
        listing: harbour,
        collection: {
          id: 'harbour',
          name: 'Harbour',
          description: 'Boats at rest',
          scenes: [{ id: 'quay', name: 'Quay', kind: 'image', file: 'quay.png' }],
          music: [],
        },
        files: { 'quay.png': { sha256: 'a'.repeat(64), bytes: 10 } },
      })
    if (path.startsWith('/v1/gallery/focus/files/') && r.method() === 'PUT') {
      uploads.push(path.slice(-64))
      return route.fulfill({ status: 204, headers: CORS })
    }
    if (path === '/v1/gallery/collections') {
      shared = r.postDataJSON()
      const listing = {
        ...harbour,
        id: 'L9',
        name: 'collection:night-train',
        title: 'Night train',
        status: 'pending',
        tier: null,
        mine: true,
        installs: 0,
        author: { name: 'Ines Marlowe' },
        runsCode: true,
      }
      mine = [listing]
      return json({ listing, problems: [] }, 201)
    }
    if (path === '/v1/gallery/mine') return json(mine)
    if (path === '/v1/gallery/L2/report') {
      reports.push(r.postDataJSON())
      return route.fulfill({ status: 204, headers: CORS })
    }
    return json({ code: 'missing', message: path }, 404)
  })

  // A folder with a collection.json, a page that animates and one with a file missing.
  const dir = join(info.outputDir, 'night-train')
  mkdirSync(join(dir, 'scenes'), { recursive: true })
  writeFileSync(join(dir, 'scenes', 'lights.html'), '<p>lights passing</p>')
  writeFileSync(
    join(dir, 'collection.json'),
    JSON.stringify({
      id: 'night-train',
      name: 'Night train',
      description: 'Windows passing in the dark',
      scenes: [
        { id: 'lights', name: 'Lights', kind: 'html', file: 'scenes/lights.html' },
        { id: 'window', name: 'Window', kind: 'image', file: 'scenes/window.png' },
      ],
      music: [],
    }),
  )

  await page.goto('/#/settings/profile')
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', { timeout: 10000 })
  await enterFocus(page)
  // Share yours sits beside Find more nooks, in the chooser.
  await menu(page, 'backdrop')
  await page.getByTestId('focus-change').click()
  const panel = page.getByTestId('focus-chooser')
  await panel.getByTestId('focus-share-open').click()

  // Shiro says what is wrong before anything is uploaded.
  // Picked as a writer picks it, with the button: the picker takes the page out of full screen,
  // and focus stays.
  const pick = async () => {
    const chooser = page.waitForEvent('filechooser')
    await panel.getByTestId('focus-share-pick').click()
    await (await chooser).setFiles(dir)
  }
  await pick()
  await expect(panel.getByTestId('focus-share-note')).toContainText(
    'scenes/window.png: missing from the folder',
  )
  expect(uploads).toEqual([])

  // With the file there, it is uploaded and waits for the team: it has an animated page.
  writeFileSync(join(dir, 'scenes', 'window.png'), 'a picture')
  await pick()
  await expect(panel.getByTestId('focus-share-note')).toContainText(
    'Night train waits for the Shiro team',
  )
  expect(uploads).toHaveLength(2)
  expect(Object.keys((shared as { files: object }).files).sort()).toEqual([
    'scenes/lights.html',
    'scenes/window.png',
  ])
  await expect(panel.getByTestId('focus-shared')).toContainText('Waiting for review')

  // Another writer's nook can be reported, from its page in Extras.
  await page.keyboard.press('Escape')
  await page.goto('/#/p/sample/write?scene=SAMPLE0101&extras=nooks/L2')
  const detail = page.getByTestId('extras-detail')
  await expect(detail).toContainText('By Tom')
  await detail.getByTestId('extras-report').click()
  await detail.getByRole('button', { name: 'It doesn’t work' }).click()
  await expect(detail).toContainText('Thanks. The Shiro team will look at it.')
  expect(reports).toEqual([{ reason: 'broken', text: '' }])
})

test('the Hacker nook answers the writing, with its own keys and live music', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await onPlan(page)
  await enterFocus(page)
  await menu(page, 'backdrop')
  await page.getByTestId('focus-change').click()
  await page.getByTestId('focus-nook-hacker').click()
  await expect(page.getByTestId('focus-chooser')).toHaveCount(0)
  // The heron's pond crossfades out under it.
  await expect(page.getByTestId('focus-ambience').locator('canvas').last()).toBeVisible()
  // Its screens are dark in every theme: the text over them turns light.
  await expect(page.locator('.shell')).toHaveClass(/ambient-light/)
  await menu(page, 'backdrop')
  const panel = page.getByTestId('focus-panel')
  await expect(panel.getByRole('radiogroup', { name: 'Backdrops' }).getByRole('radio')).toHaveCount(
    6,
  )
  await panel.getByTestId('focus-scene-phosphor').click()
  await expect(panel.getByTestId('focus-scene-phosphor')).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('Escape')
  await menu(page, 'sound')
  await expect(page.getByTestId('focus-track')).toHaveText('Cold boot')
  await page.keyboard.press('Escape')
  await page.locator('.ProseMirror').first().click()
  await page.keyboard.type('The machine hums. ')
  expect(errors).toEqual([])
})

// What stays free of each nook every Shiro Cloud plan includes (IN_PLAN in builtIn.ts).
const IN_PLAN: [string, string][] = [
  ['far-waters', 'lotus'],
  ['hacker', 'glyph-rain'],
  ['synthwave', 'sunset-grid'],
  ['monet', 'footbridge'],
  ['after-hours', 'tram'],
]

for (const [id, free] of IN_PLAN)
  test(`without a plan, ${id} keeps one backdrop and its music, and says so`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    const outside: string[] = []
    page.on('request', (r) => {
      if (/api\.meetshiro\.com/.test(r.url())) outside.push(r.url())
    })
    await enterFocus(page)
    await menu(page, 'backdrop')
    await page.getByTestId('focus-change').click()
    // The Heron and Mist are free whole; the nooks in plans say where the rest is.
    await expect(page.getByTestId(`focus-nook-cloud-${id}`)).toHaveText('In Shiro Cloud')
    await expect(page.getByTestId('focus-nook-cloud-mist')).toHaveCount(0)
    await expect(page.getByTestId('focus-nook-cloud-still-water')).toHaveCount(0)
    await page.getByTestId(`focus-nook-${id}`).click()
    await menu(page, 'backdrop')
    const panel = page.getByTestId('focus-panel')
    const scenes = panel.getByRole('radiogroup', { name: 'Backdrops' }).getByRole('radio')
    await expect(scenes).toHaveCount(1)
    await expect(panel.getByTestId(`focus-scene-${free}`)).toHaveAttribute('aria-checked', 'true')
    await expect(panel.getByTestId('focus-in-cloud')).toContainText('every Shiro Cloud plan')
    await panel.getByTestId('focus-see-plans').click()
    await expect(page.getByTestId('plans-sheet')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('plans-sheet')).toHaveCount(0)
    await menu(page, 'sound')
    await expect(page.getByTestId('focus-track')).not.toBeEmpty()
    // Nothing of it asked Shiro Cloud (Shiro's own tracks still download as they always did).
    expect(outside).toEqual([])
    expect(errors).toEqual([])
  })

test('a backdrop picked on a plan comes back with the plan', async ({ page }) => {
  // Picked on a plan that has since ended.
  await page.addInitScript(() => {
    localStorage.setItem(
      'shiro.focus',
      JSON.stringify({ collection: 'hacker', scenes: { hacker: 'phosphor' } }),
    )
  })
  await enterFocus(page)
  await menu(page, 'backdrop')
  const panel = page.getByTestId('focus-panel')
  await expect(panel.getByTestId('focus-scene-glyph-rain')).toHaveAttribute('aria-checked', 'true')
  // Picking the one backdrop left does not forget the writer's own.
  await panel.getByTestId('focus-scene-glyph-rain').click()
  await page.keyboard.press('Escape')
  await onPlan(page)
  // Focus mode is still on when the writer comes back to the page.
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(page.getByRole('navigation', { name: 'Lens' })).toHaveCount(0)
  await menu(page, 'backdrop')
  await expect(page.getByTestId('focus-in-cloud')).toHaveCount(0)
  await expect(page.getByTestId('focus-scene-phosphor')).toHaveAttribute('aria-checked', 'true')
})

test('Synthwave is a nook of its own: a night drive, its driver and its sky', async ({ page }) => {
  // Without a GPU the nook's scenes take a while to draw.
  test.slow()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await onPlan(page)
  await enterFocus(page)
  await menu(page, 'backdrop')
  await page.getByTestId('focus-change').click()
  await page.getByTestId('focus-nook-synthwave').click()
  await expect(page.getByTestId('focus-ambience').locator('canvas').last()).toBeVisible()
  await menu(page, 'backdrop')
  const panel = page.getByTestId('focus-panel')
  await expect(panel.getByRole('radiogroup', { name: 'Backdrops' }).getByRole('radio')).toHaveCount(
    7,
  )
  await panel.getByTestId('focus-scene-night-drive').click()
  await expect(panel.getByTestId('focus-scene-night-drive')).toHaveAttribute('aria-checked', 'true')
  // The driver and the sky are the writer's to choose.
  await expect(panel.getByTestId('focus-driver-car')).toHaveAttribute('aria-checked', 'true')
  await panel.getByTestId('focus-driver-bike').click()
  await expect(panel.getByTestId('focus-driver-bike')).toHaveAttribute('aria-checked', 'true')
  await panel.getByTestId('focus-sky-night').click()
  await expect(panel.getByTestId('focus-sky-night')).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('Escape')
  // Sentences raise gates, paragraphs change lanes: none of it may throw.
  await page.locator('.ProseMirror').first().click()
  await page.keyboard.type('The road ran on. Neon hummed overhead.')
  await page.keyboard.press('Enter')
  await page.keyboard.type('The city waited.')
  await page.waitForTimeout(500)
  expect(errors).toEqual([])
})

test('Mist is a nook of quiet places in fog, with its own soft music', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await enterFocus(page)
  await enso(page, 'nook')
  await page.getByTestId('focus-nook-mist').click()
  // The nook's column stays open on a pick: Esc puts it away, clear of the page's tab.
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('focus-ambience').locator('canvas').last()).toBeVisible()
  await menu(page, 'backdrop')
  const panel = page.getByTestId('focus-panel')
  await expect(panel.getByRole('radiogroup', { name: 'Backdrops' }).getByRole('radio')).toHaveCount(
    8,
  )
  await panel.getByTestId('focus-scene-harbour').click()
  await expect(panel.getByTestId('focus-scene-harbour')).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('Escape')
  await menu(page, 'sound')
  await expect(page.getByTestId('focus-track')).toHaveText('Thaw')
  await page.keyboard.press('Escape')
  // Typing hides the controls, never the page.
  await page.locator('.ProseMirror p').nth(3).click()
  await page.keyboard.type('The fog came in. ')
  await page.waitForTimeout(2600)
  await expect(page.locator('.shell')).toHaveClass(/typing/)
  await expect(page.locator('.shell')).toHaveCSS('opacity', '1')
  expect(errors).toEqual([])
})

test('Far waters is a boat through six places, in 3D, with its own font and music', async ({
  page,
}) => {
  // Without a GPU the scene's shaders take a while to compile.
  test.slow()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await onPlan(page)
  await enterFocus(page)
  await enso(page, 'nook')
  await page.getByTestId('focus-nook-far-waters').click()
  // The nook's column stays open on a pick: Esc puts it away, clear of the page's tab.
  await page.keyboard.press('Escape')
  const canvas = page.getByTestId('focus-ambience').locator('canvas').last()
  await expect(canvas).toBeVisible()
  // The scene's code comes once the nook is open; then the canvas is drawn at the screen's size
  // (in 3D, or as a flat sketch where there is no WebGL).
  await expect
    .poll(() => canvas.evaluate((c: HTMLCanvasElement) => c.width), { timeout: 30_000 })
    .toBeGreaterThan(300)
  // While the scene comes, the place shows out of focus with "The boat is setting out"; once the
  // first frame is drawn that is taken away.
  await expect(page.getByTestId('focus-waiting')).toHaveCount(0, { timeout: 30_000 })
  // The boat sits right of the middle, so the page leans left.
  const sheet = (await page.getByTestId('focus-page').boundingBox())!
  expect(sheet.x + sheet.width / 2).toBeLessThan(page.viewportSize()!.width * 0.45)
  await menu(page, 'backdrop')
  const panel = page.getByTestId('focus-panel')
  await expect(panel.getByRole('radiogroup', { name: 'Backdrops' }).getByRole('radio')).toHaveCount(
    7,
  )
  await expect(panel.getByTestId('focus-scene-crossing')).toHaveAttribute('aria-checked', 'true')
  // The moon gates are a night place in any theme: the text over them turns light.
  await panel.getByTestId('focus-scene-moon').click()
  await expect(panel.getByTestId('focus-scene-moon')).toHaveAttribute('aria-checked', 'true')
  await expect(page.locator('.shell')).toHaveClass(/ambient-light/)
  await panel.getByTestId('focus-scene-islands').click()
  await expect(page.locator('.shell')).not.toHaveClass(/ambient-light/)
  await page.keyboard.press('Escape')
  await menu(page, 'sound')
  await expect(page.getByTestId('focus-track')).toHaveText('Far waters')
  await page.keyboard.press('Escape')
  // The nook sets the page in Cormorant Garamond until the writer picks another font.
  await expect
    .poll(() =>
      page
        .locator('.main')
        .first()
        .evaluate((el) => getComputedStyle(el).getPropertyValue('--manuscript-font')),
    )
    .toContain('Cormorant')
  // Typing, a sentence's end and a new paragraph all reach the boat; the page stays.
  await page.locator('.ProseMirror p').nth(3).click()
  await page.keyboard.type('The boat went on. ')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(2600)
  await expect(page.locator('.shell')).toHaveClass(/typing/)
  await expect(page.locator('.shell')).toHaveCSS('opacity', '1')
  expect(errors).toEqual([])
})

test('the Monet nook brings its paintings alive, with its own font and music', async ({ page }) => {
  test.slow()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  // The paintings ship with the app: nothing is asked of the museums.
  const asked: string[] = []
  const museums: string[] = []
  page.on('request', (r) => {
    if (r.url().endsWith('.webp')) asked.push(r.url())
    if (/artic\.edu|nga\.gov/.test(r.url())) museums.push(r.url())
  })
  await onPlan(page)
  await enterFocus(page)
  await enso(page, 'nook')
  await page.getByTestId('focus-nook-monet').click()
  // The nook's column stays open on a pick: Esc puts it away, clear of the page's tab.
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('focus-ambience').locator('canvas').first()).toBeVisible()
  await expect.poll(() => asked.length).toBeGreaterThan(0)
  await menu(page, 'backdrop')
  const panel = page.getByTestId('focus-panel')
  await expect(panel.getByRole('radiogroup', { name: 'Backdrops' }).getByRole('radio')).toHaveCount(
    7,
  )
  // The Stacks of Wheat bring the whole series.
  await panel.getByTestId('focus-scene-stacks').click()
  await expect(panel.getByTestId('focus-scene-stacks')).toHaveAttribute('aria-checked', 'true')
  await expect.poll(() => asked.filter((u) => u.includes('stacks-')).length).toBeGreaterThan(0)
  await page.keyboard.press('Escape')
  await menu(page, 'sound')
  await expect(page.getByTestId('focus-track')).toContainText('Gymnopédie no. 2')
  await page.keyboard.press('Escape')
  // The nook sets the page in Cormorant Garamond until the writer picks another font.
  await expect
    .poll(() =>
      page
        .locator('.main')
        .first()
        .evaluate((el) => getComputedStyle(el).getPropertyValue('--manuscript-font')),
    )
    .toContain('Cormorant')
  // Once painted in, the painting is named as on a museum wall, until the first key.
  const plate = page.getByTestId('focus-plate')
  await expect(plate).toContainText('Stack of Wheat', { timeout: 20_000 })
  await expect(plate).toContainText('Claude Monet, 1890–91')
  await expect(plate).toContainText('Art Institute of Chicago')
  // The pointer moves the eye across the painting; keys stir the grass or ring the water, a full
  // stop passes light, a new paragraph sends a gust: none of it may throw.
  await page.mouse.move(200, 200, { steps: 4 })
  await page.mouse.move(1200, 700, { steps: 4 })
  await page.locator('.ProseMirror p').nth(3).click()
  await page.keyboard.type('The fog had not lifted. The water moved.')
  await page.keyboard.press('Enter')
  await page.keyboard.type('She waited.')
  await expect(plate).toHaveCount(0)
  await page.waitForTimeout(500)
  expect(museums).toEqual([])
  expect(errors).toEqual([])
})

test('After hours is a lofi nook: seven tram stops in pixels, felt keys and a live band', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await onPlan(page)
  await enterFocus(page)
  await enso(page, 'nook')
  await page.getByTestId('focus-nook-after-hours').click()
  // The nook's column stays open on a pick: Esc puts it away, clear of the page's tab.
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('focus-ambience').locator('canvas').last()).toBeVisible()
  await menu(page, 'backdrop')
  const panel = page.getByTestId('focus-panel')
  await expect(panel.getByRole('radiogroup', { name: 'Backdrops' }).getByRole('radio')).toHaveCount(
    7,
  )
  await panel.getByTestId('focus-scene-canal').click()
  await expect(panel.getByTestId('focus-scene-canal')).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('Escape')
  await menu(page, 'sound')
  await expect(page.getByTestId('focus-track')).toHaveText('Last tram')
  await page.keyboard.press('Escape')
  await page.locator('.ProseMirror p').nth(3).click()
  await page.keyboard.type('The last tram was late again. ')
  await page.waitForTimeout(2600)
  await expect(page.locator('.shell')).toHaveCSS('opacity', '1')
  expect(errors).toEqual([])
})

/** A tiny picture, which stands in for the nook's art: the real files never enter this repo. */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)

test('Blue hour comes from Cloud, draws from its pictures and answers the writing', async ({
  page,
}) => {
  test.slow()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const names = [
    'wisps',
    'bank',
    'puffs',
    'clouds',
    'streaks',
    'land',
    'railcar',
    'halt',
    'grass',
  ].flatMap((layer) =>
    ['gold', 'rose', 'deep', 'night', 'small'].map((light) => `${layer}-${light}`),
  )
  const collection = {
    id: 'blue-hour',
    name: 'Blue hour',
    description: 'A country halt at dusk',
    cover: 'cover.webp',
    scenes: [
      {
        id: 'halt',
        name: 'The halt',
        kind: 'painted',
        painter: 'dusk',
        files: Object.fromEntries(names.map((n) => [n, `files/${n}.webp`])),
        light: true,
        track: 'tasogare',
      },
    ],
    music: [{ id: 'tasogare', title: 'Tasogare', file: 'live:tasogare' }],
    keys: 'felt',
    typing: 'ink',
    page: { x: 0.3 },
  }
  const hash = createHash('sha256').update(PIXEL).digest('hex')
  const paths = ['cover.webp', ...names.map((n) => `files/${n}.webp`)]
  const files = Object.fromEntries(paths.map((p) => [p, { sha256: hash, bytes: PIXEL.length }]))
  const listing = {
    id: 'L8',
    type: 'collection',
    name: 'collection:blue-hour',
    title: 'Blue hour',
    titleFr: null,
    description: 'A country halt at dusk',
    descriptionFr: null,
    kind: 'collection',
    tier: 'official',
    status: 'official',
    runsCode: false,
    version: 1,
    installs: 0,
  }
  await page.route('https://api.meetshiro.com/v1/public/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/v1/public/gallery') return route.fulfill({ json: [listing] })
    if (path === '/v1/public/catalogue') return route.fulfill({ json: [] })
    if (path === '/v1/public/gallery/L8/collection')
      return route.fulfill({ json: { listing, collection, files } })
    if (path === `/v1/public/focus/files/${hash}`)
      return route.fulfill({ body: PIXEL, contentType: 'application/octet-stream' })
    return route.fulfill({ status: 404, json: { code: 'not_found' } })
  })
  await enterFocus(page)
  const extras = await openExtrasFromFocus(page)
  await extras.getByTestId('extras-see-online').click()
  await extras.getByTestId('extras-card-listing:L8').click()
  const detail = extras.getByTestId('extras-detail')
  await detail.getByTestId('extras-action-get').click()
  await detail.getByTestId('extras-action-use-now').click()
  await expect(extras).toHaveCount(0)
  const canvas = page.getByTestId('focus-ambience').locator('canvas').last()
  await expect(canvas).toBeVisible()
  // The halt stands right of the middle, so the page's middle is left of the window's.
  const sheet = (await page.getByTestId('focus-page').boundingBox())!
  expect(sheet.x + sheet.width / 2).toBeLessThan(1440 * 0.45)
  await menu(page, 'sound')
  await expect(page.getByTestId('focus-track')).toHaveText('Tasogare')
  await page.keyboard.press('Escape')
  // Keys wake fireflies and a sentence's end sends a gust through the grass: none of it may throw.
  await page.locator('.ProseMirror p').nth(3).click()
  await page.keyboard.type('The railcar was early. So was the heron. ')
  // Drawn from the installed pictures: the stand-in's blue lies layer on layer over the foot of
  // the sky, which the app's own sky never reaches in any light.
  await expect
    .poll(() =>
      canvas.evaluate((el) => {
        const c = el as HTMLCanvasElement
        return c.getContext('2d')!.getImageData(c.width * 0.5, c.height * 0.7, 1, 1).data[2]!
      }),
    )
    .toBeGreaterThan(235)
  expect(errors).toEqual([])
})

test('Midnight train comes from Cloud, draws from its files and runs on the writing', async ({
  page,
}) => {
  test.slow()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const names = [
    'compartment',
    'night-sky',
    ...[1, 2, 3, 4, 5, 6, 7].map((i) => `night-${i}`),
    'sunset-sky',
    ...[1, 2, 3, 4, 5].map((i) => `sunset-${i}`),
  ]
  const named = Object.fromEntries(names.map((n) => [n, `files/${n}.webp`]))
  const scene = (id: string, name: string) => ({
    id,
    name,
    kind: 'painted',
    painter: 'train',
    files: { ...named, 'rails-slow': 'files/rails-slow.mp3', 'rails-fast': 'files/rails-fast.mp3' },
    light: true,
    track: 'midnight-whisper',
  })
  const collection = {
    id: 'midnight-train',
    name: 'Midnight train',
    description: 'A night in a sleeper compartment',
    cover: 'cover.webp',
    scenes: [
      scene('midnight', 'Midnight'),
      scene('town', 'Town lights'),
      scene('station', 'Midnight station'),
    ],
    music: [{ id: 'midnight-whisper', title: 'Midnight whisper', file: 'live:midnight-whisper' }],
    keys: 'typewriter',
    typing: 'ink',
    page: { x: 0.3 },
  }
  const hash = createHash('sha256').update(PIXEL).digest('hex')
  const paths = [
    'cover.webp',
    ...names.map((n) => `files/${n}.webp`),
    'files/rails-slow.mp3',
    'files/rails-fast.mp3',
  ]
  const files = Object.fromEntries(paths.map((p) => [p, { sha256: hash, bytes: PIXEL.length }]))
  const listing = {
    id: 'L7',
    type: 'collection',
    name: 'collection:midnight-train',
    title: 'Midnight train',
    titleFr: null,
    description: 'A night in a sleeper compartment',
    descriptionFr: null,
    kind: 'collection',
    tier: 'official',
    status: 'official',
    runsCode: false,
    version: 1,
    installs: 0,
  }
  await page.route('https://api.meetshiro.com/v1/public/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/v1/public/gallery') return route.fulfill({ json: [listing] })
    if (path === '/v1/public/catalogue') return route.fulfill({ json: [] })
    if (path === '/v1/public/gallery/L7/collection')
      return route.fulfill({ json: { listing, collection, files } })
    if (path === `/v1/public/focus/files/${hash}`)
      return route.fulfill({ body: PIXEL, contentType: 'application/octet-stream' })
    return route.fulfill({ status: 404, json: { code: 'not_found' } })
  })
  await enterFocus(page)
  const extras = await openExtrasFromFocus(page)
  await extras.getByTestId('extras-see-online').click()
  await extras.getByTestId('extras-card-listing:L7').click()
  const detail = extras.getByTestId('extras-detail')
  await detail.getByTestId('extras-action-get').click()
  await detail.getByTestId('extras-action-use-now').click()
  await expect(extras).toHaveCount(0)
  const canvas = page.getByTestId('focus-ambience').locator('canvas').last()
  await expect(canvas).toBeVisible()
  await menu(page, 'backdrop')
  const panel = page.getByTestId('focus-panel')
  await expect(panel.getByRole('radiogroup', { name: 'Backdrops' }).getByRole('radio')).toHaveCount(
    3,
  )
  // The speed is the writer's to set, and it stays through changing the view.
  await expect(panel.getByTestId('focus-train-follows')).toHaveAttribute('aria-checked', 'true')
  await panel.getByTestId('focus-train-speed').fill('70')
  await panel.getByTestId('focus-train-follows').click()
  await expect(panel.getByTestId('focus-train-follows')).toHaveAttribute('aria-checked', 'false')
  await expect(panel.getByTestId('focus-train-sway')).toHaveAttribute('aria-checked', 'true')
  await panel.getByTestId('focus-train-sway').click()
  await expect(panel.getByTestId('focus-train-sway')).toHaveAttribute('aria-checked', 'false')
  // At the station the train waits, so there is nothing to set.
  await panel.getByTestId('focus-scene-station').click()
  await expect(panel.getByTestId('focus-scene-station')).toHaveAttribute('aria-checked', 'true')
  await expect(panel.getByTestId('focus-train')).toHaveCount(0)
  await panel.getByTestId('focus-scene-town').click()
  await expect(panel.getByTestId('focus-train-speed')).toHaveValue('70')
  await page.keyboard.press('Escape')
  await menu(page, 'sound')
  await expect(page.getByTestId('focus-track')).toHaveText('Midnight whisper')
  await page.keyboard.press('Escape')
  await page.locator('.ProseMirror p').nth(3).click()
  await page.keyboard.type('The train went on through the town. It did not stop. ')
  // Drawn from the installed files: past the dark that holds their place.
  await expect
    .poll(() =>
      canvas.evaluate((el) => {
        const c = el as HTMLCanvasElement
        const d = c.getContext('2d')!.getImageData(c.width * 0.8, c.height * 0.3, 1, 1).data
        return [d[0], d[1], d[2]].join(',')
      }),
    )
    .not.toBe('23,18,31')
  expect(errors).toEqual([])
})

test('focus opens where the writer was reading, and leaving it goes back there', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const ms = page.locator('.write .ms')
  await expect(ms.locator('.ProseMirror')).toBeVisible()
  await page.mouse.move(600, 500)
  await page.mouse.wheel(0, 3000)
  await expect.poll(() => ms.evaluate((el) => el.scrollTop)).toBeGreaterThan(2000)
  // The words on the line a little under the column's top, and how far under it that line is (to
  // the pixel: a paragraph that rewraps may move its other lines by a fraction).
  const held = () =>
    ms.evaluate((el) => {
      const frame = el.getBoundingClientRect()
      const pm = el.querySelector('.ProseMirror')!.getBoundingClientRect()
      const r = document.caretRangeFromPoint(pm.left + pm.width / 2, frame.top + 96)
      if (!r) return null
      const at = Math.min(r.startOffset, r.startContainer.textContent!.length - 1)
      const line = document.createRange()
      line.setStart(r.startContainer, at)
      line.setEnd(r.startContainer, at + 1)
      return {
        words: r.startContainer.textContent!.slice(at - 12, at + 12),
        y: line.getClientRects()[0]!.top - frame.top,
      }
    })
  // That line once the layout is still: the page measures itself, fonts load and panels slide, for
  // longer on a busy machine, and the next key would be the writer moving on.
  const still = async () => {
    let now: Awaited<ReturnType<typeof held>> = null
    await expect(async () => {
      const a = await held()
      await page.waitForTimeout(400)
      now = await held()
      expect(now).toEqual(a)
      expect(now?.words).toBeTruthy()
    }).toPass({ timeout: 15_000 })
    return now!
  }
  // Each way in or out puts the same words back at the same height (to a pixel: the scroll is in
  // whole pixels, so a fraction may go each time).
  let last = await still()
  const back = async () => {
    const now = await still()
    expect(now.words).toBe(last.words)
    expect(Math.abs(now.y - last.y)).toBeLessThanOrEqual(1)
    last = now
  }
  // The caret, and that the text has it.
  const caret = () =>
    page.evaluate(() => {
      const s = getSelection()
      const text = document.querySelector('.write .ProseMirror')
      return {
        has: !!text?.contains(document.activeElement),
        at: s?.anchorNode?.textContent?.slice(0, 40) ?? null,
        offset: s?.anchorOffset ?? null,
      }
    })
  const where = await caret()
  expect(where.has).toBe(true)

  // In by the button: the click takes the caret from the text, and it comes back where it was.
  await page.getByRole('button', { name: 'Focus mode' }).click()
  await expect(page.getByTestId('focus-page')).toBeVisible()
  await back()
  await expect.poll(caret).toEqual(where)

  // Out by the ✕, the same.
  await page.getByTestId('focus-leave').click()
  await expect(page.getByRole('navigation', { name: 'Lens' })).toBeVisible()
  await back()
  await expect.poll(caret).toEqual(where)

  // And by the keys, both ways.
  await page.keyboard.press('ControlOrMeta+Shift+F')
  await expect(page.getByTestId('focus-page')).toBeVisible()
  await back()
  await expect.poll(caret).toEqual(where)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('navigation', { name: 'Lens' })).toBeVisible()
  await back()
  await expect.poll(caret).toEqual(where)
})
