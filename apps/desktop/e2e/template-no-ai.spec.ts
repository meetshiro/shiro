import { expect, test } from './no-ai'
import { newInWorld } from './worldNew'

// Rule 0 of docs/templates/README.md, “Rules”: templates work with the AI off and no network. Every
// template spec runs under the same guard (./no-ai); this one proves the guard bites and the AI is
// off, then takes every built-in template with a setup screen to its Board on its defaults.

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

test('the guard fails a test whose page asks anything of the network', async ({ page }) => {
  test.fail()
  await page.goto('/#/')
  await page.evaluate(() => fetch('https://example.com/').catch(() => undefined))
})

test('the AI is off: World › New entry offers no Shiro door', async ({ page }) => {
  await page.goto('/#/p/sample/world')
  await newInWorld(page, 'Character')
  await expect(page.locator('[data-door="ai"]')).toHaveCount(0)
  // From a template there is a door of its own, and on.
  await expect(page.locator('[data-door="template"]')).toBeEnabled()
})

const SETUP = [
  'cozy-mystery',
  'fantasy',
  'horror',
  'mystery',
  'romance',
  'romantasy',
  'science-fiction',
  'thriller',
  'young-adult',
]

for (const id of SETUP)
  test(`${id}: its setup screen makes the book on its defaults`, async ({ page }) => {
    await page.goto('/#/')
    await page.getByTestId('new-project-card').click()
    const titlePage = page.getByTestId('new-project-page')
    await titlePage.getByLabel('Title').fill('Dry Dock')
    await titlePage.getByRole('radio', { name: /From a template/ }).click()
    await titlePage.getByTestId('create-go').click()
    await titlePage.getByRole('radio', { name: /^Fiction/ }).click()
    await expect(titlePage.locator('.rack')).toHaveClass(/landed/)
    await titlePage.locator(`[data-cover="${id}"]`).click()
    await expect(titlePage.getByTestId('create-go')).toHaveText('Set up the book')
    await titlePage.getByTestId('create-go').click()
    await expect(titlePage).toHaveAttribute('data-step', 'setup')
    // Each question on its default (Skip where none is given), then the last look, then the book.
    const go = titlePage.getByTestId('create-go')
    const skip = titlePage.getByTestId('setup-skip')
    for (let n = 0; n < 60; n++) {
      if ((await titlePage.getAttribute('data-step')) === 'review') break
      if (await skip.isVisible()) await skip.click()
      else await go.click()
    }
    await expect(titlePage).toHaveAttribute('data-step', 'review')
    await go.click()
    await expect(page).toHaveURL(/\/board/, { timeout: 15_000 })
    // Its cards, from the template's outline.
    await expect(page.getByRole('listitem').first()).toBeVisible()
  })
