import { expect, test, type Page } from '@playwright/test'

// A whole book pasted into one scene: it pastes in seconds, keeps every word, and Write offers
// to split it into a scene per chapter.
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
const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveAttribute('data-save', 'saved', { timeout: 30_000 })

test('a book pasted into one scene splits into a scene per chapter', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(text(page)).toContainText('The flats ran white')
  await text(page).click()
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+a' : 'Control+a')
  // Twelve chapters of 10,800 words, pasted as Markdown.
  await page.evaluate(() => {
    const para =
      'Mara walked to the ferry and the rain came down on the harbour, as it did in spring.'
    const book = Array.from(
      { length: 12 },
      (_, c) => `# Chapter ${c + 1}\n\n${Array.from({ length: 600 }, () => para).join('\n\n')}`,
    ).join('\n\n')
    const data = new DataTransfer()
    data.setData('text/plain', book)
    document
      .querySelector('.ProseMirror')!
      .dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
  })
  await expect(text(page).locator('h1')).toHaveCount(12, { timeout: 30_000 })
  await saved(page)

  const notice = page.getByTestId('long-scene')
  await expect(notice).toContainText('129,624 words')
  await page.getByTestId('split-chapters').click()
  await expect(page.getByText('Split into 12 scenes, one per chapter.')).toBeVisible({
    timeout: 30_000,
  })
  await expect(notice).toHaveCount(0)
  // The open scene keeps the first chapter; the next one is a scene of its own.
  await expect(text(page).locator('h1')).toHaveCount(1)
  await expect(text(page).locator('h1')).toHaveText('Chapter 1')
})
