import { expect, test } from '@playwright/test'

// A card's hover actions on the Board (docs/board, "Hover actions"): a peek at its text, Open in
// Write, its status from its chip, and a new scene between two cards.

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

test('a card peeks at its text and opens in Write from under the pointer', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  const column = page.getByRole('listitem', { name: 'Chapter 3', exact: true })
  const first = column.locator('[data-scene]').first()
  await expect(first).toBeVisible()

  // Under the pointer: Peek, Open in Write and the menu.
  await first.hover()
  const peek = first.getByTestId('card-peek')
  await expect(peek).toBeVisible()
  await expect(first.getByTestId('card-open')).toBeVisible()

  // The peek shows the opening of the text without choosing the card or leaving the Board.
  await peek.click()
  const content = page.getByTestId('card-peek-content')
  await expect(content).toBeVisible()
  const prose = content.getByTestId('card-peek-prose')
  await expect(prose).not.toBeEmpty()
  await expect(first).not.toHaveAttribute('aria-current', 'true')
  // More of the text than fits scrolls, with the wheel or the arrow keys, fading where more is hidden.
  await expect(prose).toHaveClass(/\bbelow\b/)
  await expect(content).toContainText('scroll')
  await page.keyboard.press('PageDown')
  await expect.poll(() => prose.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  await expect(prose).toHaveClass(/\babove\b/)
  await prose.hover()
  await page.mouse.wheel(0, 2000)
  await expect(prose).not.toHaveClass(/\bbelow\b/)
  await expect(page).toHaveURL(/\/board/)
  await page.keyboard.press('Escape')
  await expect(content).toHaveCount(0)

  // Shift and Space on the card peek too; Space alone still picks it up.
  await first.focus()
  await page.keyboard.press('Shift+Space')
  await expect(content).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(content).toHaveCount(0)

  // Open in Write, from the peek or the card.
  await first.hover()
  await first.getByTestId('card-open').click()
  await expect(page).toHaveURL(/\/write\?scene=/)
})

test('a card’s status is set from its chip', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  const column = page.getByRole('listitem', { name: 'Chapter 2', exact: true })
  const first = column.locator('[data-scene]').first()
  const chip = first.getByTestId('card-status')
  await expect(chip).toBeVisible()
  const was = (await chip.textContent())!.trim()
  const next = was === 'Final' ? 'Revised' : 'Final'
  await chip.click()
  await page.getByRole('menuitemradio', { name: next }).click()
  await expect(chip).toHaveText(next)
  // The card was not chosen by the click on its chip.
  await expect(first).not.toHaveAttribute('aria-current', 'true')
})

test('a new scene goes between two cards, typed in place', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  const column = page.getByRole('listitem', { name: 'Chapter 2', exact: true })
  const scenes = column.locator('[data-scene]')
  await expect(scenes.first()).toBeVisible()
  const before = await scenes.count()
  expect(before).toBeGreaterThan(1)
  const second = await scenes.nth(1).getAttribute('data-scene')

  // No place for one after a chapter's last card: its New scene button is there.
  await expect(scenes.last().getByTestId('card-insert')).toHaveCount(0)

  await scenes.first().getByTestId('card-insert').click()
  const composer = page.getByTestId('scene-composer')
  await expect(composer).toBeFocused()
  await composer.fill('The ferry at dawn')
  await composer.press('Enter')
  // The next one goes after it, in the order typed.
  await expect(composer).toBeFocused()
  await composer.fill('The ferry docks')
  await composer.press('Enter')
  await composer.press('Escape')
  await expect(composer).toHaveCount(0)

  await expect(scenes).toHaveCount(before + 2)
  await expect(scenes.nth(1)).toContainText('The ferry at dawn')
  await expect(scenes.nth(2)).toContainText('The ferry docks')
  await expect(scenes.nth(3)).toHaveAttribute('data-scene', second!)
})
