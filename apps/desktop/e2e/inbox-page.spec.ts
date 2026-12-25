import { expect, test, type Page } from '@playwright/test'

// The Inbox page (inbox picks 1B 2A 3B 4A 5B 6C 8B): opened from the rail card, one place at a
// time, search, kinds and tags, pins, select many, the sorting pass, and dragging onto the outline.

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

async function catchThoughts(page: Page, ...lines: string[]) {
  await page.goto('/#/p/sample/write')
  await page.getByTestId('inbox-button').click()
  const field = page.getByTestId('inbox-field')
  for (const l of lines) {
    await field.fill(l)
    await field.press('Enter')
  }
  await expect(page.getByTestId('inbox-sheet').getByTestId('inbox-item')).toHaveCount(lines.length)
}

const rows = (page: Page) => page.getByTestId('inbox-row')

test('a thought with a list reads as a list, and keeps it when edited in the reader', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write')
  await page.getByTestId('inbox-button').click()
  const field = page.getByTestId('inbox-field')
  await field.click()
  await field.pressSequentially('Things to check')
  // In the catch, Enter keeps the thought: Shift+Enter starts a paragraph, then a list's next item.
  await field.press('Shift+Enter')
  await field.pressSequentially('- the tide')
  await field.press('Shift+Enter')
  await field.pressSequentially('the **ferry** times')
  await field.press('Enter')
  const item = page.getByTestId('inbox-sheet').getByTestId('inbox-item')
  await expect(item).toHaveCount(1)
  await expect(item).toContainText('Things to check')
  await expect(item).not.toContainText('**')

  await page.getByTestId('inbox-open-page').click()
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page).first()).not.toContainText('**')
  const body = page.getByTestId('inbox-reader-body')
  await expect(body.locator('li')).toHaveText(['the tide', 'the ferry times'])
  await expect(body.locator('strong')).toHaveText('ferry')

  // A click edits it, the caret at its end; Enter adds to the list there, Cmd+Enter keeps it.
  await body.locator('li').last().click()
  const edit = page.getByTestId('inbox-reader-edit')
  await expect(edit).toBeFocused()
  await edit.press('Enter')
  await edit.pressSequentially('the lamp oil')
  await edit.press('ControlOrMeta+Enter')
  await expect(body.locator('li')).toHaveText(['the tide', 'the ferry times', 'the lamp oil'])
})

test('the full Inbox opens from the card, finds, tags, pins and goes back', async ({ page }) => {
  await catchThoughts(
    page,
    'The ferryman owes Mara money. #ferry',
    'The lamp room at Cordouan is exactly hers.',
  )
  await page.getByTestId('inbox-open-page').click()
  await expect(page).toHaveURL(/#\/inbox/)
  await expect(page.getByTestId('inbox-view')).toBeVisible()
  await expect(rows(page)).toHaveCount(2)
  // The newest is open in the reader.
  await expect(page.getByTestId('inbox-reader')).toContainText('Cordouan')

  await page.getByTestId('inbox-search').fill('ferryman')
  await expect(rows(page)).toHaveCount(1)
  await page.getByTestId('inbox-search').fill('')
  await page.getByTestId('inbox-tag-ferry').click()
  await expect(rows(page)).toHaveCount(1)
  await page.getByTestId('inbox-tag-ferry').click()

  // A tag added in the reader, then a pin: the pinned item goes to the top.
  await rows(page).filter({ hasText: 'ferryman' }).click()
  await page.getByTestId('inbox-add-tag').fill('mara')
  await page.getByTestId('inbox-add-tag').press('Enter')
  await expect(page.getByTestId('inbox-tag-mara')).toBeVisible()
  await page.getByTestId('inbox-pin').click()
  await expect(rows(page).first()).toContainText('ferryman')

  // Esc goes back to where the Inbox was opened from.
  await page.locator('body').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(/#\/p\/sample\/write/)
})

test('many are selected and discarded at once', async ({ page }) => {
  await catchThoughts(page, 'First stray line', 'Second stray line', 'A scene to write: the horn')
  await page.goto('/#/inbox?from=/p/sample/write')
  await expect(rows(page)).toHaveCount(3)
  const checks = page.getByTestId('inbox-check')
  await rows(page).filter({ hasText: 'First stray' }).hover()
  await rows(page).filter({ hasText: 'First stray' }).getByTestId('inbox-check').click()
  await rows(page).filter({ hasText: 'Second stray' }).getByTestId('inbox-check').click()
  await expect(checks.and(page.locator('[aria-checked="true"]'))).toHaveCount(2)
  await page.getByTestId('inbox-bulk').getByRole('button', { name: 'Discard' }).click()
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page).first()).toContainText('the horn')
})

test('the sorting pass sends an item on with single keys', async ({ page }) => {
  await catchThoughts(page, 'Keep this for later', 'A scene to write: the horn')
  await page.getByTestId('inbox-open-page').click()
  await page.getByTestId('inbox-sort').click()
  const pass = page.getByTestId('inbox-pass')
  await expect(pass).toContainText('1 of 2')
  await expect(pass).toContainText('A scene to write')
  await page.keyboard.press('s')
  await expect(page.getByTestId('inbox-pass-choices')).toBeVisible()
  await page.keyboard.press('1')
  await expect(pass).toContainText('1 of 1')
  await expect(pass).toContainText('Keep this for later')
  await page.keyboard.press('Backspace')
  await expect(page.getByTestId('inbox-pass-done')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('inbox-page-empty')).toBeVisible()
})

test('an item dragged from the card onto the outline becomes a scene there', async ({ page }) => {
  await catchThoughts(page, 'Dropped in as a scene')
  const item = page.getByTestId('inbox-sheet').getByTestId('inbox-item').first()
  const target = page.getByRole('navigation', { name: 'Outline' }).locator('[data-scene]').first()
  // The card covers the outline: the drag is played with the events the browser sends.
  const data = await page.evaluateHandle(() => new DataTransfer())
  await item.dispatchEvent('dragstart', { dataTransfer: data })
  await target.dispatchEvent('dragover', { dataTransfer: data, clientY: 9999 })
  await target.dispatchEvent('drop', { dataTransfer: data, clientY: 9999 })
  await expect(page.getByTestId('inbox-sheet').getByTestId('inbox-item')).toHaveCount(0)
  await expect(
    page
      .getByRole('navigation', { name: 'Outline' })
      .locator('[data-scene]', { hasText: 'Dropped in as a scene' }),
  ).toBeVisible()
})

test('an item dragged onto another book waits in that book’s Inbox', async ({ page }) => {
  await catchThoughts(page, 'For the other book')
  await page.getByTestId('inbox-open-page').click()
  const others = page.locator(
    '[data-testid^="inbox-place-"]:not([data-testid="inbox-place-sample"])',
  )
  const other = others.filter({ hasNot: page.locator('.dot.you, .dot.unsorted') }).first()
  const data = await page.evaluateHandle(() => new DataTransfer())
  await rows(page).first().dispatchEvent('dragstart', { dataTransfer: data })
  await other.dispatchEvent('dragover', { dataTransfer: data })
  await other.dispatchEvent('drop', { dataTransfer: data })
  await expect(page.getByTestId('inbox-page-empty')).toBeVisible()
  await expect(other.locator('.n')).toHaveText('1')
  // There, it opens with its book.
  await other.click()
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page).first()).toContainText('For the other book')
})
