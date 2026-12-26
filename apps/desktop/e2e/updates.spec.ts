import { expect, test, type Page } from '@playwright/test'

const SHOTS = process.env.SHIRO_SHOTS

/**
 * The browser preview with a stand-in for the platform's updates (`window.__shiroUpdates`,
 * main.ts): the test says when a new version is ready, and sees what the card asked for.
 */
async function seed(
  page: Page,
  o: {
    locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
    theme: 'paper' | 'ink'
    kind: 'refresh' | 'restart'
    version: string
    signedIn?: boolean
    /** What is known when the app starts; `ready()` changes it later. */
    state?: Record<string, unknown>
  },
) {
  await page.addInitScript((o) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({
          locale: o.locale,
          theme: o.theme,
          editor: { view: 'scene', viewChosen: true },
        }),
      )
      if (o.signedIn) sessionStorage.setItem('shiro.secret.shiro.session', 'tok')
      sessionStorage.setItem('seeded', '1')
    }
    let tell: (s: unknown) => void = () => undefined
    let state: unknown = o.state ?? { status: 'none' }
    const w = window as unknown as Record<string, unknown>
    w.__applied = 0
    w.__shiroUpdates = {
      kind: o.kind,
      version: o.version,
      watch(cb: (s: unknown) => void) {
        tell = cb
        cb(state)
        return () => undefined
      },
      check: async () => state,
      apply: async () => void (w.__applied = (w.__applied as number) + 1),
      set(s: unknown) {
        state = s
        tell(s)
      },
    }
  }, o)
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
}

const ready = (page: Page, s: Record<string, unknown>) =>
  page.evaluate(
    (s) =>
      (window as unknown as { __shiroUpdates: { set(s: unknown): void } }).__shiroUpdates.set(s),
    s,
  )

test('a new web build is offered on a card that waits for a pause in the typing', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await seed(page, { locale: 'en', theme: 'paper', kind: 'refresh', version: '20261110.0912' })
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const editor = page.locator('.ProseMirror').first()
  await expect(editor).toBeVisible()
  const card = page.getByTestId('update-card')
  await ready(page, { status: 'ready', version: '20261110.1503' })

  // Typing keeps it away: it never lands mid-sentence.
  await editor.click()
  await page.keyboard.type(' The tide turned.')
  await page.waitForTimeout(4000)
  await expect(card).toBeHidden()
  await page.keyboard.type(' Nobody saw.')
  await page.waitForTimeout(7000)
  await expect(card).toBeHidden()
  await expect(card).toBeVisible({ timeout: 6000 })
  await expect(card).toContainText('A new version of Shiro is ready')
  await expect(card).toContainText('Your writing is saved. Refresh when it suits you.')
  // In the window's bottom left corner, 16px clear of the 6px margin and the 68px rail, whatever
  // the page shows, away from the tips and Ask Shiro on the right.
  const box = (await card.boundingBox())!
  const sheet = (await page.locator('section.sheet').boundingBox())!
  expect(Math.round(box.x)).toBe(6 + 68 + 16)
  expect(Math.round(sheet.y + sheet.height - (box.y + box.height))).toBe(16)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-1-web-card.png` })

  // Once shown it stays: typing does not hide it, and there is nothing to close it with.
  await expect(page.getByTestId('update-later')).toHaveCount(0)
  await editor.click()
  await page.keyboard.type(' Then the gulls.')
  await expect(card).toBeVisible()
  await ready(page, { status: 'ready', version: '20261110.1800' })
  await expect(card).toBeVisible()

  // Refresh saves first, keeps the writer's place, then reloads (here: the stand-in is asked).
  await page.getByTestId('update-apply').click()
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __applied: number }).__applied))
    .toBe(1)
  expect(
    await page.evaluate(() => JSON.parse(sessionStorage.getItem('shiro.update.place') ?? 'null')),
  ).toMatchObject({ path: '#/p/sample/write?scene=SAMPLE0101' })
})

test('a part of the app that can no longer load says so at once', async ({ page }) => {
  await seed(page, { locale: 'en', theme: 'paper', kind: 'refresh', version: '20261010.0912' })
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(page.locator('.ProseMirror').first()).toBeVisible()
  await ready(page, { status: 'ready', version: '20261110.1503', broken: true })
  const card = page.getByTestId('update-card')
  await expect(card).toBeVisible()
  await expect(card).toContainText('This part of Shiro was updated')
  await expect(page.getByTestId('update-later')).toHaveCount(0)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-2-part-updated.png` })
})

test('on the Mac the card offers a restart, in French on ink', async ({ page }) => {
  test.setTimeout(60_000)
  await seed(page, { locale: 'fr', theme: 'ink', kind: 'restart', version: '1.1.0' })
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(page.locator('.ProseMirror').first()).toBeVisible()
  await ready(page, { status: 'ready', version: '1.2.0' })
  const card = page.getByTestId('update-card')
  await expect(card).toBeVisible({ timeout: 15_000 })
  await expect(card).toContainText('Shiro 1.2.0 est prêt')
  await expect(card).toContainText('Il s’installe la prochaine fois que vous quittez')
  await expect(page.getByTestId('update-apply')).toHaveText('Redémarrer')
  await expect(page.getByTestId('update-whats-new')).toHaveText('Nouveautés')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/fr-ink-1-mac-card.png` })

  // Where the app cannot replace itself, it says to move it instead.
  await ready(page, { status: 'unmovable' })
  await expect(card).toContainText('Placez Shiro dans votre dossier Applications')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/fr-ink-2-mac-move.png` })
})

test('Settings, About shows the version and looks for a newer one', async ({ page }) => {
  await seed(page, { locale: 'en', theme: 'paper', kind: 'restart', version: '1.1.0' })
  await page.goto('/#/settings/about')
  await expect(page.getByTestId('about-version')).toHaveText('Version 1.1.0')
  await expect(page.getByTestId('about-status')).toHaveText('Up to date')
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-paper-3-about.png` })
  await ready(page, { status: 'ready', version: '1.2.0' })
  await expect(page.getByTestId('about-status')).toHaveText('Shiro 1.2.0 is ready')
  await expect(page.getByTestId('about-apply')).toHaveText('Restart')
})
