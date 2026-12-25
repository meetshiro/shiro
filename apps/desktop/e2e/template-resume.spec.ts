import { expect, test } from './no-ai'
import { reach } from './setupScreens'

// A template's setup left and finished later (docs/start-with-ai, "From a template, resumable"):
// the book is made as its setup screen opens, Home says where it stands, and opening it goes back
// to the setup screen on that step, with the answers given.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem('shiro.ui', JSON.stringify({ locale: 'en', theme: 'paper' }))
      sessionStorage.setItem('seeded', '1')
    }
  })
})

test('a romance left on The leads is on Home, opens on its setup again, and is made from it', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await page.goto('/#/')
  await page.getByTestId('new-project-card').click()
  const titlePage = page.getByTestId('new-project-page')
  await titlePage.getByLabel('Title').fill('Sugar and Spite')
  await titlePage.getByRole('radio', { name: /From a template/ }).click()
  await titlePage.getByTestId('create-go').click()
  await titlePage.getByRole('radio', { name: /^Fiction/ }).click()
  await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
  await titlePage.locator('[data-cover="romance"]').click()
  await titlePage.getByTestId('create-go').click()
  await expect(titlePage).toHaveAttribute('data-step', 'setup')
  const setup = titlePage.getByTestId('setup-screen')
  await (
    await reach(titlePage, setup.getByTestId('setup-premise'))
  ).fill('A wedding baker fakes a romance with her rival.')
  await (await reach(titlePage, setup.getByTestId('setup-premise'))).press('ControlOrMeta+Enter')
  await expect(setup.getByTestId('setup-step-leads')).toHaveAttribute('aria-current', 'step')
  await (await reach(titlePage, setup.getByTestId('setup-lead-1'))).fill('Nell')
  // The answers are kept as they change; leave the page.
  await page.waitForTimeout(800)
  // Escape goes back a question at a time, as on the first run, then closes New project: the
  // book is left on the first step, its answers kept.
  for (let i = 0; i < 12 && (await titlePage.isVisible()); i++) await page.keyboard.press('Escape')
  await expect(titlePage).toBeHidden()
  await expect(page.getByTestId('setting-up').first()).toContainText('Setting up · The story')
  await page.locator('[data-project]').filter({ hasText: 'Sugar and Spite' }).first().click()
  // The setup screen again, on The leads, with Nell.
  const again = page.getByTestId('setup-screen')
  await expect(again).toBeVisible()
  await expect(again.getByTestId('setup-step-story')).toHaveAttribute('aria-current', 'step')
  await again.getByTestId('setup-step-leads').click()
  await expect(again.getByTestId('setup-lead-1')).toHaveValue('Nell')
  await page.getByTestId('setup-again-apply').click()
  await expect(again).toBeHidden()
  await expect(page.getByTestId('setting-up-strip')).toHaveCount(0)
})
