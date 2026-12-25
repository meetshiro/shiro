import { expect, test, type Page } from '@playwright/test'

// Grammar and style (plugins spec section 6.5): the checker that ships with Shiro underlines as
// the writer types, offline; each underline says why, and can be fixed, ignored, kept in the
// style sheet, or its rule turned off for the project.

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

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

const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ })
const issue = (page: Page, words: string) =>
  text(page).locator('.grammar-issue', { hasText: new RegExp(`^${words}$`) })

async function typeAtEnd(page: Page, words: string) {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await text(page).click()
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.type(words)
}

test('a slip is underlined as you type, says why, and is fixed in a click', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (r) => r.url().startsWith('http') && requests.push(r.url()))
  await typeAtEnd(page, ' She ate a apple and could of left.')
  await expect(issue(page, 'a')).toHaveCount(1, { timeout: 10000 })
  await issue(page, 'a').click({ button: 'right' })
  const menu = page.getByRole('dialog', { name: 'A or an' })
  await expect(menu).toContainText('Use “an” before “apple”')
  await expect(menu).toContainText('“An” goes before a vowel sound')
  await menu.getByRole('button', { name: 'Replace with an' }).click()
  await expect(text(page)).toContainText('She ate an apple')
  await expect(issue(page, 'could of')).toHaveCount(1)
  // Checked on the device: nothing left it (local models are probed on this computer only).
  expect(requests.filter((u) => !/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(u))).toEqual([])
})

test('an underline can be ignored, or its rule turned off for the project', async ({ page }) => {
  await typeAtEnd(page, ' It was the end result. He gave free reign to them.')
  await expect(issue(page, 'end result')).toHaveCount(1, { timeout: 10000 })

  await issue(page, 'end result').click({ button: 'right' })
  await page
    .getByRole('dialog', { name: 'Redundancy' })
    .getByRole('button', { name: 'Ignore' })
    .click()
  await expect(issue(page, 'end result')).toHaveCount(0)

  await issue(page, 'free reign').click({ button: 'right' })
  await page
    .getByRole('dialog', { name: 'Misheard phrases' })
    .getByRole('button', { name: 'Turn off “Misheard phrases” in this project' })
    .click()
  await expect(issue(page, 'free reign')).toHaveCount(0)

  // The book's settings, in Publish, list the rule, off, and turn it back on.
  await page.goto('/#/p/sample/publish?section=grammar')
  const rule = page.getByRole('switch', { name: 'Misheard phrases' })
  await expect(rule).toHaveAttribute('aria-checked', 'false')
  await rule.click()
  await expect(rule).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByText('1 place ignored')).toBeVisible()
})

test('style rules leave dialogue alone unless the project asks', async ({ page }) => {
  await typeAtEnd(page, ' “It was the end result,” she said. The end result was plain.')
  await expect(issue(page, 'end result')).toHaveCount(1, { timeout: 10000 })
  await page.goto('/#/p/sample/publish?section=grammar')
  await page.getByRole('radio', { name: 'Everything' }).click()
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await expect(issue(page, 'end result')).toHaveCount(2, { timeout: 10000 })
})

test('Grammar and style ships with Shiro and can be turned off', async ({ page }) => {
  await page.goto('/#/settings/plugins')
  const row = page.getByTestId('plugin-builtin').filter({ hasText: 'Grammar and style' })
  await expect(row).toContainText('Grammar and style')
  await expect(row).toContainText('Included with Shiro')
  await row
    .getByRole('switch', { name: /Grammar and style/ })
    .first()
    .click()
  await typeAtEnd(page, ' She ate a apple.')
  await page.waitForTimeout(1500)
  await expect(text(page).locator('.grammar-issue')).toHaveCount(0)
})

test('words kept in the style sheet are no longer underlined', async ({ page }) => {
  await typeAtEnd(page, ' He shrugged his shoulders.')
  await expect(issue(page, 'shrugged his shoulders')).toHaveCount(1, { timeout: 10000 })
  await issue(page, 'shrugged his shoulders').click({ button: 'right' })
  await page
    .getByRole('dialog', { name: 'Redundancy' })
    .getByRole('button', { name: 'Add “shrugged his shoulders” to the style sheet' })
    .click()
  await expect(issue(page, 'shrugged his shoulders')).toHaveCount(0)
})
